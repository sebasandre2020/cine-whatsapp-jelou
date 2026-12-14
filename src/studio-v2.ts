import { readFileSync, writeFileSync } from "node:fs";
import { buildSync } from "esbuild";

type Graph = ReturnType<typeof buildStudioV2>;
type Workflow = Graph & {
	workflowName: string;
	workflowDefault: boolean;
	workflowConfiguration: { hidden: boolean };
};
// Conservar los identificadores privados y el diseño de la sonda en su copia local.
export function adaptStudioV2(template: Workflow, origin: string): Workflow {
	if (
		template.workflowName !== "Cine WhatsApp Demo V2" ||
		template.workflowDefault !== false ||
		template.workflowConfiguration.hidden !== true
	)
		throw new Error("Se requiere la demo V2 oculta.");
	const target = template.nodes.find((n) => n.type === "HTTP")?.configuration
		.url;
	if (typeof target !== "string")
		throw new Error("Falta la función de prueba.");
	const graph = buildStudioV2({ origin, url: target });
	const nodes = structuredClone(template.nodes);
	const start = nodes.find((n) => n.type === "START");
	if (
		!start ||
		nodes.length !== graph.nodes.length + 1 ||
		template.edges.length !== graph.edges.length
	)
		throw new Error("El flujo de destino no coincide con la sonda.");
	const mapped = new Map([["START", start.id]]);
	for (const link of graph.edges) {
		const original = template.edges.filter(
			(e) =>
				e.sourceId === mapped.get(link.sourceId) && e.branch === link.branch,
		);
		const targetId = original[0]?.targetId;
		if (
			!targetId ||
			original.length !== 1 ||
			(mapped.has(link.targetId) && mapped.get(link.targetId) !== targetId)
		)
			throw new Error("Enlace de la sonda inesperado.");
		mapped.set(link.targetId, targetId);
	}
	if (new Set(mapped.values()).size !== nodes.length)
		throw new Error("Nodo duplicado.");
	for (const entry of graph.nodes) {
		const existing = nodes.find((n) => n.id === mapped.get(entry.id));
		if (!existing || existing.type !== entry.type)
			throw new Error("Tipo de nodo inesperado.");
		existing.title = entry.title;
		existing.configuration = entry.configuration;
	}
	return { ...template, nodes };
}

if (import.meta.main) {
	const [source, origin, out] = process.argv.slice(2);
	if (!source || !origin || !out)
		throw new Error("Indica sonda, origen y destino local nuevo.");
	const workflow = adaptStudioV2(
		JSON.parse(readFileSync(source, "utf8")),
		origin,
	);
	writeFileSync(out, JSON.stringify(workflow, null, 2), { flag: "wx" });
}

export function buildStudioV2({
	origin,
	url,
	native = false,
}: {
	origin: string;
	url: string;
	native?: boolean;
}) {
	if (
		!/^[1-9]\d*\.[1-9]\d*$/.test(origin) ||
		url !== "https://cine-reservas-demo.example.invalid"
	)
		throw new Error("Destino de prueba incorrecto.");
	function code(entry: string, title: string) {
		const content = buildSync({
			entryPoints: [`src/studio-v2-${entry}.ts`],
			platform: "neutral",
			format: "esm",
			target: "es2022",
			bundle: true,
			write: false,
			charset: "utf8",
			minify: true,
			define: {
				CINE_NATIVE: JSON.stringify(native),
				ORIGIN: JSON.stringify(origin),
				SIGN_NAME: JSON.stringify(`CINE_V2_SIGN_${origin.split(".")[1]}`),
			},
		}).outputFiles[0]?.text;
		if (!content) throw new Error("No se pudo preparar el nodo de Studio.");
		return { title, content, memoryVersion: "v2" };
	}
	const header = (key: string, value: string) => ({
		key,
		value,
		enabled: true,
	});
	const message = (text: string) => ({ messages: [{ type: "text", text }] });
	const node = (
		id: string,
		type: string,
		title: string,
		configuration: Record<string, unknown>,
	) => ({ id, type, title, configuration });
	const edge = (sourceId: string, branch: string, targetId: string) => ({
		sourceId,
		branch,
		targetId,
	});
	return {
		nodes: [
			node(
				"prepare",
				"CODE",
				"Preparar turno",
				code("request", "Preparar turno"),
			),
			node("api", "HTTP", "Inventario de prueba", {
				url,
				method: "POST",
				output: "cineApi",
				headers: [
					header("Authorization", "Bearer {{$secret.JELOU_FN_INVOKE_KEY}}"),
					header("Content-Type", "application/json"),
					header("x-cine-session", "{{$context.cineSesion}}"),
					header("x-cine-time", "{{$context.cineTiempo}}"),
					header("x-cine-signature", "{{$context.cineFirma}}"),
				],
				settings: { timeout: 9000, sslCertificate: true },
				body: {
					enabled: true,
					type: "application/json",
					content: "{{$context.cineBody}}",
				},
			}),
			node(
				"respond",
				"CODE",
				"Mostrar resultado",
				code("response", "Mostrar resultado"),
			),
			node("turn", "INPUT", "Nuevo turno", {
				prompt: "{{$context.cineTexto}}",
				variable: "cineTurnoV2",
				useMemory: false,
			}),
			node(
				"error",
				"CHANNEL_MESSAGE",
				"Sin respuesta",
				message(
					"No pude verificar el resultado. Escribe «reintentar» para recuperar un apartado o «mi reserva» para consultar el estado. Solo simulación.",
				),
			),
			node(
				"end",
				"CHANNEL_MESSAGE",
				"Fin",
				message(
					"Terminó la demo. No se hizo ningún cargo ni se emitieron entradas.",
				),
			),
		],
		edges: [
			edge("START", "default", "prepare"),
			edge("prepare", "success", "api"),
			edge("api", "success", "respond"),
			edge("respond", "success", "turn"),
			edge("turn", "success", "prepare"),
			edge("turn", "exit", "end"),
			edge("turn", "expire", "end"),
			...["prepare", "api", "respond"].map((id) => edge(id, "failed", "error")),
		],
	};
}
