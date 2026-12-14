import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import test from "node:test";
import { ChannelAuth, type Command, type Identity } from "../src/auth.ts";

const identity = { channel: "canal-a", contact: "demo-a" };
const now = new Date("2026-12-18T22:00:00.000Z");
const secret = randomBytes(32);
const adapter = new ChannelAuth(secret);
const service = new ChannelAuth(secret);
const hold: Command = {
	kind: "hold",
	showId: "F2",
	seats: ["B2", "B3"],
	key: "k",
};
const request = adapter.sign(identity, hold, now);

function owner(id: Identity, command: Command = hold) {
	const verified = service.verify(adapter.sign(id, command, now), now);
	assert.ok(verified);
	assert.deepEqual(verified.command, command);
	assert.deepEqual(Object.keys(verified).sort(), ["command", "owner"]);
	assert.match(verified.owner, /^[0-9a-f]{64}$/);
	return verified.owner;
}

test("C11 · mantiene el titular por canal y contacto en todo el ciclo", () => {
	const reference = randomUUID();
	const expected = owner(identity);
	for (const command of [
		{ kind: "catalog" },
		{ kind: "status" },
		{ kind: "status", reference },
		{ kind: "change", reference },
		{ kind: "cancel", reference },
		{ kind: "hold", showId: "F1", key: "otra", seats: ["Z9", "A1", "A1"] },
	] as const)
		assert.equal(owner(identity, command), expected);
	assert.notEqual(owner({ ...identity, contact: "otro" }), expected);
	assert.notEqual(owner({ ...identity, channel: "otro" }), expected);
	assert.notEqual(
		owner({ channel: "x:y", contact: "z" }),
		owner({ channel: "x", contact: "y:z" }),
	);
});

test("C11 · rechaza toda alteración del cuerpo y de la firma", () => {
	const data: Record<string, unknown> = JSON.parse(request.body);
	assert.deepEqual(data, {
		version: 1,
		...identity,
		issuedAt: now.getTime(),
		command: hold,
	});
	for (const patch of [
		{ version: 2 },
		{ channel: "otro" },
		{ contact: "otro" },
		{ issuedAt: now.getTime() - 1 },
		{ command: { ...hold, key: "otro" } },
		{ command: { ...hold, seats: ["B1"] } },
		{ command: { ...hold, showId: "F4" } },
		{ command: { kind: "status" } },
	]) {
		const body: string = JSON.stringify({ ...data, ...patch });
		assert.equal(service.verify({ ...request, body }, now), null);
	}
	assert.equal(new ChannelAuth(randomBytes(32)).verify(request, now), null);
	for (const signature of [
		"",
		1,
		"0".repeat(64),
		"g".repeat(64),
		`${request.signature}00`,
	]) {
		assert.equal(service.verify({ ...request, signature }, now), null);
	}
});

test("C11 · acepta reintentos idénticos solo durante el minuto de vigencia", () => {
	const at = (ms: number) =>
		service.verify(request, new Date(now.getTime() + ms));
	assert.ok(at(0));
	assert.deepEqual(at(59_999), at(0));
	assert.equal(at(60_000), null);
	assert.equal(at(-1), null);
	assert.equal(service.verify(request, new Date(Number.NaN)), null);
});

test("C11 · rechaza sobres mal formados y comandos inesperados aunque estén firmados", () => {
	assert.ok(service.verify(request, now));
	for (const input of [
		null,
		undefined,
		1,
		{},
		[],
		hold,
		{ ...request, owner: "otro" },
		{ ...request, body: null },
		{ ...request, body: "{" },
	]) {
		assert.equal(service.verify(input, now), null);
	}
	for (const id of [
		{ ...identity, channel: "" },
		{ ...identity, contact: " demo " },
		{ ...identity, contact: "x".repeat(129) },
		{ ...identity, contact: "a\0b" },
	]) {
		assert.equal(service.verify(adapter.sign(id, hold, now), now), null);
	}
	for (const command of [
		null,
		[],
		{ kind: "paid" },
		{ kind: "catalog", contact: "otro" },
		{ kind: "status", reference: 0 },
		{ kind: "change" },
		{ kind: "cancel", reference: "" },
		{ ...hold, key: 4 },
		{ ...hold, seats: "B2" },
		{ ...hold, seats: [1] },
		{ ...hold, seats: Array(9).fill("A1") },
		{ ...hold, seats: ["x".repeat(17)] },
		{ ...hold, owner: "otro" },
		{ ...hold, total: 1 },
	]) {
		const signed = adapter.sign(identity, command as Command, now);
		assert.equal(service.verify(signed, now), null);
	}
});

test("C11 · exige clave suficiente y conserva una copia privada", () => {
	assert.throws(() => new ChannelAuth(randomBytes(31)), RangeError);
	const copy = Buffer.from(secret);
	const isolated = new ChannelAuth(copy);
	copy.fill(0);
	assert.ok(isolated.verify(request, now));
});
