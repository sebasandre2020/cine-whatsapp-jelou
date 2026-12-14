import { deepStrictEqual as equal } from "node:assert/strict";
import { test } from "node:test";
import { parseSchedule } from "../src/schedule.ts";

const now = new Date("2026-12-18T22:00:00Z");
const today = "2026-12-18";
const day = "2026-12-19";
const bound = (time: string, inclusive = true) => ({ time, inclusive });
const between = (start: string, end = start, inclusive = true) => ({
	from: bound(start),
	to: bound(end, inclusive),
});
const morning = between("06:00", "12:00", false);

const cases: [string, ReturnType<typeof parseSchedule>][] = [
	["quiero ver la ultima senal", {}],
	["2", {}],
	["la 2", {}],
	["dos entradas para manana", { day }],
	["la ultima ola manana", { day }],
	["el viernes", { day: today }],
	["el lunes", { day: "2026-12-21" }],
	["2026-12-19", { day }],
	["19/12/2026", { day }],
	["19-12-2026", { day }],
	["29/02/2026", { issue: "day" }],
	["29/02/2028", { day: "2028-02-29" }],
	[
		"manana entre las 6 y las 9 de la noche",
		{ day, time: between("18:00", "21:00") },
	],
	["la de las 20:30", { time: between("20:30") }],
	["20:30", { time: between("20:30") }],
	[
		"dos para la ultima senal hoy despues de las 7 de la noche",
		{ day: today, time: { from: bound("19:00", false) } },
	],
	[
		"despues de las siete de la noche",
		{ time: { from: bound("19:00", false) } },
	],
	["si otros horarios", { time: null }],
	["cualquier dia", { day: null }],
	["hoy por la noche", { day: today, time: { from: bound("18:00") } }],
	["mejor manana", { day }],
	["pasado manana", { day: "2026-12-20" }],
	["a las 8", { issue: "time" }],
	["manana a las 8 de la manana", { day, time: between("08:00") }],
	["a las 8 por la noche", { time: between("20:00") }],
	["por la noche a las 20:30", { time: between("20:30") }],
	["a las 8:30 p m", { time: between("20:30") }],
	["desde las 18 hasta las 21", { time: between("18:00", "21:00") }],
	["entre las 11 am y las 2 pm", { time: between("11:00", "14:00") }],
	["entre la 1 y las 4 de la tarde", { time: between("13:00", "16:00") }],
	["desde la una de la tarde", { time: { from: bound("13:00") } }],
	["dos y entre las 18:00 o las 21:00", { issue: "time" }],
	["12am", { time: between("00:00") }],
	["12 pm", { time: between("12:00") }],
	[
		"19 de diciembre por la tarde",
		{ day, time: between("12:00", "18:00", false) },
	],
	["el sabado desde las 18:00", { day, time: { from: bound("18:00") } }],
	[
		"19 dic despues de las 18:00",
		{ day, time: { from: bound("18:00", false) } },
	],
	[
		"19/12 entre las 15:30 y las 18:00",
		{ day, time: between("15:30", "18:00") },
	],
	["manana por la manana", { day, time: morning }],
	["por la manana", { time: morning }],
	["hasta las 6 pm", { time: { to: bound("18:00") } }],
	["antes de las 18:00", { time: { to: bound("18:00", false) } }],
	["manana a las 8", { day, issue: "time" }],
	["hoy entre 21:00 y 18:00", { day: today, issue: "time" }],
	["24:00", { issue: "time" }],
	["18:60", { issue: "time" }],
	["20:30 o 21:00", { issue: "time" }],
	["manana entre las 18:00", { day, issue: "time" }],
	["manana entre 15:30 y 18:00", { day, time: between("15:30", "18:00") }],
	["123:00", { issue: "time" }],
	["009:00", { issue: "time" }],
	["32 de diciembre a las 20:30", { issue: "day", time: between("20:30") }],
	["hoy o manana", { issue: "day" }],
];
for (const [text, expected] of cases)
	test(`C13–C20 · ${text}`, () => equal(parseSchedule(text, now), expected));

test("C20 · el día cambia a medianoche en Lima, incluso al cambiar el año", () => {
	const before = new Date("2027-01-01T04:59:59Z");
	const after = new Date("2027-01-01T05:00:00Z");
	equal(parseSchedule("hoy", before), { day: "2026-12-31" });
	equal(parseSchedule("manana", before), { day: "2027-01-01" });
	equal(parseSchedule("hoy", after), { day: "2027-01-01" });
});
