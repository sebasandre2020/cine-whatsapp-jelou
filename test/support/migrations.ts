import { readFile } from "node:fs/promises";
import type { Pool } from "pg";

export const migrationFiles = [
	"supabase/migrations/20261213210000_cine_demo.sql",
	"supabase/migrations/20261213232000_cine_pago_demo.sql",
] as const;

export async function migrateDemo(db: Pool) {
	for (const file of migrationFiles)
		await db.query(await readFile(file, "utf8"));
	// El disparador usa el reloj de PostgreSQL. Solo en estas bases efímeras
	// mantener las funciones en el futuro, incluso después de la fecha de la demo.
	await db.query(`UPDATE cine_demo.shows SET starts_at = clock_timestamp()
		+ interval '1 day' + (starts_at - timestamptz '2026-12-18 18:00-05')`);
}
