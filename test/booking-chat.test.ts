import assert from "node:assert/strict";
import test from "node:test";
import type { Command } from "../src/auth.ts";
import { BookingChat } from "../src/booking-chat.ts";
import type { Reservation, Result } from "../src/contracts.ts";
import { DEMO_INSTANT, demoCatalog } from "../src/fixture.ts";

const now = new Date(DEMO_INSTANT);
const pair = "Dos para La última señal hoy por la noche";
const held: Reservation = {
	reference: "demo-A",
	requestKey: "previa",
	showId: "F2",
	seats: ["B2", "B3"],
	amountMinor: 4000,
	currency: "PEN",
	expiresAt: "2026-12-18T22:10:00.000Z",
	state: "held",
};

function scenario() {
	const writes: Command[] = [];
	const db = {
		shows: demoCatalog(),
		current: { kind: "not_found" } as Result,
		next: { kind: "reservation", reservation: held } as Result,
	};
	const send = async (command: Command): Promise<Result> => {
		if (command.kind === "catalog") return { kind: "catalog", shows: db.shows };
		if (command.kind === "status") return db.current;
		writes.push(command);
		if (db.next.kind === "reservation") db.current = db.next;
		return db.next;
	};
	const chat = new BookingChat(send);
	const say = (text: string) => chat.turn(text, now);
	async function select() {
		await say(pair);
		await say("sí");
		return say("b2");
	}
	return { db, send, writes, say, select };
}

test("C02 · una entrada muestra precio y plazo del apartado de la función elegida", async () => {
	const { db, say, writes } = scenario();
	db.next = {
		kind: "reservation",
		reservation: { ...held, showId: "F1", amountMinor: 2000, seats: ["A1"] },
	};
	await say("Una entrada para hoy a las 18:00");
	assert.match(await say("sí"), /A1/);
	const result = await say("A1");
	assert.equal(writes.length, 1);
	const command = writes[0];
	assert.ok(command?.kind === "hold");
	assert.equal(command.showId, "F1");
	assert.deepEqual(command.seats, ["A1"]);
	for (const value of [
		"La última ola",
		"18 dic",
		"18:00",
		"A1",
		"S/ 20,00",
		"17:10",
		"Lima",
		"demo-A",
	])
		assert.ok(result.includes(value), value);
	assert.doesNotMatch(result, /¿pagar|confirmada/i);
});

test("C02 · el resumen utiliza el total del servicio con céntimos", async () => {
	const { db, say, select } = scenario();
	db.shows = db.shows.map((s) => ({ ...s, unitPriceMinor: 2515 }));
	db.next = {
		kind: "reservation",
		reservation: { ...held, amountMinor: 5030 },
	};
	await select();
	assert.match(await say("B3"), /S\/ 50,30/);
	db.shows = demoCatalog();
	assert.match(await say("mi reserva"), /S\/ 50,30/);
});

test("C05 · corregir la hora también invalida una selección parcial", async () => {
	const { writes, say, select } = scenario();
	await select();
	await say("mejor a las 18:00");
	await say("B3");
	assert.deepEqual(writes, []);
});

test("C05 · al corregir el día se descartan función y butaca parcial", async () => {
	const { writes, say, select } = scenario();
	await select();
	const other = await say("mejor mañana");
	assert.match(other, /19 dic.*18:00/s);
	await say("B3");
	assert.deepEqual(writes, []);
});

test("C05 · otra búsqueda a mitad de elección vuelve a pedir ambas plazas", async () => {
	const { db, writes, say, select } = scenario();
	db.next = {
		kind: "reservation",
		reservation: { ...held, showId: "F4", seats: ["B3", "A2"] },
	};
	await select();
	await say("mejor mañana");
	await say("sí");
	await say("B3");
	assert.equal(writes.length, 0);
	await say("A2");
	const command = writes[0];
	assert.ok(command?.kind === "hold");
	assert.equal(command.showId, "F4");
	assert.deepEqual(command.seats, ["B3", "A2"]);
});

test("C12 · al conocer el vencimiento se puede explorar sin repetir el apartado", async () => {
	const { db, say, writes, select } = scenario();
	await select();
	db.next = { kind: "unavailable" };
	await say("B3");
	const command = writes[0];
	assert.ok(command?.kind === "hold");
	db.current = {
		kind: "reservation",
		reservation: { ...held, state: "expired", requestKey: command.key },
	};
	assert.match(await say("mi reserva"), /venció/i);
	assert.match(await say("ver todo"), /La última ola/);
	assert.equal(writes.length, 1);
});

test("C12 · un apartado histórico de las mismas plazas no identifica una solicitud nueva", async () => {
	for (const state of ["cancelled", "expired", "changed"] as const) {
		const { db, say, writes, select } = scenario();
		db.current = { kind: "reservation", reservation: { ...held, state } };
		await select();
		db.next = { kind: "unavailable" };
		await say("B3");
		const sent = writes[0];
		assert.ok(sent?.kind === "hold");
		assert.match(await say("mi reserva"), /reintentar/i);
		db.next = {
			kind: "reservation",
			reservation: { ...held, reference: "otra", requestKey: sent.key },
		};
		const reply = await say("reintentar");
		assert.deepEqual(writes, [sent, sent]);
		assert.match(reply, /otra/);
		assert.ok(!reply.includes(sent.key));
	}
});

test("C04 · solo se envía el conjunto completo de butacas válidas y distintas", async () => {
	const { writes, say, select } = scenario();
	assert.match(await select(), /B2/);
	for (const invalid of ["B2", "C7", "A1 B3", "B4, A1, A2"]) await say(invalid);
	assert.equal(writes.length, 0);
	const result = await say("B3");
	assert.equal(writes.length, 1);
	const cmd = writes[0];
	assert.ok(cmd?.kind === "hold" && cmd.key);
	assert.deepEqual(cmd.seats, ["B2", "B3"]);
	assert.match(result, /B2 y B3/);
	assert.match(result, /S\/ 40,00/);
	assert.match(result, /pago/i);
});

test("C03 · ante conflicto, iniciar una selección completa con las alternativas del servicio", async () => {
	const { db, writes, say, select } = scenario();
	await select();
	db.next = { kind: "conflict", freeSeats: ["A2", "A3"] };
	const answer = await say("B3");
	assert.match(answer, /A2.*A3/);
	assert.doesNotMatch(answer, /pagar|apartado hasta|B2/i);
	db.next = {
		kind: "reservation",
		reservation: { ...held, seats: ["A2", "A3"] },
	};
	await say("A2");
	assert.equal(writes.length, 1);
	await say("A3");
	const [before, after] = writes;
	assert.ok(before?.kind === "hold" && after?.kind === "hold");
	assert.notEqual(before.key, after.key);
	assert.deepEqual(after.seats, ["A2", "A3"]);
});

test("C04 · agotamiento antes de completar la selección devuelve al catálogo", async () => {
	const { db, say, select, writes } = scenario();
	await select();
	db.shows = db.shows.map((s) => (s.id === "F2" ? { ...s, freeSeats: [] } : s));
	const result = await say("B3");
	assert.match(result, /otra función|cartelera|ver todo/i);
	assert.deepEqual(writes, []);
	assert.match(await say("ver todo"), /La última ola/);
});

for (const [action, command, state] of [
	["cancelar", "cancel", "cancelled"],
	["cambiar", "change", "changed"],
] as const) {
	test(`C05 · confirmar antes de ${action} y descartar el resumen anterior`, async () => {
		const { db, writes, say } = scenario();
		db.current = { kind: "reservation", reservation: held };
		assert.match(await say(action), /¿/);
		await say("no");
		assert.match(await say("sí"), /demo-A/);
		assert.deepEqual(writes, []);
		await say(action);
		db.next = { kind: "reservation", reservation: { ...held, state } };
		const answer = await say("sí");
		assert.deepEqual(writes, [{ kind: command, reference: held.reference }]);
		assert.doesNotMatch(answer, /17:10|pagar/);
		assert.doesNotMatch(await say("mi reserva"), /17:10|S\/|pagar/);
	});
}

test("C05 · el sí no afecta otro apartado que sustituyó al anterior", async () => {
	const { db, writes, say } = scenario();
	db.current = { kind: "reservation", reservation: held };
	await say("cancelar");
	db.current = {
		kind: "reservation",
		reservation: { ...held, reference: "demo-B" },
	};
	assert.match(await say("sí"), /demo-B/);
	assert.deepEqual(writes, []);
});

test("C12 · ante fallo de respuesta, reintentar con la misma clave y recuperar el mismo plazo", async () => {
	const { db, writes, say, select, send } = scenario();
	await select();
	db.next = { kind: "unavailable" };
	assert.match(await say("B3"), /reintentar/i);
	// La primera solicitud puede fallar antes de que exista una reserva propia.
	assert.match(await say("mi reserva"), /reintentar/i);
	assert.equal(writes.length, 1);
	db.next = { kind: "reservation", reservation: held };
	assert.match(await say("reintentar"), /17:10/);
	assert.equal(writes.length, 2);
	assert.deepEqual(writes[1], writes[0]);
	const reopened = new BookingChat(send);
	const answer = await reopened.turn(
		"mi reserva",
		new Date(now.getTime() + 60000),
	);
	assert.match(answer, /17:10/);
	assert.match(answer, /demo-A/);
	db.current = {
		kind: "reservation",
		reservation: { ...held, state: "expired" },
	};
	const expired = await reopened.turn("mi reserva", new Date(held.expiresAt));
	assert.match(expired, /venci|caduc|expir/i);
	assert.doesNotMatch(expired, /17:10|S\//);
	assert.equal(writes.length, 2);
});

test("C11 · no utilizar referencias escritas en el chat para buscar o cancelar apartados", async () => {
	const { say, writes } = scenario();
	const answer = await say("mi reserva demo-B");
	assert.match(answer, /no encontré/i);
	assert.doesNotMatch(answer, /demo-B|17:10|S\//);
	await say("cancelar demo-B");
	await say("sí");
	assert.deepEqual(writes, []);
});

test("C12 · si el servicio ya apartó las butacas, consultar sin repetir la escritura", async () => {
	const { db, writes, say, select } = scenario();
	await select();
	db.next = { kind: "unavailable" };
	assert.match(await say("B3"), /reintentar/i);
	db.current = { kind: "reservation", reservation: held };
	for (const text of ["reintentar", "mi reserva", "ya pagué"]) {
		const answer = await say(text);
		assert.match(answer, /demo-A/);
		assert.match(answer, /17:10/);
		assert.doesNotMatch(answer, /confirmada|pago aprobado/i);
	}
	assert.equal(writes.length, 1);
});

test("C05 · una consulta fallida interrumpe la confirmación anterior", async () => {
	for (const action of ["cambiar", "cancelar"]) {
		const { db, writes, say } = scenario();
		db.current = { kind: "reservation", reservation: held };
		assert.match(await say(action), /¿/);
		db.current = { kind: "unavailable" };
		assert.match(await say("mi reserva"), /mi reserva/i);
		db.current = { kind: "reservation", reservation: held };
		const answer = await say("sí");
		assert.equal(writes.length, 0, action);
		assert.match(answer, /demo-A/);
	}
});
