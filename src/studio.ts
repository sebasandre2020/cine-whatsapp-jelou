import { mkdirSync, writeFileSync } from "node:fs";
import { buildSync } from "esbuild";

// El nodo se ejecuta en el sandbox de Brain, sin Node ni acceso al inventario real.
function script() {
	const { outputFiles } = buildSync({
		entryPoints: ["src/studio-node.ts"],
		bundle: true,
		write: false,
		platform: "neutral",
		format: "iife",
		target: "es2022",
		charset: "utf8",
		minify: true,
	});
	const content = outputFiles[0]?.text;
	if (!content) throw new Error("No se pudo empaquetar el nodo de la demo.");
	return content;
}

function node(
	id: string,
	type: string,
	title: string,
	position: [number, number],
	configuration: Record<string, unknown>,
) {
	return { id, type, title, position, configuration };
}

function link(id: string, sourceId: string, branch: string, targetId: string) {
	return { id, sourceId, branch, targetId };
}

// START representa el nodo de inicio que ya existe en la copia local de Jelou.
export function buildStudio() {
	const code = "tmp_cine",
		input = "tmp_turno";
	return {
		nodes: [
			node(code, "CODE", "Reservas de cine · Demo", [1180, 330], {
				title: "Reservas de cine · Demo",
				content: script(),
				memoryVersion: "v2",
			}),
			node(input, "INPUT", "Conversación de prueba", [1630, 265], {
				prompt: "{{$context.cineDemoTexto}}",
				variable: "cineDemoEntrada",
				useMemory: false,
			}),
			node("tmp_error", "CHANNEL_MESSAGE", "Error de simulación", [1180, 790], {
				messages: [
					{
						type: "text",
						text: "No pude procesar este turno de la demo. Vuelve a intentarlo. No se hizo ningún cargo.",
					},
				],
			}),
			node("tmp_salida", "CHANNEL_MESSAGE", "Fin de la demo", [2090, 635], {
				messages: [
					{
						type: "text",
						text: "Terminó la conversación de prueba. No hubo cargos ni se emitieron entradas.",
					},
				],
			}),
		],
		edges: [
			link("tmp_inicio", "START", "default", code),
			link("tmp_respuesta", code, "success", input),
			link("tmp_fallo", code, "failed", "tmp_error"),
			link("tmp_continuar", input, "success", code),
			link("tmp_salir", input, "exit", "tmp_salida"),
			link("tmp_expirar", input, "expire", "tmp_salida"),
		],
	};
}

if (import.meta.main) {
	mkdirSync("dist", { recursive: true });
	writeFileSync("dist/cine-demo.json", JSON.stringify(buildStudio(), null, 2));
}
