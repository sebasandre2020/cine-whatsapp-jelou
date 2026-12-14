import assert from "node:assert/strict";
import test from "node:test";
import type { Show } from "../src/catalog.ts";
import { DEMO_INSTANT, demoCatalog } from "../src/fixture.ts";
import { CinemaChat } from "../src/triage.ts";

const now = new Date(DEMO_INSTANT);
const user = { channel: "demo", contact: "A" };
const all = demoCatalog();
type Reply = ReturnType<CinemaChat["turn"]>;
function ids(reply: Reply) {
	return reply.options.map((o) => o.showId);
}
function chat() {
	const c = new CinemaChat(all);
	return (
		input: Parameters<CinemaChat["turn"]>[1],
		catalog: readonly Show[] | null = all,
		time = now,
	) => c.turn(user, input, catalog, time);
}
function first(reply: Reply) {
	const option = reply.options[0];
	assert.ok(option);
	return option;
}

test("C13 · solo título, sin presuponer fecha", () => {
	const reply = chat()("¡Quiero ver LA ULTIMA SENAL!");
	assert.deepEqual(ids(reply), ["F2", "F3", "F4"]);
	assert.equal(reply.filters.day, undefined);
	assert.match(reply.text, /18 dic.*19 dic/s);
});

test("C14 · el horario identifica una función de la lista y solo falta la cantidad", () => {
	const say = chat();
	assert.deepEqual(ids(say("Mañana entre las 6 y las 9 de la noche")), [
		"F4",
		"F5",
	]);
	const choice = say("la de las 20:30");
	assert.equal(choice.kind, "quantity");
	assert.match(choice.text, /ola.*20:30/s);
	assert.deepEqual(say("2").selection, { showId: "F5", quantity: 2 });
});

test("C15 · una coincidencia espera confirmación y comprueba el cupo para dos", () => {
	const phrase = "Dos para la ultima señal hoy después de las 7 de la noche";
	const say = chat();
	const result = say(phrase);
	assert.deepEqual(ids(result), ["F2"]);
	assert.equal(result.selection, undefined);
	assert.equal(result.filters.quantity, 2);
	assert.deepEqual(say("sí").selection, { showId: "F2", quantity: 2 });
	assert.equal(say("sí").selection, undefined);
	assert.equal(
		chat()(
			phrase,
			all.map((s) => ({ ...s, freeSeats: ["A1"] })),
		).kind,
		"empty",
	);
});

test("C16 · saludo, explorar, excluir agotadas o iniciadas", () => {
	const say = chat();
	const hi = say("Hola, buenos días");
	assert.equal(hi.kind, "greeting");
	assert.match(hi.text, /película.*día.*hora.*cartelera/);
	assert.deepEqual(ids(say("no sé, muéstrame todo")), [
		"F1",
		"F2",
		"F3",
		"F4",
		"F5",
	]);
	assert.deepEqual(
		ids(
			say(
				"cartelera",
				all.map((s) => (s.id === "F1" ? { ...s, freeSeats: [] } : s)),
			),
		),
		["F2", "F3", "F4", "F5"],
	);
	assert.deepEqual(
		ids(say("ver todo", all, new Date("2026-12-18T18:00:00-05:00"))),
		["F2", "F3", "F4", "F5"],
	);
});

test("C17 · una alternativa necesita un sí y conserva el título y el día", () => {
	const say = chat();
	const empty = say("Mañana por la tarde quiero ver La última ola");
	assert.equal(empty.kind, "empty");
	assert.ok(empty.filters.from);
	assert.match(empty.text, /horario/i);
	const next = say("sí, otros horarios");
	assert.deepEqual(ids(next), ["F5"]);
	assert.equal(next.filters.from, undefined);
	assert.equal(next.filters.to, undefined);
	assert.equal(next.filters.day, "2026-12-19");
	assert.ok(next.filters.title);
	assert.equal(next.selection, undefined);
});

test("C18 · reemplazar, quitar, limpiar y reiniciar son operaciones distintas", () => {
	const say = chat();
	assert.deepEqual(ids(say("Dos para La última señal hoy por la noche")), [
		"F2",
	]);
	assert.deepEqual(ids(say("mejor mañana")), ["F4"]);
	const last = say("cualquier película");
	assert.deepEqual(ids(last), ["F4", "F5"]);
	assert.equal(last.filters.quantity, 2);
	assert.equal(last.selection, undefined);
	assert.deepEqual(say("ver todo").filters, { quantity: 2 });
	assert.deepEqual(say("nueva búsqueda").filters, {});
	assert.deepEqual(all, demoCatalog());
});

test("C19 · conservar la fecha y las dos entradas al aclarar el título", () => {
	const say = chat();
	const question = say("Dos para mañana, para La última");
	assert.equal(question.kind, "clarify");
	assert.match(question.text, /ola/i);
	assert.match(question.text, /señal/i);
	const result = say("señal");
	assert.deepEqual(ids(result), ["F3", "F4"]);
	assert.equal(result.filters.quantity, 2);
});

test("C19 · aclarar una hora sin redondearla", () => {
	const say = chat();
	const question = say("a las 8");
	assert.equal(question.kind, "clarify");
	assert.match(question.text, /mañana.*noche/);
	const answer = say("por la noche");
	assert.equal(answer.kind, "empty");
	assert.equal(answer.filters.from?.time, "20:00");
	assert.deepEqual(answer.filters.from, answer.filters.to);
});

test("C20 · franjas y extremos en mensajes completos", () => {
	for (const [text, expected] of [
		["19 dic por la tarde", ["F3"]],
		["19 dic desde las 18:00", ["F4", "F5"]],
		["19 dic después de las 18:00", ["F5"]],
		["19 dic entre las 15:30 y las 18:00", ["F3", "F4"]],
		["Mañana por la mañana", []],
	] as const) {
		const result = chat()(text);
		assert.deepEqual(ids(result), expected, text);
		if (!expected.length) assert.equal(result.kind, "empty");
	}
});

test("C14 · elegir por nombre, ordinal, número o botón vigente", () => {
	for (const text of ["La última ola", "la segunda", "2", null]) {
		const say = chat();
		const list = say("dos entradas para mañana por la noche");
		const input = text ?? list.options[1];
		assert.ok(input);
		assert.deepEqual(say(input).selection, { showId: "F5", quantity: 2 });
	}
});

test("C21 · aislar contactos y canales, invalidar listas repetidas y opciones consumidas", () => {
	const c = new CinemaChat(all);
	const other = { ...user, contact: "B" };
	const elsewhere = { ...user, channel: "otro" };
	const old = first(c.turn(user, "hoy", all, now));
	const button = first(c.turn(user, "actualizar", all, now));
	assert.notEqual(old.version, button.version);
	for (const scope of [other, elsewhere]) {
		c.turn(scope, "mañana", all, now);
		assert.equal(c.turn(scope, button, all, now).kind, "stale");
	}
	assert.equal(c.turn(user, old, all, now).kind, "stale");
	assert.equal(
		c.turn(user, { ...button, showId: "F5" }, all, now).kind,
		"stale",
	);
	assert.equal(c.turn(user, button, all, now).kind, "quantity");
	assert.equal(c.turn(user, button, all, now).kind, "stale");
	assert.deepEqual(c.turn(user, "una", all, now).selection, {
		showId: "F1",
		quantity: 1,
	});
});

test("C21 · revalidar antes y después de pedir cantidad, sin cambiar de función a escondidas", () => {
	const few = all.map((s) => (s.id === "F4" ? { ...s, freeSeats: ["B2"] } : s));
	for (const known of [true, false]) {
		const say = chat();
		const button = first(
			say(known ? "dos para mañana por la noche" : "mañana por la noche"),
		);
		if (!known) assert.equal(say(button).kind, "quantity");
		const next = say(known ? button : "dos", few);
		assert.equal(next.selection, undefined);
		assert.deepEqual(ids(next), ["F5"]);
		assert.match(next.text, /disponibilidad|cupo/i);
		assert.equal(next.filters.quantity, 2);
	}
});

test("C21 · consultar tiene prioridad. Un cambio exige confirmar el mismo apartado", () => {
	const c = new CinemaChat(all);
	const held = { kind: "held", reference: "A" } as const;
	const turn = (
		text: string,
		booking = held as Parameters<CinemaChat["turn"]>[4],
	) => c.turn(user, text, all, now, booking);
	assert.equal(turn("mi reserva").kind, "status");
	assert.equal(turn("mejor mañana").kind, "confirmChange");
	assert.equal(turn("no").kind, "keep");
	assert.equal(turn("mejor mañana").kind, "confirmChange");
	assert.notEqual(turn("sí", { kind: "held", reference: "B" }).kind, "change");
	assert.equal(turn("mejor mañana").kind, "confirmChange");
	assert.equal(turn("sí").kind, "change");
	assert.equal(turn("mejor mañana", { kind: "pending" }).kind, "status");
	assert.equal(turn("sí", { kind: "pending" }).kind, "status");
	assert.equal(chat()("mi reserva").kind, "status");
});

test("Conservar preferencias entre un fallo del catálogo y el reintento", () => {
	const say = chat();
	assert.equal(
		say("mañana dos entradas para La última señal", null).kind,
		"retry",
	);
	const result = say("reintentar");
	assert.deepEqual(ids(result), ["F3", "F4"]);
	assert.equal(result.filters.quantity, 2);
});

test("Sin título conocido, cantidad válida u opción inequívoca no se puede avanzar", () => {
	const say = chat();
	const unknown = say("quiero ver Titanic mañana");
	assert.equal(unknown.kind, "clarify");
	assert.equal(unknown.options.length, 0);
	assert.deepEqual(ids(say("ola")), ["F5"]);
	assert.equal(say("sí").kind, "quantity");
	assert.equal(say("tres").kind, "clarify");
	assert.deepEqual(say("una entrada").selection, { showId: "F5", quantity: 1 });
	const other = chat();
	other("ver todo");
	assert.equal(other("sí").selection, undefined);
	assert.deepEqual(ids(other("la de las 20:30")), ["F2", "F5"]);
});

test("Al cruzar medianoche el día ya entendido no se desplaza", () => {
	const say = chat();
	say("mañana");
	const next = say("actualizar", all, new Date("2026-12-19T00:01:00-05:00"));
	assert.equal(next.filters.day, "2026-12-19");
	assert.deepEqual(ids(next), ["F3", "F4", "F5"]);
});

test("C15 · separar la cantidad de la franja horaria adyacente", () => {
	const result = chat()("mañana para dos por la noche");
	assert.equal(result.filters.quantity, 2);
	assert.deepEqual(ids(result), ["F4", "F5"]);
});

test("C19 · aclarar una hora y dar la cantidad en un único turno", () => {
	const say = chat();
	say("mañana a las 8");
	const result = say("por la noche para dos");
	assert.equal(result.kind, "empty");
	assert.equal(result.filters.from?.time, "20:00");
	assert.equal(result.filters.quantity, 2);
});

test("C14 · al aclarar la franja se conservan ambos extremos", () => {
	const say = chat();
	assert.equal(say("mañana entre las 6 y las 9").kind, "clarify");
	const result = say("por la noche");
	assert.deepEqual(ids(result), ["F4", "F5"]);
	assert.equal(result.filters.to?.time, "21:00");
});

test("C19 · aclarar un día no descarta la duda horaria", () => {
	const say = chat();
	assert.match(say("hoy o mañana a las 8").text, /día/);
	assert.match(say("mañana").text, /mañana.*noche/);
	assert.equal(say("por la noche").filters.from?.time, "20:00");
});

test("C18 · corregir una hora pendiente", () => {
	const say = chat();
	say("mañana a las 8");
	say("mejor a las 6");
	assert.deepEqual(ids(say("por la noche")), ["F4"]);
});

test("C14 · elegir por hora e indicar la cantidad en el mismo mensaje", () => {
	const say = chat();
	say("mañana por la noche");
	assert.deepEqual(say("la de las 20:30 para dos").selection, {
		showId: "F5",
		quantity: 2,
	});
});

test("C20 · reconocer el ejemplo de intervalo que se ofrece al aclarar", () => {
	const say = chat();
	assert.equal(say("mañana entre las 21:00 y las 18:00").kind, "clarify");
	assert.deepEqual(ids(say("18:00 a 20:00")), ["F4"]);
});

test("C14 · cada número de la lista vigente es un ordinal, sin cambiar la cantidad", () => {
	for (let n = 1; n <= 5; n++) {
		const say = chat();
		say("dos entradas");
		assert.deepEqual(say(String(n)).selection, {
			showId: `F${n}`,
			quantity: 2,
		});
	}
});

test("C17 · una negativa explícita mantiene los filtros y consume la pregunta", () => {
	const say = chat();
	const original = say("mañana por la tarde quiero ver La última ola");
	const next = say("no quiero otros horarios");
	assert.deepEqual(next.filters, original.filters);
	assert.deepEqual(ids(next), []);
	assert.deepEqual(say("sí").filters, original.filters);
});

test("C18 · conservar un título elegido al corregir el día", () => {
	const say = chat();
	say("dos entradas para mañana");
	assert.equal(say("La última ola").selection?.showId, "F5");
	assert.deepEqual(ids(say("mejor hoy")), ["F1"]);
});

test("C21 · reintentar validación con la opción elegida y el cupo vigente", () => {
	for (const available of [true, false]) {
		const say = chat();
		say("mañana por la noche");
		say("la de las 20:30");
		assert.equal(say("2", null).kind, "retry");
		const result = say(
			"reintentar",
			available ? all : all.filter((s) => s.id !== "F5"),
		);
		if (available)
			assert.deepEqual(result.selection, { showId: "F5", quantity: 2 });
		else assert.equal(result.kind, "empty");
	}
});

test("C21 · retomar la búsqueda autorizada cuando ya no hay apartado", () => {
	const c = new CinemaChat(all);
	const held = { kind: "held", reference: "A" } as const;
	c.turn(user, "dos para La última señal hoy por la noche", all, now);
	c.turn(user, "sí", all, now);
	c.turn(user, "mejor mañana", all, now, held);
	assert.equal(c.turn(user, "sí", all, now, held).kind, "change");
	assert.deepEqual(ids(c.turn(user, "actualizar", all, now)), ["F4"]);
});

test("C19 · una aclaración equivale al mensaje completo sin importar el orden de la cantidad", () => {
	const expected = chat()("Mañana a las 8 de la noche para dos");
	for (const text of [
		"para dos por la noche",
		"por la noche para dos",
		"dos entradas de noche",
	]) {
		const say = chat();
		say("mañana a las 8");
		const result = say(text);
		assert.deepEqual(result.filters, expected.filters, text);
		assert.equal(result.kind, "empty");
	}
});

test("C19 · diferenciar la fecha de la franja al aclarar la hora", () => {
	for (const text of [
		"mañana por la noche",
		"por la noche mañana",
		"mañana por la mañana",
	]) {
		const say = chat();
		say("a las 6");
		const result = say(text);
		const expected = chat()(`a las 6 ${text}`);
		assert.equal(result.filters.day, "2026-12-19");
		assert.deepEqual(result.filters, expected.filters, text);
		assert.deepEqual(ids(result), text.includes("noche") ? ["F4"] : []);
	}
});

test("C17 · ignorar una franja o función negada, incluso si tiene cupo", () => {
	for (const text of [
		"no quiero ir por la noche",
		"no quiero la función de las 20:30",
		"otros horarios no",
		"no, gracias",
	]) {
		const say = chat();
		const prev = say("mañana por la tarde quiero ver La última ola");
		const next = say(text);
		assert.deepEqual(next.filters, prev.filters, text);
		assert.deepEqual(ids(next), []);
		assert.equal(next.selection, undefined);
	}
});

test("C17 · cambiar otro filtro después de rechazar un horario", () => {
	const say = chat();
	say("mañana por la tarde quiero ver La última ola");
	const result = say("no quiero otros horarios, mejor otras películas");
	assert.deepEqual(ids(result), ["F3"]);
	assert.equal(result.filters.title, undefined);
	assert.equal(result.filters.to?.time, "18:00");
});

test("C18 · declinar la propuesta y corregir solo la película", () => {
	for (const text of [
		"no, mejor La última señal",
		"no, mejor cualquier película",
		"no quiero otros horarios, prefiero La última señal",
	]) {
		const say = chat();
		const prev = say("mañana por la tarde quiero ver La última ola");
		const next = say(text);
		assert.deepEqual(ids(next), ["F3"], text);
		assert.equal(next.filters.day, prev.filters.day);
		assert.deepEqual(next.filters.from, prev.filters.from);
		assert.deepEqual(next.filters.to, prev.filters.to);
	}
});
