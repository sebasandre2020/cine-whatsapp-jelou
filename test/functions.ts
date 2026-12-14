import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { rootCertificates } from "node:tls";
import { demoCatalog } from "../src/fixture.ts";
import { createInventory } from "../src/reservations.ts";
import { localTls } from "./support/cine-tls.ts";
import { migrateDemo } from "./support/migrations.ts";
import { stageService } from "./support/package.ts";
import { withDatabase } from "./support/postgres.ts";

const service = process.argv[2] === "--servicio";
await withDatabase(async (pool) => {
	const { port } = pool.options;
	let password = pool.options.password;
	let ca: string | undefined;
	if (service) {
		ca = await localTls(pool);
		password = randomBytes(32).toString("hex");
		await pool.query(
			"CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role",
		);
		await migrateDemo(pool);
		await pool.query(`CREATE ROLE cine_app LOGIN NOINHERIT PASSWORD '${password}';
			GRANT cine_runtime TO cine_app WITH INHERIT FALSE, SET TRUE`);
	} else {
		await createInventory(pool, demoCatalog("2099-12-18"));
	}
	assert.ok(typeof port === "number" && typeof password === "string");
	const stage = service ? await stageService() : null;
	if (stage) await writeFile(join(stage.cwd, "prueba-servicio.ts"), stage.test);
	// El puerto, la clave y el certificado efímeros viajan por stdin.
	const result = spawnSync(
		"deno",
		[
			"run",
			"--cached-only",
			"--frozen",
			"--no-prompt",
			"--allow-env",
			`--allow-net=127.0.0.1:${port}`,
			service ? "prueba-servicio.ts" : "prueba.ts",
		],
		{
			cwd: stage?.cwd ?? "01-TOOLS/JELOU/compatibilidad",
			env: {
				PATH: process.env.PATH,
				SystemRoot: process.env.SystemRoot,
				DENO_DIR: process.env.DENO_DIR,
				DENO_NO_UPDATE_CHECK: "1",
			},
			input: JSON.stringify({
				port,
				password,
				ca,
				otherCa: service ? rootCertificates[0] : undefined,
			}),
			windowsHide: true,
			timeout: 30_000,
			encoding: "utf8",
		},
	);
	if (stage) await unlink(join(stage.cwd, "prueba-servicio.ts"));
	if (result.error) throw result.error;
	if (result.status !== 0)
		throw new Error(result.stderr.replaceAll(password, "***"));
	const stats = JSON.parse(result.stdout);
	if (service) {
		assert.deepEqual(stats, { tls: true, shows: 5, winners: 1 });
		const totals = await pool.query(
			`SELECT count(*)::int AS total,
				(count(*) FILTER (WHERE demo_payment='confirmed'))::int AS confirmed
			FROM cine_demo.reservations`,
		);
		assert.deepEqual(totals.rows, [{ total: 3, confirmed: 1 }]);
		console.log(stats, stage?.cwd);
		return;
	}
	assert.equal(stats.waiters, 2, "Faltan dos conexiones esperando por B2");
	assert.equal(stats.clients, 10);
	assert.equal(stats.peak, 10, "Faltan diez compradores concurrentes");
	assert.equal(stats.reads, 100, "Faltan lecturas del inventario");
	assert.equal(stats.requests, 100);
	assert.equal(stats.errors, 0);
	assert.ok(
		Number.isFinite(stats.p95ms) && stats.p95ms >= 0 && stats.p95ms <= 1000,
	);
	console.log(stats);
});
