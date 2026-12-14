import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { ChannelAuth, type Command } from "../src/auth.ts";
import { BookingChat } from "../src/booking-chat.ts";
import type { Result } from "../src/contracts.ts";
import { DEMO_INSTANT, demoCatalog } from "../src/fixture.ts";
import { createInventory, reservationService } from "../src/reservations.ts";
import { withDatabase } from "./support/postgres.ts";

function item(result: Result) {
	assert.equal(result.kind, "reservation");
	return result.reservation;
}

test("Inventario transaccional de prueba", async (t) =>
	withDatabase(async (pool) => {
		const auth = new ChannelAuth(randomBytes(32));
		let now = new Date(DEMO_INSTANT);
		const service = reservationService(pool, auth, () => now);
		const as =
			(contact: string, channel = "demo") =>
			(command: Command) =>
				service(auth.sign({ channel, contact }, command, now));
		const hold = (seats: string[], key = "k", showId = "F2"): Command => ({
			kind: "hold",
			seats,
			key,
			showId,
		});
		const free = async (id = "F2") => {
			const result = await as("visor")({ kind: "catalog" });
			assert.equal(result.kind, "catalog");
			const show = result.shows.find((s) => s.id === id);
			assert.ok(show);
			return show.freeSeats;
		};
		await createInventory(pool, demoCatalog());

		await t.test(
			"C02 · una butaca cuesta 2000 céntimos y se separa por función",
			async () => {
				const r = item(await as("uno")(hold(["A1"], "a", "F1")));
				assert.equal(r.requestKey, "a");
				assert.equal(item(await as("uno")({ kind: "status" })).requestKey, "a");
				assert.equal(r.amountMinor, 2000);
				assert.equal(r.currency, "PEN");
				assert.equal(r.expiresAt, "2026-12-18T22:10:00.000Z");
				assert.equal((await free("F1")).includes("A1"), false);
				assert.ok((await free()).includes("A1"));
			},
		);
		await t.test(
			"C04 · selecciones inválidas no dejan butacas ocupadas",
			async () => {
				for (const [i, seats] of [
					[],
					["A1", "A1"],
					["B2", "B3", "B4"],
					["A1", "X9"],
				].entries()) {
					assert.equal(
						(await as("inv")(hold(seats, String(i)))).kind,
						"invalid",
					);
				}
				assert.equal(
					(await as("inv")(hold(["A1"], "no", "F0"))).kind,
					"invalid",
				);
				assert.equal((await free()).length, 8);
			},
		);
		await t.test(
			"C11 · rechazar peticiones alteradas y aislar consultas y cambios",
			async () => {
				const owner = as("titular");
				const r = item(await owner(hold(["B2", "B3"])));
				assert.equal(r.amountMinor, 4000);
				const { reference } = r;
				const signed = auth.sign(
					{ channel: "demo", contact: "titular" },
					{ kind: "cancel", reference },
					now,
				);
				const attack = await service({
					...signed,
					body: signed.body.replace("titular", "otro"),
				});
				assert.deepEqual(attack, { kind: "unauthorized" });
				for (const other of [as("intruso"), as("titular", "otro")]) {
					for (const kind of ["cancel", "change", "status"] as const) {
						const response = await other({ kind, reference });
						assert.deepEqual(response, { kind: "not_found" });
						assert.deepEqual(
							response,
							await other({ kind, reference: "desconocida" }),
						);
					}
					assert.deepEqual(await other({ kind: "status" }), {
						kind: "not_found",
					});
				}
				assert.deepEqual(item(await owner({ kind: "status", reference })), r);
				assert.equal((await free()).length, 6);
				await owner({ kind: "cancel", reference });
			},
		);
		await t.test(
			"C05 · cambio confirmado libera el conjunto e invalida la referencia anterior",
			async () => {
				const send = as("cambio");
				const { reference } = item(await send(hold(["B2", "B3"])));
				assert.equal(
					item(await send({ kind: "change", reference })).state,
					"changed",
				);
				assert.equal((await free()).length, 8);
				const next = item(await send(hold(["B2"], "nueva")));
				assert.notEqual(next.reference, reference);
				assert.equal(
					item(await send({ kind: "cancel", reference })).state,
					"changed",
				);
				assert.equal(
					item(await send({ kind: "status" })).reference,
					next.reference,
				);
				assert.equal((await free()).length, 7);
				assert.equal(
					item(await send({ kind: "cancel", reference: next.reference })).state,
					"cancelled",
				);
				assert.equal((await free()).length, 8);
			},
		);
		await t.test(
			"C12 · repetir una clave conserva referencia, estado y plazo",
			async () => {
				const send = as("repetir");
				const request = hold(["B3", "A1"]);
				const [a, b] = await Promise.all([send(request), send(request)]);
				const r = item(a);
				assert.deepEqual(b, a);
				now = new Date(now.getTime() + 599999);
				assert.deepEqual(item(await send({ kind: "status" })), r);
				assert.deepEqual(await send(hold(["A1", "B3"])), a);
				assert.equal((await send(hold(["B2"]))).kind, "key_reused");
				now = new Date(now.getTime() + 1);
				assert.equal(item(await send(request)).state, "expired");
				assert.equal((await free()).length, 8);
				const takeover = item(await as("otro")(hold(["B3"])));
				assert.equal(
					item(await send({ kind: "cancel", reference: r.reference })).state,
					"expired",
				);
				assert.equal((await free()).includes("B3"), false);
				await as("otro")({ kind: "cancel", reference: takeover.reference });
			},
		);

		// Forzar dos conexiones a esperar por la misma fila y observar la cola antes de soltarla.
		async function waiters(count: number) {
			for (let i = 0; i < 100; i++) {
				const result = await pool.query(
					"SELECT pid FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock' AND cardinality(pg_blocking_pids(pid))>0",
				);
				if (result.rows.length >= count) return;
				await delay(20);
			}
			assert.fail("No se observaron las conexiones en espera");
		}
		await t.test(
			"C03 · dos conexiones distintas compiten por B2 sin retener B3 parcialmente",
			async () => {
				const blocker = await pool.connect();
				let one: Promise<Result>, pair: Promise<Result>;
				try {
					await blocker.query("BEGIN");
					await blocker.query(
						"SELECT code FROM seats WHERE show_id='F2' AND code='B2' FOR UPDATE",
					);
					one = as("simple")(hold(["B2"]));
					await waiters(1);
					pair = as("pareja")(hold(["B3", "B2"]));
					await waiters(2);
				} finally {
					await blocker.query("ROLLBACK");
					blocker.release();
				}
				const winner = item(await one);
				const other = await pair;
				assert.equal(other.kind, "conflict");
				assert.ok(other.freeSeats.includes("B3"));
				assert.ok(!other.freeSeats.includes("B2"));
				assert.deepEqual(await free(), other.freeSeats);
				assert.equal(
					(await as("pareja")({ kind: "status" })).kind,
					"not_found",
				);
				await as("simple")({ kind: "cancel", reference: winner.reference });
				assert.equal((await as("pareja")(hold(["B3", "B2"]))).kind, "conflict");
				assert.equal((await as("pareja")(hold(["B4"]))).kind, "key_reused");
			},
		);

		await t.test(
			"C05 · dos selecciones paralelas del mismo contacto no desplazan un apartado",
			async () => {
				const send = as("simultaneo");
				const both = await Promise.all([
					send(hold(["B1"], "a")),
					send(hold(["A2"], "b", "F3")),
				]);
				assert.deepEqual(both.map((r) => r.kind).sort(), [
					"already_held",
					"reservation",
				]);
				const { reference } = item(await send({ kind: "status" }));
				await send({ kind: "cancel", reference });
			},
		);
		await t.test("C04 · función llena devuelve cero alternativas", async () => {
			for (let i = 1; i <= 4; i++) {
				item(await as(`fila${i}`)(hold([`A${i}`, `B${i}`], "full", "F4")));
			}
			assert.deepEqual(await free("F4"), []);
			assert.deepEqual(await as("extra")(hold(["B2"], "extra", "F4")), {
				kind: "conflict",
				freeSeats: [],
			});
		});
		await t.test(
			"C02 y C12 · diálogo real, recuperación tras reabrir y cancelación",
			async () => {
				const send = as("chat");
				const chat = new BookingChat(send);
				const say = (text: string) => chat.turn(text, now);
				await say("Dos para La última señal hoy por la noche");
				await say("sí");
				await say("B2");
				assert.equal((await free()).length, 8);
				const summary = await say("B3");
				assert.match(summary, /40,00/);
				assert.match(summary, /17:20/);
				const reopened = new BookingChat(send);
				assert.equal(await reopened.turn("mi reserva", now), summary);
				await reopened.turn("cancelar", now);
				assert.equal((await free()).length, 6);
				await reopened.turn("sí", now);
				assert.equal((await free()).length, 8);
			},
		);
		await t.test(
			"C03 · si falla el último paso tampoco persiste la asignación de plazas",
			async () => {
				const send = as("rollback");
				const command = hold(["A2", "B2"], "rollback");
				// Fallo reproducible al guardar la clave, después de actualizar las butacas.
				await pool.query(
					"ALTER TABLE hold_requests ADD CONSTRAINT corte CHECK (request_key <> 'rollback')",
				);
				try {
					assert.deepEqual(await send(command), { kind: "unavailable" });
					assert.equal((await free()).length, 8);
					assert.equal((await send({ kind: "status" })).kind, "not_found");
				} finally {
					await pool.query("ALTER TABLE hold_requests DROP CONSTRAINT corte");
				}
				const r = item(await send(command));
				assert.deepEqual(r.seats, ["A2", "B2"]);
				await send({ kind: "cancel", reference: r.reference });
			},
		);
		await t.test(
			"C02 · el precio de la base determina el total exacto de la reserva",
			async () => {
				await pool.query("UPDATE shows SET unit_price=2515 WHERE id='F5'");
				const command = hold(["A1", "A2"], "precio", "F5");
				const send = as("precio");
				const r = item(await send(command));
				assert.equal(r.amountMinor, 5030);
				await pool.query("UPDATE shows SET unit_price=2000 WHERE id='F5'");
				assert.deepEqual(item(await send(command)), r);
				await send({ kind: "cancel", reference: r.reference });
			},
		);
		await t.test("C05 · el inicio de la función limita el plazo", async () => {
			now = new Date("2026-12-18T17:58:00-05:00");
			const send = as("limite");
			const r = item(await send(hold(["A1"], "limit", "F1")));
			assert.equal(r.expiresAt, "2026-12-18T23:00:00.000Z");
			now = new Date(r.expiresAt);
			assert.equal(item(await send({ kind: "status" })).state, "expired");
			assert.deepEqual(await free("F1"), []);
			assert.deepEqual(await send(hold(["A1"], "late", "F1")), {
				kind: "conflict",
				freeSeats: [],
			});
		});
		await t.test(
			"C12 · volver a comprobar el reloj después de esperar una butaca",
			async () => {
				now = new Date("2026-12-18T20:29:59.999-05:00");
				const blocker = await pool.connect();
				let waiting: Promise<Result>;
				try {
					await blocker.query("BEGIN");
					await blocker.query(
						"SELECT code FROM seats WHERE show_id='F2' AND code='A2' FOR UPDATE",
					);
					waiting = as("espera")(hold(["A2"]));
					await waiters(1);
					now = new Date(now.getTime() + 1);
				} finally {
					await blocker.query("ROLLBACK");
					blocker.release();
				}
				assert.deepEqual(await waiting, { kind: "conflict", freeSeats: [] });
				assert.equal(
					(await as("espera")({ kind: "status" })).kind,
					"not_found",
				);
			},
		);
	}));
