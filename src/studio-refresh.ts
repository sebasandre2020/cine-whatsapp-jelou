import { readFileSync, writeFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { buildAgentStudio } from "./studio-agent.ts";
import { integrate, type StudioFile } from "./studio-integrate.ts";

type Node = StudioFile["nodes"][number];
type Config = Node["configuration"];
function check(ok: unknown, field: string): asserts ok {
	if (!ok)
		throw new Error(`Actualización incompatible con la V2 oculta en ${field}.`);
}

function node(graph: StudioFile, title: string) {
	const n = graph.nodes.find((item) => item.title === title);
	check(n, title);
	return n;
}

// Reconstruir el modelo en memoria reutiliza las cinco salidas de integrate y
// la validación de la instalación. No se lee ni escribe ningún flujo de QA.
function reference(graph: StudioFile, origin: string) {
	const model = buildAgentStudio({
		origin,
		url: "https://cine-reservas-demo.example.invalid",
		native: true,
	});
	const route = model.nodes.find((n) => n.id === "route");
	check(route, "ruta de IA");
	const [rule] = route.configuration.conditions as Config[];
	check(rule, "condición");
	rule.id = "recommend";
	const base: StudioFile = {
		workflowConfiguration: { hidden: true },
		workflowDefault: false,
		workflowName: "Cine WhatsApp Demo V2",
		nodes: [
			{ id: "START", type: "START", title: "Start", configuration: {} },
			...model.nodes,
		],
		edges: model.edges.map((e, i) => ({
			...e,
			id: String(i),
			branch:
				e.sourceId !== "route"
					? e.branch
					: e.branch === "Recomendación"
						? "condition:recommend"
						: "else",
		})),
	};
	// El transformador original recibe el marcador del teléfono. Al comparar
	// el resultado completo también se exige el número ficticio de la V2.
	const mp = structuredClone(node(graph, "Mercado Pago"));
	const native = mp.configuration.nativeInput as Config;
	const input = mp.configuration.input as Record<string, Config>;
	check(native && input?.phoneNumber, "campos del pago");
	native.phoneNumber = "{{$user.phone}}";
	input.phoneNumber.value = native.phoneNumber;
	return integrate(
		base,
		{ ...base, workflowName: "Cine WhatsApp QA", nodes: [mp] },
		origin,
	);
}

function condition(n: Node) {
	const rules = n.configuration.conditions as {
		id: string;
		name: string;
		terms: Config[];
	}[];
	const rule = rules?.[0];
	const term = rule?.terms?.[0];
	check(
		rules?.length === 1 &&
			rule &&
			typeof rule.id === "string" &&
			rule.id &&
			rule.terms.length === 1 &&
			term,
		"condición",
	);
	return {
		branch: `condition:${rule.id}`,
		test: [rule.name, term.value1, term.operator, term.value2],
	};
}

// En dos exportaciones del mismo modelo los identificadores de las reglas y
// del grafo pueden ser distintos. Comprobar las rutas por título y puerto.
function compareRoutes(graph: StudioFile, expected: StudioFile) {
	check(
		new Set(graph.nodes.map((n) => n.id)).size === graph.nodes.length &&
			new Set(graph.edges.map((e) => e.id)).size === graph.edges.length &&
			[...graph.nodes, ...graph.edges].every(
				(n) => typeof n.id === "string" && n.id,
			),
		"identificadores",
	);
	const byId = new Map(expected.nodes.map((n) => [n.id, n]));
	for (const e of expected.edges) {
		const from = byId.get(e.sourceId);
		const to = byId.get(e.targetId);
		check(from && to, "modelo");
		const source = node(graph, from.title);
		const target = node(graph, to.title);
		const branch = e.branch.startsWith("condition:")
			? condition(source).branch
			: e.branch;
		const links = graph.edges.filter(
			(edge) => edge.sourceId === source.id && edge.branch === branch,
		);
		check(
			links.length === 1 && links[0]?.targetId === target.id,
			`conexiones de ${from.title}`,
		);
	}
}

function validateAgent(actual: Config, model: Config) {
	for (const key of [
		"model",
		"version",
		"variable",
		"connections",
		"endFunction",
	])
		check(isDeepStrictEqual(actual[key], model[key]), `agente ${key}`);
	for (const [key, value] of Object.entries(model.settings as Config))
		check(
			isDeepStrictEqual((actual.settings as Config)?.[key], value),
			`agente ${key}`,
		);
}

export function refreshStudio(input: StudioFile): StudioFile {
	check(
		input.workflowDefault === false &&
			input.workflowConfiguration?.hidden === true &&
			input.workflowName === "Cine WhatsApp Demo V2" &&
			input.nodes.length === 18 &&
			input.edges.length === 36,
		"destino",
	);
	const graph = structuredClone(input);
	const code = node(graph, "Preparar turno").configuration.content;
	const origin =
		typeof code === "string" &&
		/cine-session-v2:([1-9]\d*\.[1-9]\d*):/.exec(code)?.[1];
	check(origin, "origen de firma");
	const model = reference(graph, origin);
	compareRoutes(graph, model);
	for (const n of model.nodes) {
		const actual = node(graph, n.title);
		check(actual.type === n.type, n.title);
		const c = actual.configuration;
		if (n.type === "CODE") {
			check(
				typeof c.content === "string" &&
					c.memoryVersion === "v2" &&
					typeof n.configuration.content === "string",
				n.title,
			);
			if (n.configuration.content.includes("cine-session-v2:"))
				check(
					c.content.includes(`cine-session-v2:${origin}:`) &&
						c.content.includes(`CINE_V2_SIGN_${origin.split(".")[1]}`),
					"firma de nodo",
				);
			c.content = n.configuration.content;
		} else if (n.type === "AI_TASK") {
			validateAgent(c, n.configuration);
			c.instructions = n.configuration.instructions;
			c.startCommand = n.configuration.startCommand;
		} else if (n.type === "CONDITIONAL") {
			check(
				isDeepStrictEqual(condition(actual).test, condition(n).test),
				n.title,
			);
		} else if (n.type === "CHANNEL_MESSAGE") {
			// Studio genera un ID por mensaje al guardar el nodo.
			const messages = (c.messages as Config[]).map(
				({ id: _id, ...body }) => body,
			);
			check(isDeepStrictEqual({ ...c, messages }, n.configuration), n.title);
		} else if (n.type !== "START") {
			check(isDeepStrictEqual(c, n.configuration), n.title);
		}
	}
	return graph;
}

if (import.meta.main) {
	const [source, out] = process.argv.slice(2);
	if (!source || !out)
		throw new Error("Indica la V2 actual y una ruta privada nueva.");
	const data = readFileSync(source, "utf8").replace(/^\uFEFF/, "");
	let input: StudioFile;
	try {
		input = JSON.parse(data);
	} catch {
		throw new Error("JSON privado de V2 inválido.");
	}
	writeFileSync(out, JSON.stringify(refreshStudio(input), null, 2), {
		flag: "wx",
		mode: 0o600,
	});
}
