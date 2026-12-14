import assert from "node:assert/strict";
import { test } from "node:test";
import { Script } from "node:vm";
import { buildStudio } from "../src/studio.ts";

const { nodes, edges } = buildStudio();
test("T008-D · el grafo espera otra respuesta y carece de salidas de red o pago", () => {
	assert.deepEqual(nodes.map((n) => n.type).sort(), [
		"CHANNEL_MESSAGE",
		"CHANNEL_MESSAGE",
		"CODE",
		"INPUT",
	]);
	const next = (id: string, branch: string) =>
		edges.find((e) => e.sourceId === id && e.branch === branch)?.targetId;
	const code = nodes.find((n) => n.type === "CODE");
	const input = nodes.find((n) => n.type === "INPUT");
	assert.ok(code && input);
	assert.equal(next("START", "default"), code.id);
	assert.equal(next(code.id, "success"), input.id);
	assert.equal(next(input.id, "success"), code.id);
	assert.equal(input.configuration.useMemory, false);
	assert.equal(input.configuration.prompt, "{{$context.cineDemoTexto}}");
	for (const id of [
		next(code.id, "failed"),
		next(input.id, "exit"),
		next(input.id, "expire"),
	]) {
		assert.equal(nodes.find((n) => n.id === id)?.type, "CHANNEL_MESSAGE");
	}
	assert.equal(edges.length, 6);
});

test("T008-D · el script empaquetado funciona entre turnos sin Node ni datos personales", () => {
	const content = nodes.find((n) => n.type === "CODE")?.configuration.content;
	assert.equal(typeof content, "string");
	assert.doesNotMatch(
		String(content),
		/\b(globalThis|require|fetch|process)\b/,
	);
	const script = new Script(String(content));
	const memory = new Map<string, unknown>();
	const reply = (text: string) => {
		let answer = "";
		script.runInNewContext(
			{
				$message: { get: (k: string) => (k === "text" ? text : "TEXT") },
				$memory: {
					getJson: (k: string, fallback: unknown) =>
						structuredClone(memory.get(k) ?? fallback),
					setJson: (k: string, v: unknown, ttl: number) => {
						assert.ok(ttl >= 600 && ttl <= 86400);
						assert.ok(Buffer.byteLength(JSON.stringify(v)) < 15000);
						memory.set(k, structuredClone(v));
					},
				},
				$context: {
					set: (k: string, v: string) => {
						assert.equal(k, "cineDemoTexto");
						answer = v;
					},
				},
			},
			{ timeout: 1500, contextCodeGeneration: { strings: false, wasm: false } },
		);
		assert.ok(answer.length > 0 && answer.length < 4096);
		return answer;
	};
	assert.match(
		reply("Dos para La última señal hoy por la noche"),
		/20:30.*40,00/s,
	);
	for (const msg of ["sí", "B2", "B3", "pagar"]) reply(msg);
	const success = reply("aprobar");
	assert.match(success, /DEMO-.*B2 y B3.*40,00/s);
	assert.equal(reply("mi reserva"), success);
});
