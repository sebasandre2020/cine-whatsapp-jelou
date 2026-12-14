import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { ChannelAuth, type Command, commandValid } from "../src/auth.ts";
import { BookingChat } from "../src/booking-chat.ts";
import type { Result } from "../src/contracts.ts";
import { DEMO_INSTANT, demoCatalog } from "../src/fixture.ts";
import { createInventory, reservationService } from "../src/reservations.ts";
import { withDatabase } from "./support/postgres.ts";

const actions = [
	"demo_pay",
	"demo_approve",
	"demo_reject",
	"demo_expire",
] as const;

function item(result: Result) {
	assert.equal(result.kind, "reservation");
	return result.reservation;
}

test("C28 · un pago nativo sin resolver bloquea solo otra compra de ese titular y función", async () =>
	withDatabase(async (pool) => {
		await createInventory(pool, demoCatalog());
		const auth = new ChannelAuth(randomBytes(32));
		let now = new Date(DEMO_INSTANT);
		const run = reservationService(pool, auth, () => now);
		const send = (command: Command, contact = "A") =>
			run(auth.sign({ contact, channel: "demo" }, command, now));
		const hold = (showId: string): Command => ({
			kind: "hold",
			showId,
			seats: ["B3"],
			key: `mp_${randomBytes(32).toString("hex")}`,
		});
		const { reference } = item(await send(hold("F2")));
		await send({ kind: "demo_pay", reference });
		now = new Date(now.getTime() + 600001);
		const status = item(await send({ kind: "status", reference }));
		assert.equal(status.state, "expired");
		assert.ok("paymentReview" in status && status.paymentReview);
		assert.deepEqual(await send(hold("F2")), { kind: "payment_review" });
		assert.equal(item(await send(hold("F2"), "B")).state, "held");
		assert.equal(item(await send(hold("F4"))).state, "held");
		now = new Date(now.getTime() + 600001);
		assert.equal(item(await send(hold("F4"))).state, "held");
		now = new Date(now.getTime() + 600001);
		assert.deepEqual(await send(hold("F2")), { kind: "payment_review" });
	}));

test("C27 · un apartado anterior a la integración se puede cancelar y no crea una orden sin enlace", async () =>
	withDatabase(async (pool) => {
		await createInventory(pool, demoCatalog());
		const auth = new ChannelAuth(randomBytes(32));
		const now = new Date(DEMO_INSTANT);
		const service = reservationService(pool, auth, () => now, "local", true);
		const send = (command: Command) =>
			service(auth.sign({ channel: "demo", contact: "legacy" }, command, now));
		const held = item(
			await send({
				kind: "hold",
				key: randomBytes(32).toString("hex"),
				showId: "F2",
				seats: ["A1"],
			}),
		);
		assert.equal(
			item(await send({ kind: "demo_pay", reference: held.reference })).state,
			"held",
		);
		assert.equal(
			item(await send({ kind: "cancel", reference: held.reference })).state,
			"cancelled",
		);
	}));

test("T008-F4 · el comando simulado acepta únicamente acción y referencia", () => {
	for (const kind of actions) {
		const command = { kind, reference: "demo" };
		assert.ok(commandValid(command));
		assert.ok(!commandValid({ kind }));
		assert.ok(!commandValid({ kind, reference: "" }));
		for (const extra of ["owner", "amountMinor", "receipt", "state"])
			assert.ok(!commandValid({ ...command, [extra]: "inyectado" }));
	}
});

test("T008-F4 · pago ficticio sobre inventario compartido", async (t) =>
	withDatabase(async (pool) => {
		await createInventory(pool, demoCatalog());
		const auth = new ChannelAuth(randomBytes(32));
		let now = new Date(DEMO_INSTANT);
		const service = reservationService(pool, auth, () => now);
		const as =
			(contact: string, channel = "demo") =>
			(command: Command) =>
				service(auth.sign({ channel, contact }, command, now));
		const hold = (
			showId: string,
			seats = ["B3", "B2"],
			key = "k",
		): Command => ({ kind: "hold", showId, seats, key });
		const free = async (id: string) => {
			const result = await as("visor")({ kind: "catalog" });
			assert.equal(result.kind, "catalog");
			const show = result.shows.find((s) => s.id === id);
			assert.ok(show);
			return show.freeSeats;
		};

		await t.test(
			"T008-F9 · dos inicios simultáneos conceden un único permiso para crear la orden",
			async () => {
				const send = as("inicio");
				const request = hold(
					"F4",
					["A4"],
					`mp_${randomBytes(32).toString("hex")}`,
				);
				const held = item(await send(request));
				const { reference } = held;
				const pay = () => send({ kind: "demo_pay", reference });
				const blocker = await pool.connect();
				let inFlight: Promise<Result[]>;
				try {
					await blocker.query("BEGIN");
					await blocker.query(
						"SELECT id FROM reservations WHERE reference=$1 FOR UPDATE",
						[reference],
					);
					inFlight = Promise.all([pay(), pay()]);
					await waitForLocks(2);
				} finally {
					await blocker.query("ROLLBACK");
					blocker.release();
				}
				const results = await inFlight;
				const pending = {
					kind: "reservation",
					reservation: { ...held, state: "pending" },
				};
				const permits = results.filter((result) => "paymentStarted" in result);
				assert.deepEqual(permits, [{ ...pending, paymentStarted: true }]);
				assert.deepEqual(
					results.find((r) => !("paymentStarted" in r)),
					pending,
				);
				assert.deepEqual(await pay(), pending);
				assert.deepEqual(await send({ kind: "status" }), pending);
				assert.deepEqual(await send(request), pending);
				const rejected = await send({ kind: "demo_reject", reference });
				assert.ok(!("paymentStarted" in rejected));
				assert.deepEqual(await pay(), rejected);
			},
		);

		await t.test(
			"solo el titular inicia un pago y solo desde un apartado vigente",
			async () => {
				const send = as("uno");
				const original = item(await send(hold("F1")));
				const { reference } = original;
				for (const kind of actions) {
					for (const other of [as("otro"), as("uno", "otro")])
						assert.deepEqual(await other({ kind, reference }), {
							kind: "not_found",
						});
					if (kind !== "demo_pay")
						assert.deepEqual(item(await send({ kind, reference })), original);
				}
				const pending = { ...original, state: "pending" };
				for (const kind of [
					"demo_pay",
					"demo_pay",
					"cancel",
					"change",
					"status",
				] as const)
					assert.deepEqual(item(await send({ kind, reference })), pending);
				assert.deepEqual(await send(hold("F2", ["A1"], "otra")), {
					kind: "already_held",
				});
				assert.equal((await free("F1")).length, 6);
				assert.match(
					await new BookingChat(send).turn("cancelar", now),
					/pendiente/,
				);
				now = new Date(Date.parse(original.expiresAt) - 1);
				const confirmed = {
					...original,
					state: "confirmed",
					receipt: `DEMO-${reference}`,
				};
				const approve = () => send({ kind: "demo_approve", reference });
				for (const result of await Promise.all([approve(), approve()]))
					assert.deepEqual(item(result), confirmed);
				now = new Date(original.expiresAt);
				for (const kind of [...actions, "cancel", "change", "status"] as const)
					assert.deepEqual(item(await send({ kind, reference })), confirmed);
				assert.deepEqual(item(await send(hold("F1"))), confirmed);
				assert.ok(
					(await new BookingChat(send).turn("mi reserva", now)).includes(
						confirmed.receipt,
					),
				);
				assert.equal((await as("competidor")(hold("F1"))).kind, "conflict");
				assert.equal((await free("F1")).length, 6);
			},
		);

		for (const [action, state] of [
			["demo_reject", "rejected"],
			["demo_expire", "expired"],
		] as const) {
			await t.test(
				`${state} libera ambas butacas y un reintento nunca las recupera`,
				async () => {
					const send = as(action);
					const original = item(await send(hold("F2")));
					const { reference } = original;
					assert.equal(
						item(await send({ kind: "demo_pay", reference })).state,
						"pending",
					);
					const closed = { ...original, state };
					assert.deepEqual(
						item(await send({ kind: action, reference })),
						closed,
					);
					assert.equal((await free("F2")).length, 8);
					const next = item(await send(hold("F2", ["B2", "B3"], "otra")));
					assert.notEqual(next.reference, reference);
					for (const kind of actions)
						assert.deepEqual(item(await send({ kind, reference })), closed);
					assert.deepEqual(item(await send({ kind: "status" })), next);
					assert.equal((await free("F2")).length, 6);
					await send({ kind: "cancel", reference: next.reference });
					for (const kind of actions)
						assert.equal(
							item(await send({ kind, reference: next.reference })).state,
							"cancelled",
						);
				},
			);
		}

		await t.test(
			"aprobación, rechazo y vencimiento simultáneos devuelven el mismo estado terminal",
			async () => {
				const send = as("carrera");
				const { reference } = item(await send(hold("F3")));
				await send({ kind: "demo_pay", reference });
				const results = await Promise.all(
					actions.slice(1).map((kind) => send({ kind, reference })),
				);
				const settled = item(await send({ kind: "status", reference }));
				assert.ok(["confirmed", "rejected", "expired"].includes(settled.state));
				for (const result of results) assert.deepEqual(item(result), settled);
				assert.equal("receipt" in settled, settled.state === "confirmed");
				assert.equal(
					(await free("F3")).length,
					settled.state === "confirmed" ? 6 : 8,
				);
			},
		);

		await t.test(
			"no confirma si una butaca vigente perdió su asignación",
			async () => {
				const send = as("inconsistente");
				const { reference } = item(await send(hold("F4")));
				await send({ kind: "demo_pay", reference });
				await pool.query(
					"UPDATE seats SET reservation_id=NULL WHERE show_id='F4' AND code='B3'",
				);
				assert.deepEqual(await send({ kind: "demo_approve", reference }), {
					kind: "unavailable",
				});
				assert.equal(item(await send({ kind: "status" })).state, "pending");
			},
		);

		await t.test(
			"al alcanzar el plazo exacto no se inicia ni se renueva un pago",
			async () => {
				const send = as("limite");
				const original = item(await send(hold("F4", ["A1"])));
				now = new Date(original.expiresAt);
				assert.deepEqual(
					await send({ kind: "demo_pay", reference: original.reference }),
					{
						kind: "reservation",
						reservation: { ...original, state: "expired" },
					},
				);
				for (const kind of actions)
					assert.deepEqual(
						item(await send({ kind, reference: original.reference })),
						{ ...original, state: "expired" },
					);
				const next = item(await send(hold("F4", ["A1"], "nueva")));
				assert.equal(next.state, "held");
				assert.notEqual(next.reference, original.reference);
			},
		);

		async function waitForLocks(count: number) {
			for (let i = 0; i < 100; i++) {
				const blocked = await pool.query(
					"SELECT pid FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock' AND cardinality(pg_blocking_pids(pid))>0",
				);
				if (blocked.rows.length >= count) return;
				await delay(20);
			}
			assert.fail("No se observaron los bloqueos esperados");
		}
		await t.test(
			"una sesión con el reloj retrasado no revive un pago ya vencido",
			async () => {
				const send = as("reloj");
				const held = item(await send(hold("F5", ["A3"])));
				const { reference } = held;
				await send({ kind: "demo_pay", reference });
				now = new Date(held.expiresAt);
				assert.equal(item(await send({ kind: "status" })).state, "expired");
				now = new Date(now.getTime() - 1);
				assert.equal(
					item(await send({ kind: "demo_approve", reference })).state,
					"expired",
				);
			},
		);
		await t.test(
			"al anunciar una butaca libre no se puede aprobar su pago con otro reloj",
			async () => {
				const send = as("cartelera");
				const { reference, expiresAt } = item(await send(hold("F5", ["A4"])));
				await send({ kind: "demo_pay", reference });
				now = new Date(expiresAt);
				assert.ok((await free("F5")).includes("A4"));
				now = new Date(now.getTime() - 1);
				assert.equal(
					item(await send({ kind: "demo_approve", reference })).state,
					"expired",
				);
			},
		);
		await t.test(
			"estado y catálogo esperan la aprobación en curso al vencer el plazo",
			async () => {
				const send = as("lectura");
				const pair = item(await send(hold("F5", ["A1", "A2"])));
				const { reference } = pair;
				await send({ kind: "demo_pay", reference });
				const writer = await pool.connect();
				let status: Promise<Result>, seats: Promise<readonly string[]>;
				try {
					await writer.query("BEGIN");
					await writer.query(
						"UPDATE reservations SET demo_payment='confirmed' WHERE reference=$1",
						[reference],
					);
					now = new Date(pair.expiresAt);
					status = send({ kind: "status", reference });
					seats = free("F5");
					await waitForLocks(2);
					await writer.query("COMMIT");
				} finally {
					writer.release(true);
				}
				assert.equal(item(await status).state, "confirmed");
				assert.ok(!(await seats).some((s) => s === "A1" || s === "A2"));
			},
		);
		await t.test(
			"la cartelera vuelve a comprobar el reloj tras esperar por otra función",
			async () => {
				const early = as("primera");
				const later = as("segunda");
				const a = item(await early(hold("F2", ["A1"])));
				await early({ kind: "demo_pay", reference: a.reference });
				now = new Date(now.getTime() + 1);
				const b = item(await later(hold("F3", ["A1"])));
				await later({ kind: "demo_pay", reference: b.reference });
				const lock = await pool.connect();
				let seats: Promise<readonly string[]>;
				try {
					await lock.query("BEGIN");
					await lock.query(
						"SELECT id FROM reservations WHERE reference=$1 FOR UPDATE",
						[a.reference],
					);
					now = new Date(a.expiresAt);
					seats = free("F3");
					await waitForLocks(1);
					now = new Date(b.expiresAt);
				} finally {
					await lock.query("ROLLBACK");
					lock.release();
				}
				assert.ok((await seats).includes("A1"));
				const stored = await pool.query(
					"SELECT demo_payment FROM reservations WHERE reference=$1",
					[b.reference],
				);
				assert.deepEqual(stored.rows, [{ demo_payment: "expired" }]);
			},
		);
		await t.test(
			"dos carteleras bloquean primero el pago que vence antes, aunque sea el segundo apartado",
			async () => {
				const older = as("id-menor");
				const newer = as("id-mayor");
				const late = item(await older(hold("F2", ["A2"])));
				const early = item(await newer(hold("F3", ["A2"])));
				await older({ kind: "demo_pay", reference: late.reference });
				await newer({ kind: "demo_pay", reference: early.reference });
				// Una función que empieza antes acorta el plazo del segundo apartado.
				await pool.query(
					"UPDATE reservations SET expires_at=expires_at-interval '1 second' WHERE reference=$1",
					[early.reference],
				);
				const lock = await pool.connect();
				let first: Promise<readonly string[]>,
					second: Promise<readonly string[]>;
				try {
					await lock.query("BEGIN");
					await lock.query(
						"SELECT id FROM reservations WHERE reference=$1 FOR UPDATE",
						[early.reference],
					);
					now = new Date(Date.parse(late.expiresAt) - 1);
					first = free("F2");
					await waitForLocks(1);
					now = new Date(late.expiresAt);
					second = free("F3");
					await waitForLocks(2);
					await pool.query(
						"SELECT id FROM reservations WHERE reference=$1 FOR UPDATE NOWAIT",
						[late.reference],
					);
				} finally {
					await lock.query("ROLLBACK");
					lock.release();
				}
				assert.ok((await first).includes("A2"));
				assert.ok((await second).includes("A2"));
			},
		);
		await t.test(
			"la propia aprobación persiste el vencimiento si espera sin competidor",
			async () => {
				const send = as("sin-competidor");
				const { reference, expiresAt } = item(await send(hold("F5", ["B1"])));
				await send({ kind: "demo_pay", reference });
				const lock = await pool.connect();
				let outcome: Promise<Result>;
				try {
					await lock.query("BEGIN");
					await lock.query(
						"SELECT code FROM seats WHERE show_id='F5' AND code='B1' FOR UPDATE",
					);
					outcome = send({ kind: "demo_approve", reference });
					await waitForLocks(1);
					now = new Date(expiresAt);
				} finally {
					await lock.query("ROLLBACK");
					lock.release();
				}
				assert.equal(item(await outcome).state, "expired");
				const stored = await pool.query(
					"SELECT demo_payment FROM reservations WHERE reference=$1",
					[reference],
				);
				assert.deepEqual(stored.rows, [{ demo_payment: "expired" }]);
			},
		);
		await t.test(
			"al esperar por B3 también bloquea B2 y vuelve a comprobar el vencimiento",
			async () => {
				const send = as("espera");
				const holdPair = item(await send(hold("F5")));
				const { reference } = holdPair;
				assert.equal(
					item(await send({ kind: "demo_pay", reference })).state,
					"pending",
				);
				const blocker = await pool.connect();
				let outcome: Promise<Result>, takeover: Promise<Result>;
				try {
					await blocker.query("BEGIN");
					await blocker.query(
						"SELECT code FROM seats WHERE show_id='F5' AND code='B3' FOR UPDATE",
					);
					now = new Date(Date.parse(holdPair.expiresAt) - 1);
					outcome = send({ kind: "demo_approve", reference });
					await waitForLocks(1);
					now = new Date(holdPair.expiresAt);
					takeover = as("nuevo")(hold("F5", ["B2"]));
					await waitForLocks(2);
				} finally {
					await blocker.query("ROLLBACK");
					blocker.release();
				}
				const expired = { ...holdPair, state: "expired" };
				assert.deepEqual(item(await outcome), expired);
				const next = item(await takeover);
				assert.equal(next.state, "held");
				now = new Date(now.getTime() - 1);
				for (const kind of actions)
					assert.deepEqual(item(await send({ kind, reference })), expired);
				const seats = await free("F5");
				assert.ok(seats.includes("B3") && !seats.includes("B2"));
				assert.deepEqual(item(await as("nuevo")({ kind: "status" })), next);
			},
		);
	}));
