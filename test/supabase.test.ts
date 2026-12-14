import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { Pool } from "pg";
import { ChannelAuth, type Command } from "../src/auth.ts";
import type { Result } from "../src/contracts.ts";
import { DEMO_INSTANT, demoCatalog } from "../src/fixture.ts";
import { reservationService } from "../src/reservations.ts";
import { migrationFiles } from "./support/migrations.ts";
import { withDatabase } from "./support/postgres.ts";

test("T008-F2 · inventario privado de Supabase", async (t) =>
	withDatabase(async (admin) => {
		const sql = await readFile(migrationFiles[0], "utf8");
		const paymentSql = await readFile(migrationFiles[1], "utf8");
		await admin.query(
			"CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS",
		);
		// Simular permisos heredados en objetos nuevos y un fallo al final de la migración.
		await admin.query(`ALTER DEFAULT PRIVILEGES GRANT ALL ON TABLES TO anon, authenticated, service_role;
			ALTER DEFAULT PRIVILEGES GRANT ALL ON SEQUENCES TO anon, authenticated, service_role;
			ALTER DEFAULT PRIVILEGES GRANT EXECUTE ON FUNCTIONS TO anon, authenticated, service_role`);
		await assert.rejects(admin.query(`${sql}\nSELECT 1/0;`), { code: "22012" });
		assert.deepEqual(
			(
				await admin.query(
					"SELECT to_regnamespace('cine_demo') AS schema, to_regrole('cine_runtime') AS role",
				)
			).rows,
			[{ schema: null, role: null }],
		);
		await admin.query(sql);
		await assert.rejects(admin.query(sql), { code: "42P06" });
		await admin.query(`INSERT INTO cine_demo.reservations
			(owner,show_id,seats,amount,currency,expires_at,closed) VALUES
			(repeat('a',64),'F1','{A1}',2000,'PEN',now(),'cancelled'),
			(repeat('a',64),'F1','{A2}',2000,'PEN',now(),NULL)`);
		await assert.rejects(admin.query(`${paymentSql}\nSELECT 1/0;`), {
			code: "22012",
		});
		await assert.rejects(
			admin.query("SELECT demo_payment FROM cine_demo.reservations"),
			{ code: "42703" },
		);
		await admin.query(paymentSql);
		await assert.rejects(admin.query(paymentSql), { code: "42701" });
		const previous = await admin.query(
			"SELECT closed,demo_payment FROM cine_demo.reservations ORDER BY id",
		);
		assert.deepEqual(previous.rows, [
			{ closed: "cancelled", demo_payment: null },
			{ closed: null, demo_payment: null },
		]);
		const tables = await admin.query(
			"SELECT relname, relrowsecurity FROM pg_class JOIN pg_namespace n ON n.oid=relnamespace WHERE nspname='cine_demo' AND relkind='r' ORDER BY relname",
		);
		assert.deepEqual(
			tables.rows.map((r) => r.relname),
			["hold_requests", "reservations", "seats", "shows"],
		);
		assert.ok(tables.rows.every((r) => r.relrowsecurity));
		const { host, port, user, database, password } = admin.options;
		const asRole = (role: string) =>
			new Pool({
				host,
				port,
				user,
				database,
				password,
				ssl: false,
				options: `-c role=${role} -c search_path=pg_catalog,cine_demo,pg_temp`,
			});
		const restricted = async (db: Pool, columns: string) => {
			const exposed = await db.query(
				`
				SELECT relname FROM pg_class WHERE relnamespace='cine_demo'::regnamespace AND
				CASE WHEN relkind='r' THEN has_table_privilege(oid,'DELETE,TRUNCATE,TRIGGER,MAINTAIN')
					OR has_any_column_privilege(oid,$1::text)
				WHEN relkind='S' THEN has_sequence_privilege(oid,'USAGE,SELECT,UPDATE') ELSE false END`,
				[columns],
			);
			assert.deepEqual(exposed.rows, []);
			const routines = await db.query(`SELECT proname FROM pg_proc
				WHERE pronamespace='cine_demo'::regnamespace AND has_function_privilege(oid,'EXECUTE')`);
			assert.deepEqual(routines.rows, []);
		};
		for (const role of ["anon", "authenticated", "service_role"]) {
			const api = asRole(role);
			try {
				assert.equal(
					(await api.query("SELECT current_user")).rows[0].current_user,
					role,
				);
				await assert.rejects(api.query("SELECT * FROM cine_demo.shows"), {
					code: "42501",
				});
				const grants = await api.query(`SELECT
					has_schema_privilege('cine_demo','USAGE,CREATE') AS schema_access,
					pg_has_role('cine_runtime','MEMBER') AS member`);
				assert.deepEqual(grants.rows, [
					{ schema_access: false, member: false },
				]);
				await restricted(api, "SELECT,INSERT,UPDATE,REFERENCES");
			} finally {
				await api.end();
			}
		}
		const pool = asRole("cine_runtime");
		try {
			assert.equal(
				(await pool.query("SELECT current_user")).rows[0].current_user,
				"cine_runtime",
			);
			const flags = await pool.query(
				"SELECT rolcanlogin, rolbypassrls, rolsuper FROM pg_roles WHERE rolname=current_user",
			);
			assert.deepEqual(flags.rows, [
				{ rolcanlogin: false, rolbypassrls: false, rolsuper: false },
			]);
			await restricted(pool, "REFERENCES");
			const grants = await pool.query(`
				SELECT op || ' ' || relname || '.' || attname AS permission
				FROM pg_class JOIN pg_attribute ON attrelid=pg_class.oid
				CROSS JOIN (VALUES ('INSERT'),('UPDATE')) AS writes(op)
				WHERE relnamespace='cine_demo'::regnamespace AND relkind='r' AND attnum>0
				AND has_column_privilege(attrelid,attnum,op)`);
			assert.deepEqual(grants.rows.map((r) => r.permission).sort(), [
				"INSERT hold_requests.outcome",
				"INSERT hold_requests.owner",
				"INSERT hold_requests.reference",
				"INSERT hold_requests.request_key",
				"INSERT hold_requests.selection",
				"INSERT reservations.amount",
				"INSERT reservations.currency",
				"INSERT reservations.expires_at",
				"INSERT reservations.owner",
				"INSERT reservations.seats",
				"INSERT reservations.show_id",
				"UPDATE reservations.closed",
				"UPDATE reservations.demo_payment",
				"UPDATE seats.reservation_id",
			]);
			for (const operation of [
				"UPDATE shows SET unit_price=1",
				"UPDATE seats SET code='X1'",
				"UPDATE reservations SET amount=1",
				"UPDATE reservations SET owner='otro'",
				"INSERT INTO reservations(demo_payment) VALUES ('confirmed')",
				"UPDATE hold_requests SET outcome='invalid'",
				"DELETE FROM seats",
				"TRUNCATE hold_requests",
				"CREATE TABLE cine_demo.extra(id integer)",
				"SELECT nextval('reservations_id_seq')",
			])
				await assert.rejects(pool.query(operation), { code: "42501" });
			// Tiene permiso de INSERT, pero la política debe impedir un titular sin seudonimizar.
			await assert.rejects(
				pool.query(`INSERT INTO hold_requests(owner,request_key,selection,outcome)
				VALUES ('sin-firma','intento','[]','invalid')`),
				{ code: "42501" },
			);
			await t.test(
				"La base impide saltarse el pago pendiente o reabrir un resultado",
				async () => {
					const insert = `INSERT INTO reservations(owner,show_id,seats,amount,currency,expires_at)
					VALUES (repeat('b',64),'F1','{A1,A2}',4000,'PEN',clock_timestamp()+$1::interval) RETURNING id`;
					const expired = (await pool.query(insert, ["-10 minutes"])).rows[0]
						.id;
					const assign = (id: string, codes = ["A1", "A2"]) =>
						pool.query(
							"UPDATE seats SET reservation_id=$1 WHERE show_id='F1' AND code=ANY($2::text[])",
							[id, codes],
						);
					await assign(expired);
					await assert.rejects(
						pool.query(
							"UPDATE reservations SET demo_payment='pending' WHERE id=$1",
							[expired],
						),
						{ code: "23514" },
					);
					for (const final of ["confirmed", "rejected", "expired"]) {
						const id = (await pool.query(insert, ["10 minutes"])).rows[0].id;
						const payment = (state: string | null) =>
							pool.query(
								"UPDATE reservations SET demo_payment=$1 WHERE id=$2",
								[state, id],
							);
						await assert.rejects(payment(final), { code: "23514" });
						await assert.rejects(
							pool.query(
								"UPDATE reservations SET demo_payment='pending',closed='cancelled' WHERE id=$1",
								[id],
							),
							{ code: "23514" },
						);
						await assign(id, ["A1"]);
						await assert.rejects(payment("pending"), { code: "23514" });
						await assign(id);
						assert.equal((await payment("pending")).rowCount, 1);
						await assign(expired, ["A2"]);
						await assert.rejects(payment("confirmed"), { code: "23514" });
						await assign(id);
						await assert.rejects(payment("otro"), { code: "23514" });
						await assert.rejects(
							pool.query(
								"UPDATE reservations SET demo_payment=NULL,closed='changed' WHERE id=$1",
								[id],
							),
							{ code: "23514" },
						);
						assert.equal((await payment(final)).rowCount, 1);
						assert.equal((await payment("pending")).rowCount, 0);
						assert.equal((await payment(null)).rowCount, 0);
						assert.equal(
							(
								await pool.query(
									"UPDATE reservations SET closed='cancelled' WHERE id=$1",
									[id],
								)
							).rowCount,
							0,
						);
						assert.deepEqual(
							(
								await pool.query(
									"SELECT closed,demo_payment FROM reservations WHERE id=$1",
									[id],
								)
							).rows,
							[{ closed: null, demo_payment: final }],
						);
					}
					await assign(expired);
				},
			);
			await t.test(
				"T008-F4 · la aprobación vuelve a verificar el plazo después de bloquear ambas butacas",
				async () => {
					const writer = await pool.connect();
					const blocker = await admin.connect();
					try {
						const {
							rows: [session],
						} = await writer.query<{ pid: number }>(
							"SELECT pg_backend_pid() AS pid",
						);
						assert.ok(session);
						const {
							rows: [reservation],
						} = await writer.query<{ id: string; deadline: string }>(`
							INSERT INTO reservations(owner,show_id,seats,amount,currency,expires_at)
							VALUES (repeat('b',64),'F1','{B2,B3}',4000,'PEN',clock_timestamp()+interval '2 seconds')
							RETURNING id,expires_at::text AS deadline`);
						assert.ok(reservation);
						const { id, deadline } = reservation;
						await blocker.query(
							"UPDATE cine_demo.seats SET reservation_id=$1 WHERE show_id='F1' AND code IN ('B2','B3')",
							[id],
						);
						assert.equal(
							(
								await writer.query(
									"UPDATE reservations SET demo_payment='pending' WHERE id=$1",
									[id],
								)
							).rowCount,
							1,
						);
						await blocker.query("BEGIN");
						await blocker.query(
							"SELECT code FROM cine_demo.seats WHERE show_id='F1' AND code='B3' FOR UPDATE",
						);
						const outcome = writer
							.query(
								"UPDATE reservations SET demo_payment='confirmed' WHERE id=$1",
								[id],
							)
							.then(
								(result) => ({ rowCount: result.rowCount }),
								(error: { code?: string }) => ({ error: error.code }),
							);
						let waiting = false;
						for (let i = 0; i < 100 && !waiting; i++) {
							const result = await blocker.query<{ waiting: boolean }>(
								"SELECT pg_backend_pid()=ANY(pg_blocking_pids($1)) AS waiting",
								[session.pid],
							);
							waiting = result.rows[0]?.waiting === true;
							if (!waiting) await delay(10);
						}
						assert.ok(waiting, "El pago debía esperar por B3");
						assert.equal(
							(
								await blocker.query(
									"SELECT clock_timestamp() < $1::timestamptz AS vigente",
									[deadline],
								)
							).rows[0].vigente,
							true,
						);
						await assert.rejects(
							admin.query(
								"SELECT code FROM cine_demo.seats WHERE show_id='F1' AND code='B2' FOR UPDATE NOWAIT",
							),
							{ code: "55P03" },
						);
						await blocker.query(
							"SELECT pg_sleep(GREATEST(0,EXTRACT(EPOCH FROM $1::timestamptz-clock_timestamp())))",
							[deadline],
						);
						await blocker.query("COMMIT");
						assert.deepEqual(await outcome, { error: "23514" });
						assert.equal(
							(
								await writer.query(
									"SELECT demo_payment FROM reservations WHERE id=$1",
									[id],
								)
							).rows[0].demo_payment,
							"pending",
						);
					} finally {
						try {
							await blocker.query("ROLLBACK");
						} finally {
							blocker.release();
							writer.release(true);
						}
					}
				},
			);
			const auth = new ChannelAuth(randomBytes(32));
			let now = new Date(DEMO_INSTANT);
			const service = reservationService(pool, auth, () => now);
			const run = (contact: string, command: Command) =>
				service(auth.sign({ channel: "demo", contact }, command, now));
			assert.deepEqual(await run("uno", { kind: "catalog" }), {
				kind: "catalog",
				shows: demoCatalog(),
			});
			const hold: Command = {
				kind: "hold",
				key: "prueba",
				showId: "F2",
				seats: ["B2", "B3"],
			};
			const original = await run("uno", hold);
			assert.equal(original.kind, "reservation");
			const { reference, amountMinor } = original.reservation;
			assert.equal(amountMinor, 4000);
			assert.deepEqual(await run("uno", hold), original);
			for (const kind of ["status", "change", "cancel"] as const) {
				assert.deepEqual(await run("dos", { kind, reference }), {
					kind: "not_found",
				});
			}
			assert.deepEqual(await run("uno", { kind: "status" }), original);
			assert.deepEqual(await run("dos", { ...hold, seats: ["B2", "A1"] }), {
				kind: "conflict",
				freeSeats: ["A1", "A2", "A3", "A4", "B1", "B4"],
			});
			const cancelled = await run("uno", { kind: "cancel", reference });
			assert.ok(
				cancelled.kind === "reservation" &&
					cancelled.reservation.state === "cancelled",
			);
			assert.equal(
				(
					await pool.query(
						"UPDATE reservations SET demo_payment='pending' WHERE reference=$1",
						[reference],
					)
				).rowCount,
				0,
			);
			assert.equal(
				(await run("dos", { ...hold, key: "otra" })).kind,
				"reservation",
			);
			await t.test(
				"C02, C03, C05 y C12 · disputa, cambio y vencimiento con el rol de servicio",
				async () => {
					now.setMilliseconds(500);
					const single = { ...hold, showId: "F3", seats: ["B2"] };
					const pair = { ...hold, showId: "F3" };
					const waiters = async (count: number) => {
						for (let i = 0; i < 100; i++) {
							const blocked =
								await admin.query(`SELECT pid FROM pg_stat_activity
							WHERE datname=current_database() AND wait_event_type='Lock'
							AND cardinality(pg_blocking_pids(pid))>0`);
							if (blocked.rows.length >= count) return;
							await delay(20);
						}
						assert.fail(
							`Faltan conexiones en espera de B2 (esperadas ${count})`,
						);
					};
					const blocker = await admin.connect();
					let first: Promise<Result>, second: Promise<Result>;
					try {
						await blocker.query("BEGIN");
						await blocker.query(
							"SELECT code FROM cine_demo.seats WHERE show_id='F3' AND code='B2' FOR UPDATE",
						);
						first = run("tres", single);
						await waiters(1);
						second = run("cuatro", pair);
						await waiters(2);
					} finally {
						await blocker.query("ROLLBACK");
						blocker.release();
					}
					const winner = await first;
					assert.equal(winner.kind, "reservation");
					assert.equal(winner.reservation.amountMinor, 2000);
					assert.equal(winner.reservation.currency, "PEN");
					const other = await second;
					assert.equal(other.kind, "conflict");
					assert.ok(
						other.freeSeats.includes("B3") && !other.freeSeats.includes("B2"),
					);
					const changed = await run("tres", {
						kind: "change",
						reference: winner.reservation.reference,
					});
					assert.equal(changed.kind, "reservation");
					assert.equal(changed.reservation.state, "changed");
					const next = await run("cuatro", { ...pair, key: "otra" });
					assert.equal(next.kind, "reservation");
					const expiry = now.getTime() + 600000;
					assert.equal(
						next.reservation.expiresAt,
						new Date(expiry).toISOString(),
					);
					now = new Date(expiry - 1);
					assert.deepEqual(await run("cuatro", { kind: "status" }), next);
					assert.deepEqual(await run("tres", { ...single, key: "antes" }), {
						kind: "conflict",
						freeSeats: ["A1", "A2", "A3", "A4", "B1", "B4"],
					});
					now = new Date(expiry);
					const replacement = await run("tres", { ...single, key: "nueva" });
					assert.equal(replacement.kind, "reservation");
					const late = await run("cuatro", {
						kind: "cancel",
						reference: next.reservation.reference,
					});
					assert.equal(late.kind, "reservation");
					assert.equal(late.reservation.state, "expired");
					assert.deepEqual(await run("tres", { kind: "status" }), replacement);
					assert.deepEqual(await run("cinco", single), other);
				},
			);
		} finally {
			await pool.end();
		}
	}));
