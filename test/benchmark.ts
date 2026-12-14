import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { ChannelAuth } from "../src/auth.ts";
import { demoCatalog } from "../src/fixture.ts";
import { createInventory, reservationService } from "../src/reservations.ts";
import { withDatabase } from "./support/postgres.ts";

await withDatabase(async (pool) => {
	await createInventory(pool, demoCatalog("2099-12-18"));
	const auth = new ChannelAuth(randomBytes(32));
	const service = reservationService(pool, auth);
	const times: number[] = [];
	let errors = 0;
	const start = performance.now();
	await Promise.all(
		Array.from({ length: 10 }, async (_, i) => {
			const identity = { channel: "local", contact: `demo-${i}` };
			for (let j = 0; j < 10; j++) {
				const before = performance.now();
				const result = await service(
					auth.sign(identity, { kind: "catalog" }, new Date()),
				);
				times.push(performance.now() - before);
				if (
					result.kind !== "catalog" ||
					result.shows.length !== 5 ||
					!result.shows.every((s) => s.freeSeats.length === 8)
				)
					errors++;
			}
		}),
	);
	times.sort((a, b) => a - b);
	const p95 = times[Math.ceil(times.length * 0.95) - 1];
	assert.ok(p95 !== undefined);
	console.log({
		node: process.version,
		os: process.platform,
		clients: 10,
		requests: times.length,
		errors,
		p95ms: p95.toFixed(2),
		elapsedMs: (performance.now() - start).toFixed(2),
	});
	assert.equal(times.length, 100);
	assert.equal(errors, 0);
	assert.ok(
		p95 <= 1000,
		"El percentil 95 superó el objetivo local de un segundo",
	);
});
