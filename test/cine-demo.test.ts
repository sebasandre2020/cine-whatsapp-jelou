import assert from "node:assert/strict";
import test from "node:test";
import { cineDemo } from "../src/cine-demo.ts";

const start = Date.parse("2026-12-13T22:00:00Z");
const request = "Dos para La última señal hoy por la noche";
function contact() {
	let memory: unknown;
	return (input: string, elapsed = 0) => {
		const reply = cineDemo(input, memory, start + elapsed);
		const serialized = JSON.stringify(reply.state);
		assert.ok(serialized.length < 3000);
		memory = JSON.parse(serialized);
		assert.match(reply.text, /demo.*sin (?:cargo|cobro)/i);
		return reply.text;
	};
}

test("Demo · una aprobación ficticia tras seleccionar dos butacas en turnos separados", () => {
	const say = contact();
	assert.match(say("Hola"), /18 dic.*cartelera/is);
	assert.match(say(request), /La última señal.*20:30.*40,00.*Eliges/s);
	assert.match(say("Sí"), /A1.*B2.*B3/s);
	assert.match(say("B2"), /segunda butaca.*B3/is);
	assert.match(say("B3"), /La última señal.*B2 y B3.*40,00.*17:10.*pagar/is);
	assert.doesNotMatch(say("aprobar"), /confirmada/i);
	assert.match(say("pagar"), /pendiente.*aprobar.*rechazar.*vencer/is);
	assert.match(say("ya pagué"), /pendiente/i);
	const receipt = say("aprobar");
	assert.match(receipt, /confirmada.*DEMO-.*B2 y B3.*40,00.*sin validez/is);
	assert.equal(say("mi reserva"), receipt);
	assert.equal(say("aprobar"), receipt);
});

function hold() {
	const say = contact();
	for (const msg of [request, "sí", "B2", "B3"]) say(msg);
	return say;
}

test("Demo · triaje en varios turnos, una butaca, nueva búsqueda y aislamiento", () => {
	const say = contact();
	assert.match(
		say("Mañana entre las 6 y las 9 de la noche"),
		/19 dic.*18:00.*20:30/s,
	);
	assert.match(say("la de las 20:30"), /La última ola.*entradas/s);
	assert.match(say("una"), /primera butaca/);
	assert.match(say("a1"), /La última ola.*A1.*20,00/s);
	assert.match(contact()("mi reserva"), /No tienes/);
	say("pagar");
	say("aprobar");
	assert.match(say("nueva búsqueda"), /cartelera/i);
	assert.match(say("mi reserva"), /No tienes/);
});

test("Demo · no renueva el límite de diez minutos, ni con pago pendiente", () => {
	const say = hold();
	assert.match(say("pagar", 599999), /pendiente.*17:10/s);
	assert.match(say("aprobar", 600000), /venció.*liberaron/is);
	assert.doesNotMatch(say("aprobar", 600001), /confirmada/);
	assert.match(hold()("pagar", 600000), /venció/i);
});

test("Demo · rechazo y vencimiento simulado solo después de solicitar el pago", () => {
	for (const command of ["rechazar", "vencer"]) {
		const say = hold();
		assert.match(say(command), /Resumen/);
		const pending = say("pagar");
		assert.equal(say("pagar"), pending);
		assert.equal(say("mi reserva"), pending);
		assert.match(say(command), command === "rechazar" ? /rechazado/ : /venció/);
		assert.match(say("mi reserva"), /No tienes/);
		assert.match(say(request), /Eliges/);
	}
});

test("Demo · cambiar o cancelar un apartado exige confirmación inmediata", () => {
	for (const command of [
		"cambiar",
		"cancelar",
		"reiniciar demo",
		"nueva búsqueda",
	]) {
		const say = hold();
		assert.match(say(command), /liberar.*B2 y B3.*sí/is);
		assert.match(say("mi reserva"), /Resumen/);
		assert.match(say("sí"), /Resumen/);
		say(command);
		assert.match(say("no"), /Resumen/);
		say(command);
		assert.match(say("sí"), /liberaron.*cartelera/is);
		assert.match(say("mi reserva"), /No tienes/);
	}
});

test("C04 · la demo explica la selección de una sola butaca válida en cada turno", () => {
	const say = contact();
	say(request);
	say("sí");
	assert.match(say("B2 y B3"), /una butaca.*primera butaca/is);
	say("B2");
	assert.match(say("B2"), /ya elegiste.*segunda butaca/is);
	assert.match(say("C2"), /no está disponible.*segunda butaca/is);
	assert.match(say("cambiar"), /cartelera/i);
	say(request);
	say("sí");
	assert.match(say("B2"), /segunda butaca/);
	assert.match(say("B3"), /Resumen.*B2 y B3.*40,00/s);
});

test("C18 · consultar el estado o saludar conserva los filtros de la demo", () => {
	for (const message of ["mi reserva", "Hola", "Buenos días"]) {
		const say = contact();
		say(request);
		say(message);
		const next = say("mejor mañana");
		assert.match(next, /La última señal.*19 dic.*18:00.*40,00/s);
		assert.doesNotMatch(next, /20:30|15:30|última ola/);
	}
});

test("C17 · una consulta o un saludo invalidan la confirmación anterior", () => {
	for (const interrupt of ["Hola", "Buenos días", "mi reserva", "inicio"]) {
		const say = contact();
		say("Mañana por la tarde quiero ver La última ola");
		say(interrupt);
		assert.doesNotMatch(say("sí"), /20:30/);
		say("nueva búsqueda");
		say(request);
		say(interrupt);
		assert.doesNotMatch(say("sí"), /primera butaca/);
	}
});

test("C19 · la hora ambigua y la función elegida sobreviven a una consulta", () => {
	for (const interrupt of ["Hola", "mi reserva", "inicio"]) {
		const say = contact();
		say("Hoy a las 8");
		say(interrupt);
		assert.match(say("de la noche"), /No encontré.*20:00/s);
		say("nueva búsqueda");
		say("Cartelera");
		say("3");
		say(interrupt);
		assert.match(say("dos"), /19 dic.*15:30.*primera butaca/s);
	}
});

test("C21 · consultar mientras se elige una butaca conserva la selección parcial", () => {
	const say = contact();
	say(request);
	say("sí");
	assert.match(say("mi reserva"), /no tienes un apartado.*primera butaca/is);
	say("B2");
	assert.match(
		say("mi reserva"),
		/no tienes un apartado.*B2.*segunda butaca/is,
	);
	assert.match(say("B3"), /Resumen.*B2 y B3/s);
});

test("C21 · una compra pendiente no permite liberar ni reiniciar el apartado", () => {
	for (const reset of [
		"cambiar",
		"cancelar",
		"reiniciar demo",
		"nueva búsqueda",
	]) {
		const say = hold();
		const pending = say("pagar");
		for (const msg of [reset, "sí", "mi reserva", "pagar"]) {
			assert.equal(say(msg), pending);
		}
		assert.match(say("aprobar"), /confirmada/i);
	}
});

test("Demo · la conversación descarta datos libres y se recupera de memoria ilegible", () => {
	const invalid = "correo privado.secret@example.org";
	for (const state of [
		null,
		{},
		{ stage: "search" },
		{
			stage: "search",
			session: { filters: {}, textVersion: invalid, extra: invalid },
		},
		{ stage: "search", session: { filters: { extra: invalid } } },
		{
			stage: "search",
			session: {
				filters: {},
				question: { kind: "relax", field: { toString: null } },
			},
		},
		{ stage: "choose", showId: "F2" },
		{
			stage: "held",
			showId: "F2",
			quantity: 1,
			seats: [invalid],
			until: start + 123456,
		},
		{
			stage: "confirmed",
			showId: "F2",
			quantity: 2,
			seats: ["B1", "B1"],
			until: start + 1,
		},
		{
			stage: "search",
			session: { filters: { title: invalid }, question: { kind: "list" } },
		},
	]) {
		const result = cineDemo(invalid, state, start);
		assert.doesNotMatch(
			JSON.stringify(result),
			/privado|confirmada|pago pendiente/,
		);
	}
});

test("Demo · un mensaje tardío, una hora inválida o un texto libre no confirman al cancelar", () => {
	const say = hold();
	say("pagar");
	assert.match(say("cancelar"), /pendiente/i);
	assert.match(say("aprobar", Number.NaN), /reloj|hora/i);
	assert.match(say("aprobar", 600000), /venció/i);
});

test("Demo · no almacena mensajes largos ni los convierte en comandos", () => {
	const reply = cineDemo("ultima ".repeat(1000), undefined, start);
	assert.ok(JSON.stringify(reply).length < 1000);
	assert.match(reply.text, /breve|corto/);
});

test("Demo · descarta secuencias largas de dígitos al pedir una aclaración horaria", () => {
	for (const expression of [
		"entre las 6 y las 987654321",
		"entre las 6 y las 9:123",
		"las 008",
	]) {
		const result = cineDemo(expression, undefined, start);
		assert.doesNotMatch(JSON.stringify(result.state), /987654321|9:123|008/);
	}
	const say = contact();
	assert.match(say("mañana entre las 6 y las 9"), /mañana.*noche/i);
	assert.match(say("de la noche"), /19 dic.*18:00.*20:30/s);
});

test("Demo · descarta horas inseguras procedentes de una memoria anterior", () => {
	for (const hour of ["entre las 6 y las 987654321", "correo privado las 8"]) {
		const session = {
			filters: {},
			question: { kind: "clarify", fields: ["time"], hour },
		};
		const result = cineDemo(
			"x".repeat(241),
			{ stage: "search", session },
			start,
		);
		assert.doesNotMatch(JSON.stringify(result.state), /987654321|privado/);
	}
});

test("Demo · los errores de longitud y de reloj invalidan la confirmación de liberar", () => {
	for (const invalidClock of [false, true]) {
		const say = hold();
		say("cancelar");
		if (invalidClock) say("sí", Number.NaN);
		else say("x".repeat(241));
		assert.match(say("sí"), /Resumen.*B2 y B3/s);
	}
});
