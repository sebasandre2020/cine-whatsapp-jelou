import { readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { transformSync } from "esbuild";
import { buildAgentStudio } from "./studio-agent.ts";

type Bag = Record<string, unknown>;
type Workflow = {
	workflowName: string;
	workflowDefault: boolean;
	workflowConfiguration: { hidden: boolean };
	nodes: {
		id: string;
		title: string;
		type: string;
		state: boolean;
		configuration: Bag;
	}[];
	edges: {
		sourceId: string;
		targetId: string;
		type: string;
		v5_type: string;
		state: boolean;
		configuration: { sourceHandle: string };
	}[];
};

function check(ok: unknown, field: string): asserts ok {
	if (!ok) throw new Error(`Diferencia en ${field}`);
}

// Analizar sintaxis únicamente. Nunca ejecutar el texto de una exportación.
function code(value: unknown) {
	check(typeof value === "string", "código");
	return transformSync(value.trim(), {
		logLevel: "silent",
		minifyWhitespace: true,
		minifySyntax: false,
		minifyIdentifiers: false,
		treeShaking: false,
	}).code;
}

function agent(config: Bag, expected: Bag) {
	const {
		isValidConfig,
		filesConfig,
		canRemind,
		knowledge,
		fallbackModel,
		settings,
		...rest
	} = config;
	const { settings: base, ...fields } = expected;
	check(isDeepStrictEqual(rest, fields), "instrucciones y conexiones");
	check(
		!canRemind &&
			isDeepStrictEqual(knowledge ?? [], []) &&
			isDeepStrictEqual(
				filesConfig ?? {},
				filesConfig === undefined ? {} : { files: [], enabled: false },
			),
		"contexto del agente",
	);
	check(
		fallbackModel === undefined ||
			isDeepStrictEqual(fallbackModel, {
				name: "azure/gpt-6-luna",
				model: "azure/gpt-6-luna",
				provider: "azure",
			}),
		"respaldo del modelo",
	);
	const { expiration, ...options } = settings as Bag;
	check(
		isDeepStrictEqual(options, base) &&
			(!expiration || (expiration as Bag).enabled === false),
		"ajustes del agente",
	);
}

export function verifyStudioAgent(w: Workflow, origin: string) {
	check(
		w.workflowName === "Cine WhatsApp Demo V2" &&
			w.workflowDefault === false &&
			w.workflowConfiguration.hidden === true,
		"demo oculta",
	);
	const graph = buildAgentStudio({
		origin,
		url: "https://cine-reservas-demo.example.invalid",
	});
	const ids = new Map<string, string>();
	let condition = "";
	for (const { id, type, title, configuration: expected } of [
		...graph.nodes,
		{ id: "START", type: "START", title: "Start", configuration: {} as Bag },
	]) {
		const node = w.nodes.find((n) => n.title === title);
		check(
			node?.state === true &&
				node.type === type &&
				typeof node.id === "string" &&
				node.id &&
				!ids.has(node.id),
			title,
		);
		ids.set(node.id, id);
		const config = node.configuration ?? {};
		if (type === "CODE") {
			check(
				config.memoryVersion === expected.memoryVersion &&
					code(config.content) === code(expected.content),
				title,
			);
		} else if (type === "AI_TASK") agent(config, expected);
		else if (type === "CONDITIONAL") {
			const rules = config.conditions as {
				id: string;
				name: string;
				terms: Bag[];
			}[];
			const first = rules[0];
			check(
				first && typeof first.id === "string" && first.id,
				"identificador de condición",
			);
			condition = first.id;
			const simple = rules.map(({ name, terms }) => ({
				name,
				terms: terms.map(({ id, inputDisplayName, ...term }) => term),
			}));
			check(isDeepStrictEqual(simple, expected.conditions), title);
		} else if (type === "CHANNEL_MESSAGE") {
			const messages = (config.messages as Bag[]).map(({ id, ...msg }) => msg);
			check(isDeepStrictEqual({ ...config, messages }, expected), title);
		} else check(isDeepStrictEqual(config, expected), title);
	}
	check(
		ids.size === w.nodes.length && w.edges.length === graph.edges.length,
		"tamaño del flujo",
	);
	for (const e of w.edges) {
		const from = ids.get(e.sourceId);
		const handle = e.configuration.sourceHandle;
		check(e.state === true && e.type === e.v5_type, "estado del enlace");
		const source = e.sourceId;
		const ports = new Map([
			[`success:success-${source}`, "success"],
			[`failed:source-error-${source}`, "failed"],
		]);
		if (from === "START") ports.set(`default:start-${source}`, "default");
		if (from === "turn" || from === "agent") {
			ports.delete(`success:success-${source}`);
			ports.set(`default:${source}`, "success");
			ports.set(`default:expire:${source}`, "expire");
			ports.set(`default:exit:${source}`, "exit");
		}
		if (from === "route") {
			ports.set(`success:success-${condition}`, "Recomendación");
			ports.set(`default:source-error-default-condition:${source}`, "default");
		}
		const branch = ports.get(`${e.type}:${handle}`);
		const index = graph.edges.findIndex(
			(link) =>
				link.sourceId === from &&
				link.targetId === ids.get(e.targetId) &&
				link.branch === branch,
		);
		check(index >= 0, `enlaces de ${from ?? "origen desconocido"}`);
		graph.edges.splice(index, 1);
	}
}

if (import.meta.main) {
	const [file, origin] = process.argv.slice(2);
	try {
		check(file && origin, "argumentos");
		verifyStudioAgent(
			JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, "")),
			origin,
		);
		console.log("Grafo y agente verificados.");
	} catch (e) {
		console.error(
			e instanceof Error && e.message.startsWith("Diferencia en ")
				? e.message
				: "No se pudo verificar la copia local.",
		);
		process.exitCode = 1;
	}
}
