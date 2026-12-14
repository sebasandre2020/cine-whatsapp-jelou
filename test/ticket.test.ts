import assert from "node:assert/strict";
import { test } from "node:test";
import { Script } from "node:vm";
import { buildSync } from "esbuild";
import { encode } from "uqr";
import { ticketQR } from "../src/ticket.ts";

const ref = "a4f453e5-a4e3-409a-9087-31330228c839";

test("C35 · El QR compacto codifica únicamente el comprobante de la reserva", () => {
	const text = ticketQR(ref);
	assert.equal(text, ticketQR(ref));
	assert.notEqual(text, ticketQR(ref.replace("39", "42")));
	const lines = text.split("\n");
	assert.equal(lines.shift(), "QR de prueba");
	assert.equal(lines.shift(), "```");
	assert.equal(lines.pop(), "```");
	assert.ok(lines.length <= 16);
	const matrix: boolean[][] = [];
	for (const line of lines) {
		assert.ok(line.length <= 31);
		assert.match(line, /^[█▀▄\u00A0]+$/u);
		matrix.push(
			Array.from(line, (c) => c === "█" || c === "▀"),
			Array.from(line, (c) => c === "█" || c === "▄"),
		);
	}
	const target = encode(`DEMO-${ref}`, { border: 1 });
	assert.deepEqual(matrix.slice(0, target.size), target.data);
});

test("C35 · Evita codificar mensajes de chat, URLs o referencias inválidas", () => {
	for (const invalid of [
		"",
		"mi reserva",
		"https://example.test",
		`DEMO-${ref}`,
		`${ref}\n`,
		ref.replace("-4", "-0"),
		ref.replace("-9", "-0"),
	])
		assert.equal(ticketQR(invalid), "");
});

test("C35 · Studio genera el mismo QR sin API de navegador ni conexión externa", () => {
	const code = buildSync({
		entryPoints: ["src/ticket.ts"],
		bundle: true,
		write: false,
		target: "es2022",
		platform: "neutral",
		format: "iife",
		globalName: "ticket",
	}).outputFiles[0]?.text;
	assert.ok(code);
	assert.equal(
		new Script(`${code}\nticket.ticketQR(ref)`).runInNewContext(
			{ ref },
			{ timeout: 1500 },
		),
		ticketQR(ref),
	);
});
