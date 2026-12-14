import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import { ChannelAuth } from "../src/auth.ts";
import { DEMO_INSTANT, demoCatalog } from "../src/fixture.ts";
import { createInventory, reservationService } from "../src/reservations.ts";
import { prepare, respond } from "../src/studio-v2-turn.ts";
import { withDatabase } from "./support/postgres.ts";

const all = ["A1", "A2", "A3", "A4", "B1", "B2", "B3", "B4"];
const hold = (...seats: string[]) => ({
	kind: "hold",
	key: "turn",
	showId: "F2",
	seats,
});

function simulator(quantity = 2) {
	let memory: unknown = {
		version: 2,
		session: { filters: { quantity } },
		draft: { showId: "F2", quantity, seats: [] },
	};
	return {
		begin(input: string) {
			const step = prepare(input, memory, "turn", false);
			memory = structuredClone(step.state);
			return step.command;
		},
		step(input: string, freeSeats = all) {
			const command = this.begin(input);
			assert.equal(command.kind, "catalog", input);
			const reply = respond(input, memory, command, {
				kind: "catalog",
				shows: demoCatalog().map((show) => ({ ...show, freeSeats })),
			});
			memory = structuredClone(reply.state);
			return reply.text;
		},
	};
}

test("C31 · un solo intento aparta las dos butacas elegidas juntas o por separado", () => {
	for (const text of [
		"A3 y A4",
		"a3,a4",
		"A3  A4",
		"Quiero A3 y A4",
		"Las butacas A3 y A4",
		"Dame la A3 y la A4 por favor",
		"A3 / A4",
	])
		assert.deepEqual(simulator().begin(text), hold("A3", "A4"), text);
	const chat = simulator();
	assert.match(chat.step("La A3"), /Elegiste A3.*segunda butaca/s);
	assert.deepEqual(chat.begin("ahora A4"), hold("A3", "A4"));
	assert.deepEqual(simulator(1).begin("Quiero la B1"), hold("B1"));
});

test("C31 · errores, negaciones y preguntas no crean un apartado ni pierden la elección previa", () => {
	for (const input of [
		"No quiero A3 y A4",
		"¿A3 y A4?",
		"A3 o A4",
		"Cancela A3 y A4",
		"A3 A4 y B2",
		"A3 y A4 mañana",
		"A3 y A4 pagar",
	])
		assert.equal(simulator().begin(input).kind, "catalog", input);
	assert.match(simulator().step("A3 y A3"), /repetida/i);
	assert.match(simulator().step("A3 y Z9"), /Z9 no existe/);
	assert.match(simulator(1).step("A3 y A4"), /1 entrada/);
	const chat = simulator();
	chat.step("A3");
	assert.match(chat.step("A3"), /[Yy]a elegiste A3/);
	assert.match(chat.step("Z9"), /Z9 no existe/);
	assert.match(simulator().step("B1", ["A3", "A4"]), /B1.*ocupada/);
	assert.deepEqual(chat.begin("A4"), hold("A3", "A4"));
});

test("C31 · si la segunda butaca se ocupa, el servicio devuelve alternativas sin crear un apartado parcial", () => {
	const step = prepare(
		"A3 y A4",
		{
			version: 2,
			draft: { showId: "F2", quantity: 2, seats: ["A3"] },
		},
		"turn",
	);
	assert.deepEqual(step.command, hold("A3", "A4"));
	const reply = respond("A3 y A4", step.state, step.command, {
		kind: "conflict",
		freeSeats: ["A2", "A3", "B1"],
	});
	assert.match(reply.text, /Cambió el cupo.*A2.*A3/s);
	assert.doesNotMatch(reply.text, /Apartado de prueba|una butaca por mensaje/);
	assert.deepEqual(
		prepare("A2 y A3", reply.state, "turn").command,
		hold("A2", "A3"),
	);
});

test("C31 · cambiar, quitar y descartar antes de apartar", () => {
	const chat = simulator();
	chat.step("A3");
	assert.match(chat.step("Mejor cambia A3 por B2"), /B2.*segunda butaca/s);
	assert.match(chat.step("Quita la B2"), /primera butaca/);
	chat.step("A4");
	assert.match(chat.step("No quiero esas"), /primera butaca/);
	assert.deepEqual(chat.begin("A3 y B1"), hold("A3", "B1"));
});

test("C31 · la vista de la sala distingue ocupadas, libres y la elección parcial", () => {
	const chat = simulator();
	const map = chat.step("Muéstrame las disponibles otra vez", all.slice(2));
	assert.match(map, /PANTALLA.*🟥.*🟥.*🟩A3.*🟩A4.*🟩B1.*🟩B4/s);
	assert.match(map, /«A3 y A4».*dos juntas/s);
	assert.doesNotMatch(map, /A1|A2/);
	assert.match(chat.step("A3", all.slice(2)), /🟦A3.*Disponibles · A4, B1/s);
});

test("C31 · proponer por posición, pasillo y cercanía sin apartar hasta el sí", () => {
	for (const [text, options, expected] of [
		["Dos juntas", ["A1", "A3", "A4", "B1"], ["A3", "A4"]],
		["Asientos juntos", all, ["A2", "A3"]],
		["Junto al pasillo", all, ["A1", "A2"]],
		["Dos asientos juntos en la fila B", all, ["B2", "B3"]],
		["Las mejores disponibles", all, ["A2", "A3"]],
		["Las de adelante", all, ["A2", "A3"]],
		["Al fondo", all, ["B2", "B3"]],
		["En el centro", all, ["A2", "A3"]],
		["Prefiero la fila B", all, ["B2", "B3"]],
		["Cualquiera", ["A4", "B1"], ["A4", "B1"]],
		["Cerca del pasillo", ["A2", "A3", "B4"], ["B4"]],
		["Una atrás", all, ["B2"]],
	] as const) {
		const chat = simulator(expected.length);
		const response = chat.step(text, [...options]);
		assert.match(response, /Te propongo.*«sí»/s, text);
		assert.ok(response.includes(expected.join(" y ")), text);
		assert.deepEqual(chat.begin("Sí"), hold(...expected), text);
	}
});

test("C31 · una corrección relativa evita la propuesta anterior y explica si hay que cambiar de fila", () => {
	const chat = simulator();
	const correction = "Quería las de al lado, no esas";
	assert.match(chat.step(correction), /lado de qu/);
	chat.step("dos juntas", ["A1", "A2"]);
	assert.match(chat.step(correction), /Te propongo A3 y A4/);
	assert.deepEqual(chat.begin("sí"), hold("A3", "A4"));
	const other = simulator();
	other.step("dos juntas");
	assert.match(other.step(correction), /otra fila.*Te propongo B2 y B3/s);
	assert.deepEqual(other.begin("sí"), hold("B2", "B3"));
});

test("C31 · aclara la falta de una fila intermedia en la sala y propone asientos centrales", () => {
	const chat = simulator();
	const reply = chat.step(
		"Quiero estar cómodo y no tan cerca de la pantalla, pero tampoco muy atrás",
	);
	assert.match(reply, /dos filas.*centro.*Te propongo B2 y B3.*«sí»/s);
	assert.deepEqual(chat.begin("sí"), hold("B2", "B3"));
});

test("C31 · las parejas están en la misma fila y respetan la primera elección", () => {
	const chat = simulator();
	assert.match(chat.step("Dos juntas", ["A4", "B1"]), /no hay.*juntas/i);
	assert.equal(chat.begin("sí").kind, "catalog");
	chat.step("B1");
	assert.match(chat.step("Juntas"), /B1 y B2/);
	assert.deepEqual(chat.begin("sí"), hold("B1", "B2"));
});

test("C31 · una propuesta caduca al pedir otra cosa o al rechazarla", () => {
	for (const input of [
		"no",
		"Mi reserva",
		"no quiero esas",
		"ayuda",
		"x".repeat(241),
	]) {
		const chat = simulator();
		chat.step("Dos juntas");
		chat.begin(input);
		assert.equal(chat.begin("sí").kind, "catalog", input);
	}
	const chat = simulator();
	chat.step("En el centro");
	assert.match(chat.step("Cambia A2 por A4"), /Te propongo.*A4 y A3/s);
	assert.deepEqual(chat.begin("sí"), hold("A4", "A3"));
});

test("C31 · no se ofrece una posición contradictoria, inventada ni ajena a la cantidad", () => {
	for (const input of [
		"En la fila C",
		"Dos juntas adelante y atrás",
		"Quiero tres juntas",
		"Las dos en la fila B o en la fila A",
		"Dos juntas",
	]) {
		const chat = simulator(input === "Dos juntas" ? 1 : 2);
		assert.doesNotMatch(chat.step(input), /Te propongo/);
		assert.equal(chat.begin("sí").kind, "catalog");
	}
});

test("C31 · una segunda pareja explícita que reemplaza la primera elección necesita confirmación", () => {
	const chat = simulator();
	chat.step("B1");
	assert.match(chat.step("A3 y A4"), /Te propongo A3 y A4/);
	assert.deepEqual(chat.begin("sí"), hold("A3", "A4"));
});

test("C31 · una propuesta no retiene plazas y el inventario protege la pareja completa", async () => {
	await withDatabase(async (pool) => {
		await createInventory(pool, demoCatalog());
		const now = new Date(DEMO_INSTANT);
		const auth = new ChannelAuth(randomBytes(32));
		const run = reservationService(pool, auth, () => now);
		function user() {
			const identity = { channel: "local", contact: randomUUID() };
			let memory: unknown;
			return async (text: string) => {
				const { command, state } = prepare(text, memory, randomUUID(), false);
				const result = await run(auth.sign(identity, command, now));
				const reply = respond(text, state, command, result);
				memory = reply.state;
				return reply.text;
			};
		}
		const one = user(),
			two = user();
		for (const send of [one, two]) {
			await send("Dos entradas para La última señal hoy por la noche");
			assert.match(await send("sí"), /Elige ambas a la vez.*PANTALLA/s);
		}
		assert.match(await one("Dos juntas"), /Te propongo A2 y A3/);
		assert.equal((await pool.query("SELECT * FROM reservations")).rowCount, 0);
		assert.match(await two("A3 y A4"), /Apartado de prueba.*A3 y A4.*40,00/s);
		assert.match(await one("sí"), /Cambió el cupo.*Disponibles · A1, A2, B1/s);
		assert.deepEqual(
			(await pool.query("SELECT seats FROM reservations")).rows,
			[{ seats: ["A3", "A4"] }],
		);
		assert.match(await one("A1 y A2"), /Apartado de prueba.*A1 y A2/s);
	});
});
