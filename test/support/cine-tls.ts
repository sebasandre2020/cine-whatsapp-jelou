import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmod, readFile, realpath, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import type { Pool } from "pg";

// Solo el clúster efímero de withDatabase. No instalar la CA en el sistema.
export async function localTls(admin: Pool): Promise<string> {
	const { host, port, user } = admin.options;
	assert.ok(host === "127.0.0.1" && user === "cine_test");
	const {
		rows: [server],
	} = await admin.query(`SELECT current_user,
		inet_server_addr() AS host, inet_server_port() AS port,
		current_setting('data_directory') AS data`);
	assert.ok(
		server.host === host &&
			server.port === port &&
			server.current_user === user,
	);
	const cwd = await realpath(server.data);
	assert.match(
		relative(await realpath(tmpdir()), cwd),
		/^cine-pg-[\w]{6}[\\/]data$/,
	);

	function issue(name: "ca" | "server", profile: string) {
		const args =
			"req -x509 -config - -nodes -days 1 -newkey ec -pkeyopt ec_paramgen_curve:P-256";
		const out = `-keyout ${name}.key -out ${name}.crt`;
		execFileSync("openssl", `${args} ${out} ${profile}`.split(" "), {
			cwd,
			windowsHide: true,
			timeout: 5000,
			stdio: "pipe",
			input: "[req]\ndistinguished_name=dn\n[dn]\n",
		});
	}
	issue(
		"ca",
		"-subj /CN=cine-test-ca -addext basicConstraints=critical,CA:TRUE",
	);
	issue(
		"server",
		"-CA ca.crt -CAkey ca.key -subj /CN=cine.test " +
			"-addext subjectAltName=DNS:cine.test -addext basicConstraints=CA:FALSE",
	);
	await unlink(join(cwd, "ca.key"));
	await chmod(join(cwd, "server.key"), 0o600);
	await admin.query("ALTER SYSTEM SET ssl = on");
	await admin.query("SELECT pg_reload_conf()");
	for (let i = 0; i < 100; i++) {
		if ((await admin.query("SHOW ssl")).rows[0].ssl === "on") {
			return readFile(join(cwd, "ca.crt"), "utf8");
		}
		await delay(20);
	}
	throw new Error("No se activó TLS en el clúster de prueba");
}
