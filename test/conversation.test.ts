import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import type { Command } from "../src/auth.ts";
import { filmShows } from "../src/films.ts";
import { demoCatalog } from "../src/fixture.ts";
import { prepare, respond } from "../src/studio-v2-turn.ts";

const catalog = { kind: "catalog", shows: [...demoCatalog(), ...filmShows()] };
const reference = randomUUID();
test("C32 · una corrección conserva el título, el grupo y las restricciones de edad", () => {
	const c = chat();
	c.ask("quiero algo de Marvel");
	assert.doesNotMatch(c.ask("mañana"), /Titanic|Jurassic|Toy Story/);
	c.ask("sí");
	c.ask("dos");
	assert.match(c.ask("al final voy solo"), /Avengers Endgame.*1 entrada/s);
	const family = chat();
	family.ask("una película para mis hijos de 6 y 8 años");
	assert.doesNotMatch(family.ask("mañana"), /Titanic|Jurassic|Avengers/);
	assert.match(family.ask("cartelera"), /Titanic/);
	assert.doesNotMatch(
		chat().ask("Quiero una película de acción que no sea de Marvel"),
		/Avengers/,
	);
	assert.doesNotMatch(
		chat().ask("No quiero dos entradas para Star Wars, solo una"),
		/40,00/,
	);
	assert.match(
		chat().ask("Íbamos a ser tres, pero uno ya no viene"),
		/2 entradas/,
	);
	assert.match(
		chat().ask("Salgo a las 6 de la tarde y demoro una hora en llegar"),
		/20:30/,
	);
	assert.doesNotMatch(
		chat().ask("Salgo a las 6 de la tarde y demoro una hora en llegar"),
		/17:45|18:00/,
	);
});
test("C32 · cambiar una elección conserva la otra opción sin escoger por el cliente", () => {
	const c = chat();
	c.ask("dos entradas para Avengers");
	assert.match(c.ask("la primera"), /A3/);
	assert.match(c.ask("mejor la otra"), /19 dic.*18:30.*40,00/s);
});
function chat() {
	let state: unknown;
	let command: Command = { kind: "catalog" };
	const ask = (text: string, result: unknown = catalog) => {
		const plan = prepare(text, state, randomUUID(), false);
		command = plan.command;
		const reply = respond(text, plan.state, command, result);
		state = reply.state;
		return reply.text;
	};
	return { ask, command: () => command };
}
test("C32 · la cartelera conserva elecciones y aplica horarios extremos", () => {
	const c = chat();
	assert.match(
		c.ask(
			"Hola, dame 2 entradas para la última señal. Que sea en el último horario de hoy",
		),
		/La última señal.*20:30.*40,00/s,
	);
	assert.match(c.ask("dale"), /A3/);
	assert.match(c.ask("Ayuda"), /A[1-4]/);
	assert.match(c.ask("volver"), /función|20:30/);
	assert.match(
		chat().ask("la última función de mañana"),
		/20:30.*Star Wars|Star Wars.*20:30/s,
	);
	assert.match(chat().ask("la primera disponible hoy"), /Toy Story/);
	assert.match(chat().ask("cuando salga del trabajo"), /hora/i);
	assert.match(chat().ask("quiero comprar entradas"), /Funciones/);
});
test("C32 · selección contextual, cantidad y dudas", () => {
	for (const who of [
		"mi novia y yo",
		"voy con un amigo",
		"mejor que sean dos",
		"somos dos",
	]) {
		const c = chat();
		assert.match(c.ask(`Avengers hoy ${who}`), /2 entradas.*40,00/s);
		assert.match(c.ask("esa está bien"), /A3/);
		assert.match(c.ask("al final voy solo"), /1 entrada|una entrada/i);
	}
	assert.match(chat().ask("tres entradas para Jurassic Park"), /dos entradas/i);
	const c = chat();
	c.ask("Star Wars hoy");
	assert.match(c.ask("la de las 6"), /Una o dos entradas/i);
	assert.match(c.ask("para mí solo"), /A3/);
});
test("C33 · búsqueda de franquicias, tolerancia, edades y consultas", () => {
	for (const phrase of [
		"algo de Marvel",
		"una película de acción",
		"avenger's endgame",
		"Avengres endgame",
		"una de superhéroes",
	]) {
		assert.match(chat().ask(phrase), /Avengers Endgame/i, phrase);
	}
	assert.match(chat().ask("Quiero ver La última señla"), /La última señal/);
	assert.match(chat().ask("¿Cuánto dura Titanic?"), /19[45-6] min/);
	assert.match(chat().ask("¿De qué trata Jurassic Park?"), /dinosaurio/i);
	assert.match(
		chat().ask("¿Tienen terror?"),
		/no hay|no encontr|sin funciones/i,
	);
	assert.match(chat().ask("quiero algo de menos de dos horas"), /Toy Story/);
	assert.doesNotMatch(
		chat().ask("para mis hijos de 6 y 8 años"),
		/Jurassic|Titanic|Avengers/,
	);
	assert.match(
		chat().ask("películas para mis hijos de 6 y 8 años"),
		/Toy Story/,
	);
	assert.match(chat().ask("¿Cuál es la más corta?"), /Toy Story/);
});
test("C33 · una búsqueda incompatible no permite recuperar funciones fuera de la edad indicada", () => {
	for (const request of [
		"Marvel para mis hijos de 6 y 8 años",
		"Quiero Star Wars para mis hijos de 6 y 8 años",
	]) {
		const c = chat();
		assert.match(c.ask(request), /No encontré|no coincide/);
		for (const text of [
			"mañana",
			"3",
			"dos entradas",
			"volver",
			"otra película",
		]) {
			assert.doesNotMatch(
				c.ask(text),
				/Jurassic|Avengers|Star Wars|Titanic|PANTALLA/,
			);
		}
		assert.match(c.ask("cartelera"), /Jurassic/);
	}
	const c = chat();
	c.ask("Dos entradas para Avengers hoy");
	assert.match(c.ask("sí"), /PANTALLA/);
	c.ask("Marvel para mis hijos de 6 y 8 años");
	c.ask("A3 y A4");
	assert.equal(c.command().kind, "catalog");
});
test("C33 · excluir títulos o alias no los convierte en una búsqueda positiva", () => {
	const c = chat();
	const result = c.ask("Quiero algo de acción, pero no Jurassic Park");
	assert.match(result, /Star Wars/);
	assert.doesNotMatch(result, /Jurassic|Titanic/);
	assert.doesNotMatch(c.ask("mañana"), /Jurassic|Titanic/);
	assert.doesNotMatch(chat().ask("No quiero ver Avengers Endgame"), /Avengers/);
	assert.doesNotMatch(chat().ask("Acción excepto los Vengadores"), /Avengers/);
	assert.doesNotMatch(chat().ask("Acción que no sea de Marvel"), /Avengers/);
	assert.match(
		chat().ask("No quiero dos entradas para Star Wars, solo una"),
		/Total por 1 entrada.*Star Wars/s,
	);
	assert.match(chat().ask("Prefiero Star Wars, no Jurassic Park"), /Star Wars/);
});
test("C32 · preguntas y cambios conservan el apartado hasta confirmación inequívoca", () => {
	const c = chat();
	const hold = {
		kind: "reservation",
		reservation: {
			reference,
			showId: "F6",
			state: "held",
			seats: ["A3", "A4"],
			currency: "PEN",
			amountMinor: 4000,
			expiresAt: new Date(Date.now() + 595000).toISOString(),
		},
	};
	assert.match(c.ask("mi reserva", hold), /Avengers/);
	assert.match(c.ask("cuánto tiempo me queda", hold), /min/);
	assert.match(c.ask("¿cuánto cuesta cada entrada?", hold), /20,00/);
	assert.match(c.ask("¿a qué hora termina?", hold), /23:31/);
	assert.match(c.ask("cómo puedo pagar", hold), /Mercado Pago/);
	assert.equal(c.command().kind, "status");
	assert.match(c.ask("cambia mis butacas", hold), /liberar/i);
	c.ask("¿Sí?", hold);
	assert.equal(c.command().kind, "status");
	c.ask("cancelar", hold);
	c.ask("sí?", hold);
	assert.equal(c.command().kind, "status");
	c.ask("¿pagar", hold);
	assert.equal(c.command().kind, "status");
	c.ask("cambia mis butacas", hold);
	c.ask("dale", hold);
	assert.equal(c.command().kind, "status");
	c.ask("quiero pagar", hold);
	assert.equal(c.command().kind, "demo_pay");
	c.ask("ya pagué", hold);
	assert.equal(c.command().kind, "status");
});
test("C35 · solo muestra el QR para reserva confirmada del titular", () => {
	const c = chat();
	const reservation = {
		reference,
		showId: "F6",
		state: "confirmed",
		seats: ["A3", "A4"],
		currency: "PEN",
		amountMinor: 4000,
		expiresAt: new Date().toISOString(),
		receipt: `DEMO-${reference}`,
	};
	const result = { kind: "reservation", reservation };
	const first = c.ask("perdí mi entrada", result);
	assert.match(first, /QR.*[█▀▄]/s);
	assert.equal(c.command().kind, "status");
	assert.equal(c.ask("reenvíame el QR", result), first);
	assert.doesNotMatch(
		c.ask("mi reserva", {
			kind: "reservation",
			reservation: { ...reservation, state: "expired" },
		}),
		/[█▀▄]/,
	);
});
