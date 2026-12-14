import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { Pool } from "pg";
import { ChannelAuth } from "../src/auth.ts";
import { transaction } from "../src/inventory.ts";
import { reservationService } from "../src/reservations.ts";
import { migrateDemo } from "./support/migrations.ts";
import { withDatabase } from "./support/postgres.ts";

test("T008-F3 · una sesión reutilizada solo recibe permisos dentro de cada transacción", async () =>
	withDatabase(async (admin) => {
		await admin.query(
			"CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role",
		);
		await migrateDemo(admin);
		const password = randomBytes(32).toString("hex");
		await admin.query(`CREATE ROLE cine_app LOGIN NOINHERIT PASSWORD '${password}';
			GRANT cine_runtime TO cine_app WITH INHERIT FALSE, SET TRUE`);
		const { host, port, database } = admin.options;
		const pool = new Pool({
			host,
			port,
			database,
			user: "cine_app",
			password,
			ssl: false,
			max: 1,
			connectionTimeoutMillis: 1500,
		});
		const outside = async () => {
			const state = await pool.query(
				"SELECT current_user, current_setting('search_path') AS path",
			);
			assert.deepEqual(state.rows, [
				{ current_user: "cine_app", path: '"$user", public' },
			]);
			await assert.rejects(pool.query("SELECT * FROM cine_demo.shows"), {
				code: "42501",
			});
		};
		try {
			await outside();
			await transaction(
				pool,
				async (db) => {
					const state =
						await db.query(`SELECT current_user,current_setting('search_path') AS path,
					current_setting('lock_timeout') AS lock,current_setting('statement_timeout') AS statement`);
					assert.deepEqual(state.rows, [
						{
							current_user: "cine_runtime",
							path: "pg_catalog, cine_demo, pg_temp",
							lock: "1s",
							statement: "2s",
						},
					]);
				},
				"supabase",
			);
			await outside();
			const auth = new ChannelAuth(randomBytes(32));
			const start = Date.now();
			const clock = () => new Date(start);
			const reserve = reservationService(pool, auth, clock, "supabase");
			const request = auth.sign(
				{ channel: "local", contact: "1" },
				{ kind: "hold", showId: "F3", seats: ["B2"], key: "recuperar" },
				clock(),
			);
			await transaction(admin, async (lock) => {
				await lock.query(
					"SELECT code FROM cine_demo.seats WHERE show_id='F3' AND code='B2' FOR UPDATE",
				);
				assert.deepEqual(await reserve(request), { kind: "unavailable" });
			});
			await outside();
			// PostgreSQL responde ROLLBACK a COMMIT si se absorbió un error SQL.
			await assert.rejects(
				transaction(
					pool,
					(db) => assert.rejects(db.query("SELECT 1/0")),
					"supabase",
				),
				/confirmar/,
			);
			// Cada sentencia tarda menos de dos segundos. La espera del pool también cuenta.
			const occupied = await pool.connect();
			let completed = 0;
			const slow = transaction(
				pool,
				async (db) => {
					await db.query(
						"INSERT INTO hold_requests(owner,request_key,selection,outcome) VALUES (repeat('a',64),'lenta','[]','invalid')",
					);
					for (; completed < 4; completed++)
						await db.query("SELECT pg_sleep(1.35)");
				},
				"supabase",
			);
			await delay(1000);
			occupied.release();
			await assert.rejects(slow, /Plazo de transacción agotado/);
			assert.equal(completed, 3);
			assert.equal(pool.totalCount, 0);
			await outside();
			assert.equal(
				(await admin.query("SELECT * FROM cine_demo.hold_requests")).rowCount,
				0,
			);
			const held = await reserve(request);
			assert.equal(held.kind, "reservation");
			assert.deepEqual(await reserve(request), held);
			await outside();
			const { reference } = held.reservation;
			const payment = (kind: "demo_pay" | "demo_approve", contact = "1") =>
				reserve(
					auth.sign(
						{ channel: "local", contact },
						{ kind, reference },
						clock(),
					),
				);
			assert.deepEqual(await payment("demo_pay"), {
				kind: "reservation",
				reservation: { ...held.reservation, state: "pending" },
			});
			await outside();
			// El reloj que comprueba la firma puede adelantarse al de PostgreSQL.
			const fast = () => new Date(start + 700_000);
			const otherServer = reservationService(pool, auth, fast, "supabase");
			const view = await otherServer(
				auth.sign(
					{ channel: "local", contact: "2" },
					{ kind: "catalog" },
					fast(),
				),
			);
			assert.equal(view.kind, "catalog");
			const show = view.shows.find((entry) => entry.id === "F3");
			assert.ok(show && !show.freeSeats.includes("B2"));
			assert.deepEqual(
				await otherServer(
					auth.sign(
						{ channel: "local", contact: "1" },
						{ kind: "status" },
						fast(),
					),
				),
				{
					kind: "reservation",
					reservation: { ...held.reservation, state: "pending" },
				},
			);
			assert.deepEqual(await payment("demo_approve", "2"), {
				kind: "not_found",
			});
			const confirmed = {
				kind: "reservation",
				reservation: {
					...held.reservation,
					state: "confirmed",
					receipt: `DEMO-${reference}`,
				},
			};
			assert.deepEqual(await payment("demo_approve"), confirmed);
			assert.deepEqual(await payment("demo_approve"), confirmed);
			assert.deepEqual(await reserve(request), confirmed);
			const another = { channel: "local", contact: "3" };
			const second = await reserve(
				auth.sign(
					another,
					{
						kind: "hold",
						showId: "F1",
						seats: ["A1"],
						key: "otra",
					},
					clock(),
				),
			);
			assert.equal(second.kind, "reservation");
			const ref = second.reservation.reference;
			const pay = (kind: "demo_pay" | "demo_approve") =>
				reserve(auth.sign(another, { kind, reference: ref }, clock()));
			const pending = await pay("demo_pay");
			assert.ok(
				pending.kind === "reservation" &&
					pending.reservation.state === "pending",
			);
			await admin.query(
				"UPDATE cine_demo.reservations SET expires_at=clock_timestamp()-interval '1 second' WHERE reference=$1",
				[ref],
			);
			await transaction(admin, async (lock) => {
				await lock.query(
					"SELECT id FROM cine_demo.reservations WHERE reference=$1 FOR UPDATE",
					[ref],
				);
				assert.deepEqual(
					await reserve(
						auth.sign(
							{ channel: "local", contact: "1" },
							{ kind: "status" },
							clock(),
						),
					),
					confirmed,
				);
			});
			const late = await pay("demo_approve");
			assert.ok(
				late.kind === "reservation" && late.reservation.state === "expired",
			);
			await outside();
		} finally {
			await pool.end();
		}
	}));
