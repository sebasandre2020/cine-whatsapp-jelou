import { deepStrictEqual as equal, throws } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Script } from "node:vm";

const file = "01-TOOLS/JELOU/entrada-qa.js";
const entry = new Script(readFileSync(file, "utf8"), {
	filename: "entrada-qa.js",
});
const denied = { name: "Error", message: "QA" };

function message(type: unknown, text: unknown) {
	const fields: Record<string, unknown> = { type, text };
	return { get: (key: string) => fields[key] };
}

function memory() {
	const values = new Map<string, unknown>();
	const writes: [string, unknown][] = [];
	return {
		writes,
		get(key: string, fallback: unknown) {
			equal([key, fallback], ["cineQaA01", "libre"]);
			return values.has(key) ? values.get(key) : fallback;
		},
		set(key: string, value: unknown) {
			writes.push([key, value]);
			values.set(key, value);
		},
	};
}

test("T007 · acepta la frase una vez y rechaza repeticiones en la misma memoria", () => {
	for (const text of ["cine qa", " \tCiNE Qa\n "]) {
		const $memory = memory();
		entry.runInNewContext({ $message: message("TEXT", text), $memory });
		equal($memory.writes, [["cineQaA01", "usado"]]);
		const $message = message("TEXT", "cine qa");
		throws(() => entry.runInNewContext({ $message, $memory }), denied);
		equal($memory.writes, [["cineQaA01", "usado"]]);
	}
});

test("T007 · rechaza otros tipos y textos sin consumir el intento", () => {
	const $memory = memory();
	for (const [type, text] of [
		["IMAGE", "cine qa"],
		["text", "cine qa"],
		[["TEXT"], "cine qa"],
		[undefined, "cine qa"],
		["TEXT", "cine  qa"],
		["TEXT", "cine qa!"],
		["TEXT", "cancelar"],
		["TEXT", "ir a cine qa"],
		["TEXT", ""],
		["TEXT", undefined],
		["TEXT", null],
		["TEXT", ["cine qa"]],
		["TEXT", { trim: () => "cine qa" }],
	]) {
		throws(
			() => entry.runInNewContext({ $message: message(type, text), $memory }),
			denied,
		);
	}
	equal($memory.writes, []);
});

test("T007 · solo permite el estado libre", () => {
	const $message = message("TEXT", "cine qa");
	for (const state of [
		null,
		undefined,
		false,
		"",
		"LIBRE",
		"pendiente",
		["libre"],
	]) {
		const $memory = { ...memory(), get: () => state };
		throws(() => entry.runInNewContext({ $message, $memory }), denied);
		equal($memory.writes, []);
	}
});

test("T007 · rechaza las API ausentes o incompletas con un error genérico", () => {
	const $message = message("TEXT", "cine qa");
	const $memory = memory();
	for (const context of [
		{ $memory },
		{ $message },
		{ $message: null, $memory },
		{ $message: {}, $memory },
		{ $message, $memory: null },
		{ $message, $memory: { set: $memory.set } },
		{ $message, $memory: { get: $memory.get } },
	]) {
		throws(() => entry.runInNewContext(context), denied);
	}
	equal($memory.writes, []);
});

test("T007 · propaga fallos de lectura o escritura", () => {
	const failure = new Error("fallo simulado");
	function fail() {
		throw failure;
	}
	const $message = message("TEXT", "cine qa");
	const $memory = memory();
	for (const context of [
		{ $message: { get: fail }, $memory },
		{ $message, $memory: { ...$memory, get: fail } },
		{ $message, $memory: { ...$memory, set: fail } },
	]) {
		throws(
			() => entry.runInNewContext(context),
			(error) => error === failure,
		);
	}
	equal($memory.writes, []);
});
