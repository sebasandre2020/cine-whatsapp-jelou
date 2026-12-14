import {
	deepStrictEqual as equal,
	notStrictEqual,
	throws,
} from "node:assert/strict";
import { test } from "node:test";
import { type Filters, type Show, searchShows } from "../src/catalog.ts";
import { demoCatalog } from "../src/fixture.ts";

const now = new Date("2026-12-18T22:00:00Z");
const tomorrow = "2026-12-19";
const all = ["F1", "F2", "F3", "F4", "F5"];
const bound = (time: string, inclusive = true) => ({ time, inclusive });

function ids(
	filters: Filters,
	catalog: readonly Show[] = demoCatalog(),
	clock = now,
) {
	const result = searchShows(catalog, filters, clock);
	if (result.kind !== "results") throw new Error(result.kind);
	return result.shows.map((s) => s.id);
}

test("C02: cinco funciones reproducibles con precio menor y butacas independientes", () => {
	const shows = demoCatalog();
	equal(
		shows.map((s) => [s.id, s.day, s.time, s.title]),
		[
			["F1", "2026-12-18", "18:00", "La última ola"],
			["F2", "2026-12-18", "20:30", "La última señal"],
			["F3", tomorrow, "15:30", "La última señal"],
			["F4", tomorrow, "18:00", "La última señal"],
			["F5", tomorrow, "20:30", "La última ola"],
		],
	);
	for (const s of shows) {
		equal([s.room, s.unitPriceMinor, s.currency], ["Sala 1", 2000, "PEN"]);
		equal(s.freeSeats, ["A1", "A2", "A3", "A4", "B1", "B2", "B3", "B4"]);
	}
	notStrictEqual(shows[0]?.freeSeats, shows[1]?.freeSeats);
});

test("la fecha de la demo se puede desplazar sin cambiar los horarios locales", () => {
	equal(demoCatalog("2026-12-31").at(-1)?.day, "2027-01-01");
	equal(demoCatalog("2028-02-28").at(-1)?.day, "2028-02-29");
	throws(() => demoCatalog("2026-02-29"), RangeError);
});

const cases: [string, Filters, string[]][] = [
	[
		"C13 titulo sin tildes",
		{ title: "  LA   ULTIMA senal " },
		["F2", "F3", "F4"],
	],
	[
		"C14 intervalo",
		{ day: tomorrow, from: bound("18:00"), to: bound("21:00") },
		["F4", "F5"],
	],
	[
		"C14 hora exacta",
		{ day: tomorrow, from: bound("20:30"), to: bound("20:30") },
		["F5"],
	],
	[
		"C15 filtros combinados",
		{
			title: "señal",
			day: "2026-12-18",
			from: bound("19:00", false),
			quantity: 2,
		},
		["F2"],
	],
	["C16 cartelera completa", {}, all],
	[
		"C17 sin coincidencias",
		{ day: tomorrow, title: "ola", to: bound("18:00", false) },
		[],
	],
	["C17 quitar hora", { day: tomorrow, title: "ola" }, ["F5"]],
	[
		"C18 cambiar día",
		{ day: tomorrow, title: "señal", from: bound("18:00"), quantity: 2 },
		["F4"],
	],
	[
		"C18 retirar título",
		{ day: tomorrow, from: bound("18:00"), quantity: 2 },
		["F4", "F5"],
	],
	[
		"C19 título aclarado",
		{ day: tomorrow, title: "señal", quantity: 2 },
		["F3", "F4"],
	],
	[
		"C20 por la tarde",
		{ day: tomorrow, from: bound("12:00"), to: bound("18:00", false) },
		["F3"],
	],
	[
		"C20 después de las 18",
		{ day: tomorrow, from: bound("18:00", false) },
		["F5"],
	],
	[
		"C20 ambos límites",
		{ day: tomorrow, from: bound("15:30"), to: bound("18:00") },
		["F3", "F4"],
	],
	[
		"C20 por la mañana",
		{ day: tomorrow, from: bound("06:00"), to: bound("12:00", false) },
		[],
	],
];
for (const [label, filters, expected] of cases)
	test(label, () => {
		equal(ids(filters), expected);
	});

test("C19: distinguir dos títulos posibles de una búsqueda sin resultados", () => {
	const catalog = demoCatalog();
	equal(searchShows(catalog, { title: "La última" }, now), {
		kind: "ambiguous",
		titles: ["La última ola", "La última señal"],
	});
	equal(ids({ title: "inexistente" }), []);
	const exact = catalog.map((s) =>
		s.id === "F1" ? { ...s, title: "La última" } : s,
	);
	equal(ids({ title: "La última" }, exact), ["F1"]);
});

test("C15 y C16: cupo para uno o dos, sin modificar el inventario", () => {
	const catalog = demoCatalog().map((s) =>
		s.id === "F1"
			? { ...s, freeSeats: [] }
			: s.id === "F2"
				? { ...s, freeSeats: ["B2"] }
				: s,
	);
	equal(ids({ quantity: 2 }, catalog), ["F3", "F4", "F5"]);
	equal(ids({}, catalog), ["F2", "F3", "F4", "F5"]);
	equal(catalog[1]?.freeSeats, ["B2"]);
});

test("C16: ordenar por fecha, hora e ID sin mutar la fuente", () => {
	const catalog = demoCatalog().reverse();
	equal(ids({}, catalog), all);
	equal(
		catalog.map((s) => s.id),
		all.toReversed(),
	);
	const first = catalog.at(-1);
	if (!first) throw new Error("Falta F1");
	equal(ids({}, [{ ...first, id: "F9" }, first]), ["F1", "F9"]);
});

test("C16: comparar en Lima al inicio exacto y a ambos lados de medianoche UTC", () => {
	const shows = demoCatalog();
	equal(ids({}, shows, new Date("2026-12-18T22:59:59Z")), all);
	equal(ids({}, shows, new Date("2026-12-18T23:00:00Z")), all.slice(1));
	equal(ids({}, shows, new Date("2026-12-19T00:01:00Z")), all.slice(1));
	equal(ids({}, shows, new Date("2026-12-19T05:00:00Z")), all.slice(2));
});

test("C04 y C20: rechazar cantidades, fechas, títulos e intervalos inválidos", () => {
	const catalog = demoCatalog();
	const invalid: [Filters, string][] = [
		[{ quantity: 0 }, "quantity"],
		[{ quantity: 1.5 }, "quantity"],
		[{ quantity: 3 }, "quantity"],
		[{ day: "2026-02-29" }, "day"],
		[{ day: "2026-1-3" }, "day"],
		[{ title: "  " }, "title"],
		[{ from: bound("24:00") }, "time"],
		[{ to: bound("19:60") }, "time"],
		[{ from: bound("19:30"), to: bound("19:00") }, "time"],
	];
	for (const [query, field] of invalid)
		equal(searchShows(catalog, query, now), { kind: "invalid", field });
});

test("distinguir falta de catálogo o reloj inválido de cartelera vacía", () => {
	equal(searchShows(null, {}, now), { kind: "unavailable" });
	equal(searchShows(demoCatalog(), {}, new Date(NaN)), { kind: "unavailable" });
	equal(ids({}, []), []);
});

test("C13: distintas escrituras de un mismo título no pierden funciones ni duplican candidatos", () => {
	const catalog = demoCatalog().map((s) =>
		s.id === "F3" ? { ...s, title: "LA ULTIMA SENAL" } : s,
	);
	for (const title of ["la ultima senal", "senal"])
		equal(ids({ title }, catalog), ["F2", "F3", "F4"]);
	equal(searchShows(catalog, { title: "la última" }, now), {
		kind: "ambiguous",
		titles: ["La última ola", "La última señal"],
	});
});

test("C15: una plaza repetida no satisface una búsqueda para dos", () => {
	const catalog = demoCatalog().map((s) =>
		s.id === "F2" ? { ...s, freeSeats: ["B2", "B2"] } : s,
	);
	const query = { day: "2026-12-18", title: "señal" };
	equal(ids({ ...query, quantity: 2 }, catalog), []);
	const result = searchShows(catalog, query, now);
	if (result.kind !== "results") throw new Error(result.kind);
	equal(result.shows[0]?.freeSeats, ["B2"]);
	equal(catalog[1]?.freeSeats, ["B2", "B2"]);
});
