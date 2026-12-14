import type { Pool, PoolClient } from "pg";
import type { Show } from "./catalog.ts";

export type DatabaseMode = "local" | "supabase";

const settings = `SET LOCAL ROLE cine_runtime;
 SET LOCAL search_path = pg_catalog, cine_demo, pg_temp;
 SET LOCAL lock_timeout = '1s';
 SET LOCAL statement_timeout = '2s';
 SET LOCAL transaction_timeout = '6s'`;

export async function transaction<T>(
	pool: Pool,
	run: (db: PoolClient) => Promise<T>,
	mode: DatabaseMode = "local",
): Promise<T> {
	const hosted = mode === "supabase";
	const deadline = performance.now() + 6000;
	let active: PoolClient | undefined;
	let aborted = false;
	const discard = () => {
		aborted = true;
		active?.release(true);
		active = undefined;
	};
	const check = () => {
		if (aborted || (hosted && performance.now() >= deadline)) {
			discard();
			throw new Error("Transacción interrumpida");
		}
	};
	async function execute() {
		const db = await pool.connect();
		active = db;
		db.on("error", discard);
		let committing = false;
		try {
			check();
			await db.query("BEGIN ISOLATION LEVEL READ COMMITTED");
			await db.query(hosted ? settings : "SET LOCAL lock_timeout = '5s'");
			check();
			const result = await run(db);
			check();
			committing = true;
			if ((await db.query("COMMIT")).command !== "COMMIT")
				throw new Error("No se pudo confirmar la transacción");
			check();
			return result;
		} catch (error) {
			if (committing) discard();
			try {
				await active?.query("ROLLBACK");
			} catch {
				discard();
			}
			throw error;
		} finally {
			db.off("error", discard);
			active?.release();
			active = undefined;
		}
	}
	if (!hosted) return execute();
	// Destruir la sesión impide que una operación pendiente llegue al COMMIT.
	let timer: ReturnType<typeof setTimeout> | undefined;
	const timeout = new Promise<never>((_, reject) => {
		timer = setTimeout(() => {
			discard();
			reject(new Error("Plazo de transacción agotado"));
		}, deadline - performance.now());
	});
	try {
		return await Promise.race([execute(), timeout]);
	} finally {
		clearTimeout(timer);
	}
}

// Solo para un esquema nuevo de demostración. Los importes se guardan en céntimos.
export async function createInventory(pool: Pool, shows: readonly Show[]) {
	await transaction(pool, async (db) => {
		await db.query(`
 CREATE TABLE shows (
   id text PRIMARY KEY,
   title text NOT NULL,
   starts_at timestamptz NOT NULL,
   room text NOT NULL,
   unit_price integer NOT NULL CHECK (unit_price BETWEEN 1 AND 1073741823),
   currency text NOT NULL CHECK (currency='PEN')
 );
 CREATE TABLE reservations (
   id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
   reference uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
   owner text NOT NULL,
   show_id text NOT NULL REFERENCES shows,
   seats text[] NOT NULL CHECK (cardinality(seats) BETWEEN 1 AND 2),
   amount integer NOT NULL CHECK (amount>0),
   currency text NOT NULL CHECK (currency='PEN'),
   expires_at timestamptz NOT NULL,
   closed text CHECK (closed IN ('cancelled','changed')),
   demo_payment text CHECK (demo_payment IN ('pending','confirmed','rejected','expired')),
   CHECK (closed IS NULL OR demo_payment IS NULL),
   UNIQUE (id, show_id)
 );
 CREATE TABLE seats (
   show_id text NOT NULL REFERENCES shows,
   code text NOT NULL,
   reservation_id bigint,
   PRIMARY KEY (show_id,code),
   FOREIGN KEY (reservation_id,show_id) REFERENCES reservations (id,show_id)
 );
 CREATE TABLE hold_requests (
   owner text NOT NULL,
   request_key text NOT NULL,
   selection text NOT NULL,
   outcome text NOT NULL CHECK (outcome IN ('reservation','invalid','conflict','already_held')),
   reference uuid UNIQUE REFERENCES reservations(reference),
   PRIMARY KEY(owner,request_key),
   CHECK ((outcome='reservation')=(reference IS NOT NULL))
 );
 `);
		for (const show of shows) {
			await db.query(
				`INSERT INTO shows VALUES ($1,$2,$3::timestamp AT TIME ZONE 'America/Lima',$4,$5,$6)`,
				[
					show.id,
					show.title,
					`${show.day}T${show.time}`,
					show.room,
					show.unitPriceMinor,
					show.currency,
				],
			);
			await db.query(
				"INSERT INTO seats (show_id,code) SELECT $1,unnest($2::text[])",
				[show.id, show.freeSeats],
			);
		}
	});
}

// El vencimiento no requiere un proceso de limpieza. Se comprueba en cada lectura.
export async function catalog(
	db: PoolClient,
	now: Date,
	id?: string,
): Promise<Show[]> {
	const result = await db.query<Show>(
		`
 SELECT s.id, s.title, s.room, s.unit_price AS "unitPriceMinor", s.currency,
   to_char(s.starts_at AT TIME ZONE 'America/Lima','YYYY-MM-DD') AS day,
   to_char(s.starts_at AT TIME ZONE 'America/Lima','HH24:MI') AS time,
   ARRAY(SELECT p.code FROM seats p LEFT JOIN reservations r ON p.reservation_id=r.id
     WHERE p.show_id=s.id AND s.starts_at>$1
       AND (r.id IS NULL OR r.closed IS NOT NULL OR r.demo_payment IN ('rejected','expired')
         OR (r.demo_payment IS DISTINCT FROM 'confirmed' AND r.expires_at<=$1))
     ORDER BY p.code) AS "freeSeats"
 FROM shows s WHERE ($2::text IS NULL OR s.id=$2)
 ORDER BY s.starts_at,s.id`,
		[now, id ?? null],
	);
	return result.rows;
}
