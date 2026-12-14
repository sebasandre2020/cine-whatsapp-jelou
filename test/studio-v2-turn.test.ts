import assert from "node:assert/strict";
import { test } from "node:test";
import type { Command } from "../src/auth.ts";
import type { Reservation } from "../src/contracts.ts";
import { demoCatalog } from "../src/fixture.ts";
import { prepare, respond } from "../src/studio-v2-turn.ts";

const reference = "aa2122f1-7e01-402b-b22d-7a77687daccb";
const catalog = { kind: "catalog", shows: demoCatalog() };
const held = {
	reference,
	showId: "F2",
	seats: ["B2", "B3"],
	amountMinor: 4000,
	currency: "PEN",
	expiresAt: "2026-12-13T23:54:00.000Z",
	state: "held",
} satisfies Omit<Reservation, "requestKey">;
const reservation = (booking: Omit<Reservation, "requestKey">) => ({
	kind: "reservation",
	reservation: booking,
});

function simulator() {
	let memory: unknown;
	let turnNumber = 0;
	function begin(text: string) {
		const { command, state } = prepare(text, memory, `turn-${++turnNumber}`);
		memory = JSON.parse(JSON.stringify(state));
		return command;
	}
	return {
		begin,
		reset() {
			memory = undefined;
		},
		turn(text: string, expected: Command, result: unknown) {
			const command = begin(text);
			assert.deepEqual(command, expected);
			const reply = respond(text, memory, command, result);
			memory = JSON.parse(JSON.stringify(reply.state));
			return reply.text;
		},
		toSelection() {
			assert.match(
				this.turn(
					"Dos para La última señal hoy por la noche",
					{ kind: "catalog" },
					catalog,
				),
				/20:30.*40,00/s,
			);
			assert.match(
				this.turn("sí", { kind: "catalog" }, catalog),
				/primera butaca.*B2/s,
			);
			assert.match(
				this.turn("B2", { kind: "catalog" }, catalog),
				/B2.*segunda butaca/s,
			);
		},
	};
}

test("T008-F5 · Studio muestra un comprobante confirmado por el servicio y lo recupera sin memoria", () => {
	const chat = simulator();
	chat.toSelection();
	const review = chat.turn(
		"B3",
		{ kind: "hold", showId: "F2", seats: ["B2", "B3"], key: "turn-4" },
		reservation(held),
	);
	assert.match(review, /B2 y B3.*40,00.*18:54.*Lima/s);
	const pending = { ...held, state: "pending" as const };
	assert.match(
		chat.turn("pagar", { kind: "demo_pay", reference }, reservation(pending)),
		/Pago simulado pendiente.*aprobar.*rechazar.*vencer/s,
	);
	const confirmed = {
		...held,
		state: "confirmed" as const,
		receipt: `DEMO-${reference}`,
	};
	assert.match(
		chat.turn(
			"aprobar",
			{ kind: "demo_approve", reference },
			reservation(confirmed),
		),
		/Comprobante ficticio DEMO-/,
	);
	chat.reset();
	assert.match(
		chat.turn("mi reserva", { kind: "status" }, reservation(confirmed)),
		/Comprobante ficticio DEMO-/,
	);
	chat.reset();
	assert.match(
		chat.turn(
			"¿Puedo ver mi reserva, por favor?",
			{ kind: "status" },
			reservation(confirmed),
		),
		/Comprobante ficticio DEMO-/,
	);
});

const retryHold: Command = {
	kind: "hold",
	showId: "F2",
	seats: ["B2", "B3"],
	key: "turn-4",
};

test("T008-F5 · una respuesta perdida conserva selección y clave hasta recuperar el apartado", () => {
	const chat = simulator();
	chat.toSelection();
	assert.deepEqual(chat.begin("B3"), retryHold);
	assert.match(
		chat.turn("mi reserva", { kind: "status" }, { kind: "not_found" }),
		/reintentar.*misma selección/,
	);
	assert.match(
		chat.turn("reintentar", retryHold, reservation(held)),
		/Apartado de prueba.*B2 y B3/s,
	);
	assert.match(
		chat.turn("mi reserva", { kind: "status", reference }, reservation(held)),
		/18:54.*Lima/,
	);
});

test("T008-F5 · la consulta permite pagar si devuelve el apartado que perdió respuesta", () => {
	const chat = simulator();
	chat.toSelection();
	assert.deepEqual(chat.begin("B3"), retryHold);
	assert.doesNotMatch(
		chat.turn("mi reserva", { kind: "status" }, reservation(held)),
		/reintentar/,
	);
	assert.match(
		chat.turn(
			"pagar",
			{ kind: "demo_pay", reference },
			reservation({ ...held, state: "pending" }),
		),
		/Pago simulado pendiente/,
	);
});

test("T008-F5 · un resultado terminal anterior conserva la clave del intento incierto", () => {
	const chat = simulator();
	chat.toSelection();
	assert.deepEqual(chat.begin("B3"), retryHold);
	const previous = {
		...held,
		reference: "0a2122f1-7e01-402b-b22d-7a77687daccb",
		state: "cancelled" as const,
	};
	const reply = chat.turn(
		"mi reserva",
		{ kind: "status" },
		reservation(previous),
	);
	assert.match(reply, /reintentar.*misma selección/);
	assert.doesNotMatch(reply, /cancelado|cartelera/);
	assert.deepEqual(chat.begin("reintentar"), retryHold);
});

test("T008-F5 · el saludo sitúa la cartelera en el día ficticio", () => {
	assert.match(
		simulator().turn("Hola", { kind: "catalog" }, catalog),
		/Hoy es 18\/12\/2026/,
	);
});

test("T008-F5 · el triaje conserva una hora ambigua durante la aclaración", () => {
	const chat = simulator();
	const lookup = { kind: "catalog" } as const;
	assert.match(
		chat.turn("Dos para La última señal hoy a las 8", lookup, catalog),
		/mañana o por la noche/,
	);
	assert.match(
		chat.turn("de la noche", lookup, catalog),
		/No encontré funciones.*20:00/s,
	);
	const early = simulator();
	early.turn("Dos para La última ola hoy a las 6", lookup, catalog);
	assert.match(
		early.turn("de la noche", lookup, catalog),
		/La última ola.*18:00/s,
	);
});

test("T008-F5 · cuando se agota la función se ofrecen alternativas para la misma cantidad", () => {
	const chat = simulator();
	chat.toSelection();
	const reply = chat.turn("B3", retryHold, { kind: "conflict", freeSeats: [] });
	assert.match(reply, /«ver todo»/);
	const otherShows = demoCatalog().map((show) =>
		show.id === "F2" ? { ...show, freeSeats: [] } : show,
	);
	const alternatives = chat.turn(
		"ver todo",
		{ kind: "catalog" },
		{ kind: "catalog", shows: otherShows },
	);
	assert.match(alternatives, /Total por 2 entradas.*La última ola/s);
	assert.doesNotMatch(alternatives, /18 dic.*20:30.*Sala 1/);
});

test("T008-F5 · un conflicto de clave permite una selección nueva", () => {
	const chat = simulator();
	chat.toSelection();
	assert.match(chat.turn("B3", retryHold, { kind: "key_reused" }), /cartelera/);
	assert.match(
		chat.turn("ver todo", { kind: "catalog" }, catalog),
		/Funciones en Lima/,
	);
});

test("T008-F5 · el cambio y la cancelación requieren un sí vigente", () => {
	const chat = simulator();
	chat.toSelection();
	chat.turn("B3", retryHold, reservation(held));
	const status = { kind: "status", reference } as const;
	for (const refusal of [
		"No quiero cambiar de función",
		"Mi reserva. No quiero cambiar",
		"Quiero consultar mi reserva, todavía no quiero cambiar de función",
		"Mejor no, quiero mantener mi reserva",
	]) {
		chat.turn("otra función", status, reservation(held));
		assert.match(
			chat.turn(refusal, status, reservation(held)),
			/Apartado de prueba/,
		);
		assert.match(
			chat.turn("sí", status, reservation(held)),
			/Apartado de prueba/,
		);
	}
	for (const phrase of ["otra función", "quiero cambiar de función"]) {
		assert.match(
			chat.turn(phrase, status, reservation(held)),
			/¿Quieres liberar.*cambiar/,
		);
		assert.match(
			chat.turn("no", status, reservation(held)),
			/Apartado de prueba/,
		);
	}
	assert.match(
		chat.turn("cancelar", status, reservation(held)),
		/¿Quieres cancelar/,
	);
	chat.turn("mi reserva", status, reservation(held));
	assert.match(
		chat.turn("sí", status, reservation(held)),
		/Apartado de prueba/,
	);
	assert.match(
		chat.turn("mejor mañana", status, reservation(held)),
		/¿Quieres liberar.*cambiar/,
	);
	assert.match(
		chat.turn(
			"sí",
			{ kind: "change", reference },
			reservation({ ...held, state: "changed" }),
		),
		/Se liberaron las butacas/,
	);
	const options = chat.turn("cartelera", { kind: "catalog" }, catalog);
	assert.match(options, /La última señal.*19 dic.*18:00.*40,00/s);
	assert.doesNotMatch(options, /15:30|20:30/);
	chat.turn("mi reserva", { kind: "status" }, reservation(held));
	chat.turn("cancelar", status, reservation(held));
	assert.match(
		chat.turn(
			"sí",
			{ kind: "cancel", reference },
			reservation({ ...held, state: "cancelled" }),
		),
		/Apartado cancelado/,
	);
});

test("T008-F5 · un cambio explícito puede mencionar la reserva o pedir una búsqueda nueva", () => {
	for (const [phrase, expected, excluded] of [
		[
			"Quiero cambiar mi reserva para mañana",
			/La última señal.*19 dic.*18:00.*40,00/s,
			/18 dic|15:30|20:30/,
		],
		[
			"Quiero una nueva búsqueda",
			/Precio por entrada.*18 dic.*La última ola.*La última señal.*19 dic.*15:30/s,
			/Total por 2 entradas/,
		],
		[
			"Quiero una nueva búsqueda para mañana",
			/Precio por entrada.*19 dic.*15:30.*La última ola/s,
			/18 dic/,
		],
		[
			"Quiero una nueva búsqueda para dos mañana",
			/Total por 2 entradas.*19 dic.*15:30.*La última ola/s,
			/18 dic/,
		],
		[
			"No, mejor mañana",
			/La última señal.*19 dic.*18:00.*40,00/s,
			/18 dic|15:30|20:30/,
		],
		[
			"No sé, muéstrame todo",
			/Total por 2 entradas.*18 dic.*19 dic.*15:30/s,
			/Precio por entrada/,
		],
	] as const) {
		const chat = simulator();
		chat.toSelection();
		chat.turn("B3", retryHold, reservation(held));
		assert.match(
			chat.turn(phrase, { kind: "status", reference }, reservation(held)),
			/¿Quieres liberar/,
		);
		chat.turn(
			"sí",
			{ kind: "change", reference },
			reservation({ ...held, state: "changed" }),
		);
		const reply = chat.turn("cartelera", { kind: "catalog" }, catalog);
		assert.match(reply, expected, phrase);
		assert.doesNotMatch(reply, excluded, phrase);
	}
});

test("T008-F5 · el inventario decide el cupo y los resultados del pago", () => {
	for (const [action, kind, state, outcome] of [
		["rechazar", "demo_reject", "rejected", /Pago simulado rechazado/],
		["vencer", "demo_expire", "expired", /apartado venció/],
	] as const) {
		const chat = simulator();
		chat.toSelection();
		const reply = chat.turn("B3", retryHold, {
			kind: "conflict",
			freeSeats: ["A1", "A2"],
		});
		assert.match(reply, /Cambió el cupo.*A1, A2/s);
		assert.doesNotMatch(reply, /Apartado de prueba|B2|B3/);
		const newCatalog = {
			kind: "catalog",
			shows: demoCatalog().map((show) => ({
				...show,
				freeSeats: show.id === "F2" ? ["A1", "A2"] : show.freeSeats,
			})),
		};
		chat.turn("A1", { kind: "catalog" }, newCatalog);
		const replacement = { ...held, seats: ["A1", "A2"] };
		chat.turn(
			"A2",
			{ kind: "hold", showId: "F2", seats: ["A1", "A2"], key: "turn-6" },
			reservation(replacement),
		);
		chat.turn(
			"pagar",
			{ kind: "demo_pay", reference },
			reservation({ ...replacement, state: "pending" }),
		);
		assert.match(
			chat.turn(
				action,
				{ kind, reference },
				reservation({ ...replacement, state }),
			),
			outcome,
		);
	}
});

test("T008-F5 · una respuesta incoherente no se convierte en un comprobante", () => {
	const chat = simulator();
	chat.toSelection();
	chat.turn("B3", retryHold, reservation(held));
	chat.turn(
		"pagar",
		{ kind: "demo_pay", reference },
		reservation({ ...held, state: "pending" }),
	);
	for (const bad of [
		{ ...held, state: "confirmed", receipt: "DEMO-ajeno" },
		{
			...held,
			state: "confirmed",
			receipt: `DEMO-${reference}`,
			amountMinor: 1,
		},
		{
			...held,
			state: "confirmed",
			receipt: `DEMO-${reference}`,
			currency: "USD",
		},
		{
			...held,
			state: "confirmed",
			receipt: `DEMO-${reference}`,
			seats: ["B2", "Z1"],
		},
	]) {
		const reply = chat.turn(
			"aprobar",
			{ kind: "demo_approve", reference },
			{ kind: "reservation", reservation: bad },
		);
		assert.match(reply, /No pude comprobar el estado/);
		assert.doesNotMatch(reply, /confirmada|Comprobante/);
	}
});
