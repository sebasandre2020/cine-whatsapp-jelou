import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { filmShows, films, movieShow } from "../src/films.ts";
import { DEMO_INSTANT, demoCatalog } from "../src/fixture.ts";
import { catalog, transaction } from "../src/inventory.ts";
import { migrationFiles } from "./support/migrations.ts";
import { withDatabase } from "./support/postgres.ts";

test("C33 · se distinguen cinco títulos, diez funciones nuevas y cinco históricas", () => {
	const shows = filmShows();
	assert.deepEqual(
		films.map((f) => [f.title, f.minutes]),
		[
			["Avengers Endgame", 181],
			["Star Wars", 121],
			["Jurassic Park", 127],
			["Titanic", 196],
			["Toy Story", 85],
		],
	);
	assert.ok(
		films.some(
			(f) =>
				f.tags.includes("marvel") &&
				f.genres.includes("acción") &&
				f.title === "Avengers Endgame",
		),
	);
	assert.deepEqual(
		shows.map((s) => s.id),
		Array.from({ length: 10 }, (_, i) => `F${i + 6}`),
	);
	assert.equal(
		new Set(shows.map((s) => `${s.day} ${s.time} ${s.room}`)).size,
		shows.length,
	);
	assert.equal(movieShow("F16"), undefined);
	for (const show of [...demoCatalog(), ...shows])
		assert.deepEqual(movieShow(show.id), show);
	for (const film of films) {
		assert.ok(
			film.language && film.synopsis && film.aliases.length && film.tags.length,
		);
		const titles = shows.filter((s) => s.title === film.title);
		assert.deepEqual(
			titles.map((s) => s.day),
			["2026-12-18", "2026-12-19"],
		);
		for (const s of titles) {
			assert.equal(s.currency, "PEN");
			assert.equal(s.unitPriceMinor, 2000);
			assert.deepEqual(s.freeSeats, [
				"A1",
				"A2",
				"A3",
				"A4",
				"B1",
				"B2",
				"B3",
				"B4",
			]);
			const starts = Date.parse(`${s.day}T${s.time}:00-05:00`);
			assert.ok(starts > Date.parse(DEMO_INSTANT));
			for (const other of shows.filter(
				(o) => o.room === s.room && o.day === s.day && o.time > s.time,
			)) {
				assert.ok(
					Date.parse(`${other.day}T${other.time}:00-05:00`) >=
						starts + (film.minutes + 15) * 60_000,
				);
			}
		}
	}
});

test("C33 · la migración agrega cartelera privada y preserva butacas asignadas al repetirse", async () =>
	withDatabase(async (admin) => {
		await admin.query(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
			ALTER DEFAULT PRIVILEGES GRANT ALL ON TABLES TO anon, authenticated, service_role`);
		for (const file of migrationFiles)
			await admin.query(await readFile(file, "utf8"));
		const sql = await readFile(
			"supabase/migrations/20261214001000_cine_cartelera.sql",
			"utf8",
		);
		// No atribuir una función ya existente a otra película si hay colisión de ID.
		await admin.query(
			"INSERT INTO cine_demo.shows VALUES ('F15','Otra',now(),'Sala 9',100,'PEN')",
		);
		await assert.rejects(admin.query(sql), /F15/);
		assert.equal(
			(await admin.query("SELECT id FROM cine_demo.shows")).rowCount,
			6,
		);
		await admin.query("DELETE FROM cine_demo.shows WHERE id='F15'");
		await admin.query(sql);
		const inventory = () =>
			transaction(
				admin,
				(db) => catalog(db, new Date(DEMO_INSTANT)),
				"supabase",
			);
		const sorted = (a: { id: string }, b: { id: string }) =>
			a.id.localeCompare(b.id);
		assert.deepEqual(
			(await inventory()).sort(sorted),
			[...demoCatalog(), ...filmShows()].sort(sorted),
		);
		await admin.query(`WITH reservation AS (
			INSERT INTO cine_demo.reservations(owner,show_id,seats,amount,currency,expires_at,demo_payment)
			VALUES (repeat('a',64),'F6','{A3,A4}',4000,'PEN','2026-12-18 17:10-05','confirmed')
			RETURNING id)
			UPDATE cine_demo.seats SET reservation_id=(SELECT id FROM reservation)
			WHERE show_id='F6' AND code IN ('A3','A4')`);
		await admin.query(sql);
		assert.deepEqual(
			(await inventory()).find((s) => s.id === "F6")?.freeSeats,
			["A1", "A2", "B1", "B2", "B3", "B4"],
		);
		const records = await transaction(
			admin,
			async (db) => (await db.query("SELECT * FROM films ORDER BY title")).rows,
			"supabase",
		);
		assert.deepEqual(
			records,
			[...films].sort((a, b) => a.title.localeCompare(b.title)),
		);
		await admin.query(
			"UPDATE cine_demo.films SET age=12 WHERE title='Avengers Endgame'",
		);
		await assert.rejects(
			admin.query(sql),
			/Ficha incompatible para Avengers Endgame/,
		);
		assert.equal(
			(
				await admin.query(
					"SELECT age FROM cine_demo.films WHERE title='Avengers Endgame'",
				)
			).rows[0].age,
			12,
		);
		assert.equal(
			(
				await admin.query(
					"SELECT relrowsecurity FROM pg_class WHERE oid='cine_demo.films'::regclass",
				)
			).rows[0].relrowsecurity,
			true,
		);
		for (const role of [
			"anon",
			"authenticated",
			"service_role",
			"cine_runtime",
		]) {
			const access = await admin.query(
				`SELECT has_table_privilege($1,'cine_demo.films','SELECT') AS can_read,
				has_table_privilege($1,'cine_demo.films','INSERT,UPDATE,DELETE,TRUNCATE') AS can_write`,
				[role],
			);
			assert.deepEqual(access.rows, [
				{ can_read: role === "cine_runtime", can_write: false },
			]);
		}
	}));
