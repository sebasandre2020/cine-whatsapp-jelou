import {
	doesNotMatch,
	deepStrictEqual as equal,
	match,
	ok,
	throws,
} from "node:assert/strict";
import { test } from "node:test";
import { demoCatalog } from "../src/fixture.ts";
import { noResults, reservationMessage, showList } from "../src/messages.ts";

const catalog = demoCatalog();
const show = catalog[1];
if (!show) throw new Error("Falta F2");
const seats = ["B2", "B3"];
const reference = "CN-7K3M";
const plain = (s: string) =>
	s.replace(/\p{Extended_Pictographic}\uFE0F?/gu, "");
const details = [show.title, "18 dic", "20:30", "Lima", "Sala 1"];

function contains(message: string, ...parts: string[]) {
	for (const part of parts) ok(message.includes(part), part);
}

test("C13 y C22: agrupa días y mantiene el número de cada opción sin emojis", () => {
	const list = plain(showList(catalog.slice(1, 4)));
	equal(list.match(/\d+ dic/g), ["18 dic", "19 dic"]);
	match(list, /18 dic.*1\. 20:30.*19 dic.*2\. 15:30.*3\. 18:00/s);
	contains(
		list,
		"Lima",
		show.title,
		"S/ 20,00",
		"por entrada",
		"Elige por número",
	);
});

test("C15: una función pide confirmación con el total de ambas entradas", () => {
	const text = plain(showList([{ ...show, unitPriceMinor: 2003 }], 2));
	contains(text, ...details, "2 entradas", "S/ 40,06");
	match(text, /¿Eliges esta función\?/);
	doesNotMatch(text, /Elige por número|confirmada/);
});

test("C17: sin coincidencias conserva los filtros y propone cambiar solo uno", () => {
	const filters = {
		day: "2026-12-19",
		title: "La última ola",
		quantity: 2,
		from: { time: "12:00", inclusive: true },
		to: { time: "18:00", inclusive: false },
	};
	const text = plain(noResults(filters, "time"));
	contains(text, filters.title, "19 dic", "2 entradas", "Lima");
	contains(text, "desde las 12:00", "antes de las 18:00");
	match(text, /¿[^¿]*otros horarios\?$/);
	match(noResults(filters, "day"), /¿[^¿]*otros días\?$/);
	match(noResults(filters, "title"), /¿[^¿]*otras películas\?$/);
	doesNotMatch(noResults({}, "none"), /¿|undefined/);
});

test("C19 · una hora sin coincidencias se lee como parte de la frase", () => {
	const hour = { time: "20:00", inclusive: true };
	const text = noResults({ from: hour, to: hour }, "time");
	match(text, /en Lima a las 20:00\./);
	match(text, /¿Busco otros horarios\?/);
});

test("C22: sin emojis cada estado conserva los datos y su propia acción", () => {
	const expected = {
		summary: /hasta las 17:10.*pagar.*cambiar.*cancelar/is,
		pending: /pendiente.*mi reserva.*no vuelvas a pagar/is,
		confirmed: /reserva de prueba confirmada.*CN-7K3M.*mi reserva/is,
		rejected: /rechazado.*volver a elegir/is,
		review: /revisión.*CN-7K3M.*no vuelvas a pagar/is,
	};
	for (const kind of Object.keys(expected) as (keyof typeof expected)[]) {
		const message = plain(
			reservationMessage(kind, show, seats, { reference, expiresAt: "17:10" }),
		);
		contains(message, ...details, "B2 y B3", "S/ 40,00");
		match(message, expected[kind]);
		if (kind !== "confirmed") doesNotMatch(message, /confirmada|aprobado/i);
		if (kind !== "confirmed" && kind !== "review")
			doesNotMatch(message, /CN-7K3M/);
		doesNotMatch(message, /F2|A1|undefined/);
	}
});

test("C22: impide presentar una reserva incompleta", () => {
	throws(() => reservationMessage("summary", show, seats, {}));
	throws(() =>
		reservationMessage("summary", show, seats, { expiresAt: "24:00" }),
	);
	for (const kind of ["confirmed", "review"] as const) {
		throws(() => reservationMessage(kind, show, seats, {}));
		throws(() => reservationMessage(kind, show, seats, { reference: " " }));
	}
	for (const invalid of [[], ["B2", "B2"], [" "]])
		throws(() => reservationMessage("confirmed", show, invalid, { reference }));
	for (const missing of [
		{ title: "" },
		{ time: "" },
		{ room: "" },
		{ unitPriceMinor: 0 },
	])
		throws(() =>
			reservationMessage("confirmed", { ...show, ...missing }, seats, {
				reference,
			}),
		);
	match(reservationMessage("pending", show, ["A1"], {}), /S\/ 20,00/);
});
