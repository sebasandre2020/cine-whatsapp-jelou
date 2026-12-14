import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { buildSync } from "esbuild";
import { buildAgentStudio } from "./studio-agent.ts";
import type { Branch } from "./studio-checkout.ts";
import { mercadoConfig } from "./studio-mercado.ts";

type Bag = Record<string, unknown>;
export type StudioFile = {
	workflowName: string;
	workflowConfiguration: { hidden: boolean };
	workflowDefault: boolean;
	nodes: {
		id: string;
		type: string;
		title: string;
		configuration: Bag;
		position?: number[];
	}[];
	edges: { id: string; sourceId: string; branch: string; targetId: string }[];
};

function check(ok: unknown, field: string): asserts ok {
	if (!ok) throw new Error(`Incompatible con la V2 oculta: ${field}`);
}
const key = () => randomBytes(16).toString("base64url").slice(0, 21);
const endpoint = "https://cine-reservas-demo.example.invalid";
const outputs: [Branch, string][] = [
	["approved", "Validar aprobación"],
	["pending", "Pago pendiente"],
	["sent", "Enlace de prueba"],
	["failed", "Validar rechazo"],
	["error", "Revisar pago"],
];

function paymentCode(origin: string, branch: Branch) {
	return buildSync({
		entryPoints: ["src/studio-payment-output.ts"],
		platform: "neutral",
		format: "esm",
		target: "es2022",
		bundle: true,
		write: false,
		charset: "utf8",
		minify: true,
		define: {
			ORIGIN: JSON.stringify(origin),
			SIGN_NAME: JSON.stringify(`CINE_V2_SIGN_${origin.split(".")[1]}`),
			BRANCH: JSON.stringify(branch),
		},
	}).outputFiles[0]?.text;
}

export function integrate(v2: StudioFile, qa: unknown, origin: string) {
	const graph = structuredClone(v2);
	check(
		graph.workflowDefault === false &&
			graph.workflowConfiguration.hidden === true &&
			graph.workflowName === "Cine WhatsApp Demo V2" &&
			graph.nodes.length === 10 &&
			graph.edges.length === 17,
		"destino",
	);
	const model = buildAgentStudio({ origin, url: endpoint, native: true });
	const start = graph.nodes.find((n) => n.type === "START");
	check(start, "inicio");
	const ids = new Map([["START", start.id]]);
	let routeId = "";
	for (const expected of model.nodes) {
		const n = graph.nodes.find(
			(node) => node.type === expected.type && node.title === expected.title,
		);
		check(n, expected.title);
		ids.set(expected.id, n.id);
		if (expected.id === "respond" || expected.id === "prepare") {
			n.configuration = expected.configuration;
		}
		if (expected.id === "api")
			check(
				isDeepStrictEqual(n.configuration, expected.configuration),
				"servicio",
			);
		if (expected.id === "route") {
			const rules = n.configuration.conditions as {
				id: string;
				name: string;
				terms: Bag[];
			}[];
			const rule = rules[0];
			check(
				rules.length === 1 &&
					rule &&
					typeof rule.id === "string" &&
					rule.id.length > 0 &&
					rule.name === "Recomendación" &&
					rule.terms.length === 1 &&
					rule.terms[0]?.operator === "equal" &&
					rule.terms[0].value1 === "{{$context.cineUsarIA}}" &&
					rule.terms[0].value2 === "si",
				"condición IA",
			);
			routeId = rule.id;
		}
		if (expected.id === "agent") {
			for (const field of [
				"model",
				"variable",
				"instructions",
				"connections",
				"startCommand",
			])
				check(
					isDeepStrictEqual(
						n.configuration[field],
						expected.configuration[field],
					),
					`agente ${field}`,
				);
			// El editor omite este campo al exportar. El CLI exige declarar la salida.
			n.configuration.endFunction = {
				description:
					"Termina en silencio al interpretar la consulta y devuelve solo el resumen del turno.",
				rawSchema: {
					resumen: {
						type: "string",
						required: true,
						description:
							"Marca de nueve dígitos, barra vertical y filtros de cine según las instrucciones.",
					},
				},
			};
		}
	}
	const get = (k: string) => {
		const value = ids.get(k);
		check(value, k);
		return value;
	};
	check(new Set(ids.values()).size === graph.nodes.length, "identificadores");
	for (const e of model.edges) {
		const edges = graph.edges.filter(
			(link) =>
				link.sourceId === get(e.sourceId) &&
				link.targetId === get(e.targetId) &&
				(e.branch === "Recomendación"
					? link.branch === `condition:${routeId}`
					: link.branch ===
						(e.sourceId === "route" && e.branch === "default"
							? "else"
							: e.branch)),
		);
		check(edges.length === 1, `conexiones ${e.sourceId}`);
	}
	const add = (
		id: string,
		type: string,
		title: string,
		configuration: Bag,
		x: number,
		y: number,
	) => {
		const nodeId = key();
		check(!ids.has(id), "identificador de nodo repetido");
		ids.set(id, nodeId);
		graph.nodes.push({
			id: nodeId,
			type,
			title,
			configuration,
			position: [x, y],
		});
	};
	const edge = (s: string, branch: string, t: string) =>
		graph.edges.push({ id: key(), sourceId: get(s), branch, targetId: get(t) });
	const condition = (
		id: string,
		title: string,
		variable: string,
		x: number,
		y: number,
		success: string,
		otherwise: string,
	) => {
		const rule = key();
		add(
			id,
			"CONDITIONAL",
			title,
			{
				conditions: [
					{
						id: rule,
						name: title,
						terms: [
							{
								id: key(),
								value1: `{{$context.${variable}}}`,
								operator: "equal",
								value2: "si",
							},
						],
					},
				],
			},
			x,
			y,
		);
		edge(id, `condition:${rule}`, success);
		edge(id, "else", otherwise);
	};
	const mp = mercadoConfig(qa);
	add("payment", "MCP", "Mercado Pago", mp, 2180, 810);
	condition(
		"issue",
		"¿Generar enlace?",
		"cineEmitir",
		1660,
		870,
		"payment",
		"turn",
	);
	condition(
		"settle",
		"¿Resultado verificado?",
		"cineResolver",
		3170,
		940,
		"api",
		"turn",
	);
	const after = graph.edges.find(
		(e) => e.sourceId === get("respond") && e.branch === "success",
	);
	check(after, "salida de respuesta");
	after.targetId = get("issue");
	const ports = mp.nativeOutputs as { id: string; type: string }[];
	for (const [i, [branch, title]] of outputs.entries()) {
		const port = ports[i];
		const content = paymentCode(origin, branch);
		check(content && port, "salidas de Mercado Pago");
		const id = `pago-${branch}`;
		add(
			id,
			"CODE",
			title,
			{ content, memoryVersion: "v2" },
			2710,
			50 + 390 * i,
		);
		edge("payment", `output:${port.id}:${port.type.toLowerCase()}`, id);
		edge(
			id,
			"success",
			branch === "approved" || branch === "failed" ? "settle" : "turn",
		);
		edge(id, "failed", "error");
	}
	return graph;
}

if (import.meta.main) {
	const [v2, qa, out] = process.argv.slice(2);
	if (!v2 || !qa || !out)
		throw new Error("Indica archivos privados de V2, QA y destino nuevo.");
	const read = (p: string) =>
		JSON.parse(readFileSync(p, "utf8").replace(/^\uFEFF/, ""));
	const input = read(v2) as StudioFile;
	const code = input.nodes.find((n) => n.title === "Preparar turno")
		?.configuration.content;
	const origin =
		typeof code === "string" && /cine-session-v2:(\d+\.\d+):/.exec(code)?.[1];
	check(origin, "origen de firma");
	writeFileSync(
		out,
		JSON.stringify(integrate(input, read(qa), origin), null, 2),
		{ flag: "wx" },
	);
}
