import { execFile, execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { appendFile, mkdtemp, rm, unlink, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { Pool } from "pg";

const run = promisify(execFile);
const host = "127.0.0.1";
const windows = join(
	".rsc",
	"pg-test-local",
	"node_modules",
	"@embedded-postgres",
	"windows-x64",
	"native",
	"bin",
);
const bin =
	process.env.PG_BIN ??
	(process.platform === "win32" && existsSync(windows) ? windows : "");
const executable = (name: string) =>
	join(bin, name + (process.platform === "win32" ? ".exe" : ""));

async function unusedPort() {
	const server = createServer();
	await new Promise<void>((resolve, reject) =>
		server.once("error", reject).listen(0, host, resolve),
	);
	const address = server.address();
	await new Promise<void>((resolve) => server.close(() => resolve()));
	if (!address || typeof address === "string")
		throw new Error("Puerto local no disponible");
	return address.port;
}

// Cada ejecución crea su propio clúster. Nunca leer una URL de base externa.
export async function withDatabase(runTest: (pool: Pool) => Promise<void>) {
	const port = await unusedPort();
	const root = await mkdtemp(join(tmpdir(), "cine-pg-"));
	const data = join(root, "data");
	const pwfile = join(root, "pw");
	const password = randomBytes(32).toString("hex");
	const pool = new Pool({
		host,
		port,
		database: "postgres",
		user: "cine_test",
		password,
		ssl: false,
		max: 12,
		connectionTimeoutMillis: 5000,
	});
	// En Windows el servidor puede heredar las tuberías del proceso de inicio.
	const ctl = (...args: string[]) =>
		execFileSync(
			executable("pg_ctl"),
			["-D", data, "-w", "-t", "30", ...args],
			{ windowsHide: true, stdio: "ignore", timeout: 35000 },
		);
	try {
		await writeFile(pwfile, password, { mode: 0o600 });
		await run(
			executable("initdb"),
			[
				"-D",
				data,
				"--username=cine_test",
				"--auth=scram-sha-256",
				"--pwfile",
				pwfile,
				"--encoding=UTF8",
				"--locale=C",
				"--no-sync",
			],
			{ windowsHide: true },
		);
		await unlink(pwfile);
		await appendFile(
			join(data, "postgresql.conf"),
			`\nlisten_addresses = '127.0.0.1'\nport = ${port}\nunix_socket_directories = ''\n`,
		);
		ctl("-l", join(root, "server.log"), "start");
		await runTest(pool);
	} finally {
		await pool.end();
		if (existsSync(join(data, "postmaster.pid"))) ctl("-m", "fast", "stop");
		await rm(root, { recursive: true, force: true, maxRetries: 4 });
	}
}
