import assert from "node:assert/strict";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import test from "node:test";
import { Script } from "node:vm";
import { ChannelAuth, type Command } from "../src/auth.ts";
import { DEMO_INSTANT, demoCatalog } from "../src/fixture.ts";
import { createInventory, reservationService } from "../src/reservations.ts";
import { adaptStudioV2, buildStudioV2 } from "../src/studio-v2.ts";
import { withDatabase } from "./support/postgres.ts";

const origin = "1.22";
const url = "https://cine-reservas-demo.example.invalid";
const settings = { origin, url };
const secret = randomBytes(32).toString("hex");
const mac = (text: string) =>
	createHmac("sha256", secret).update(text).digest("hex");

test("T008-F5 · el flujo solo llama a la función de prueba, con credenciales de Studio", () => {
	const graph = buildStudioV2(settings);
	assert.throws(() =>
		buildStudioV2({ ...settings, url: `${url}.example.org` }),
	);
	assert.throws(() => buildStudioV2({ ...settings, origin: "1.22/otro" }));
	assert.ok(!JSON.stringify(graph).includes(secret));
	const api = graph.nodes.filter((n) => n.type === "HTTP");
	assert.equal(api.length, 1);
	assert.equal(api[0]?.configuration.url, url);
	assert.equal(api[0]?.configuration.method, "POST");
	assert.equal(api[0]?.configuration.output, "cineApi");
	assert.deepEqual(api[0]?.configuration.settings, {
		timeout: 9000,
		sslCertificate: true,
	});
	assert.deepEqual(api[0]?.configuration.body, {
		enabled: true,
		type: "application/json",
		content: "{{$context.cineBody}}",
	});
	assert.deepEqual(
		api[0]?.configuration.headers,
		[
			["Authorization", "Bearer {{$secret.JELOU_FN_INVOKE_KEY}}"],
			["Content-Type", "application/json"],
			["x-cine-session", "{{$context.cineSesion}}"],
			["x-cine-time", "{{$context.cineTiempo}}"],
			["x-cine-signature", "{{$context.cineFirma}}"],
		].map(([key, value]) => ({ key, value, enabled: true })),
	);
	assert.equal(
		graph.nodes.some(
			(n) => !["CODE", "HTTP", "INPUT", "CHANNEL_MESSAGE"].includes(n.type),
		),
		false,
	);
	const path = (id: string, branch = "success") =>
		graph.edges.find((e) => e.sourceId === id && e.branch === branch)?.targetId;
	assert.equal(path("START", "default"), "prepare");
	assert.equal(path("prepare"), "api");
	assert.equal(path("api"), "respond");
	assert.equal(path("respond"), "turn");
	assert.equal(path("turn"), "prepare");
	for (const id of ["prepare", "api", "respond"])
		assert.equal(path(id, "failed"), "error");
	const template = {
		workflowName: "Cine WhatsApp Demo V2",
		workflowDefault: false,
		workflowConfiguration: { hidden: true },
		nodes: [
			{ id: "START", type: "START", title: "Start", configuration: {} },
			...graph.nodes,
		],
		edges: graph.edges,
	};
	assert.throws(() =>
		adaptStudioV2({ ...template, workflowDefault: true }, origin),
	);
	assert.throws(() =>
		adaptStudioV2(
			{ ...template, workflowConfiguration: { hidden: false } },
			origin,
		),
	);
	assert.throws(() =>
		adaptStudioV2({ ...template, edges: template.edges.slice(1) }, origin),
	);
	const matching = adaptStudioV2(template, origin);
	assert.deepEqual(matching, template);
});

test("T008-F5 · dos testers comparten inventario y recuperan el comprobante tras reiniciar", async () => {
	const graph = buildStudioV2(settings);
	function script(id: string) {
		const source = graph.nodes.find((n) => n.id === id)?.configuration.content;
		assert.equal(typeof source, "string");
		assert.doesNotMatch(
			String(source),
			/\b(require|fetch|process|globalThis)\b/,
		);
		return new Script(`(async()=>{${source}})()`);
	}
	const before = script("prepare"),
		after = script("respond");
	await withDatabase(async (pool) => {
		await createInventory(pool, demoCatalog());
		const auth = new ChannelAuth(randomBytes(32));
		const now = new Date(DEMO_INSTANT);
		const run = reservationService(pool, auth, () => now);
		function tester(id: string | number = randomUUID()) {
			const memory = new Map<string, unknown>();
			const commands: Command[] = [];
			const say = async (text: string, offline = false) => {
				const context = new Map<string, string>();
				let reply: unknown;
				const env = {
					$user: { get: () => id },
					$message: { get: () => text },
					$secret: {
						get: async (k: string) =>
							k === "CINE_V2_SIGN_22" ? secret : undefined,
					},
					$utils: { crypto: { createHmac } },
					$memory: {
						getJson: (k: string, d: unknown) =>
							structuredClone(memory.get(k) ?? d),
						setJson: (k: string, v: unknown, ttl: number) => {
							assert.ok(ttl >= 600 && ttl <= 86400);
							assert.ok(!JSON.stringify(v).includes(secret));
							memory.set(k, structuredClone(v));
						},
					},
					$context: {
						set: (k: string, v: string) => context.set(k, v),
						get: (k: string) => context.get(k),
						getHttpResponse: (k: string) => {
							assert.equal(k, "cineApi");
							return { json: () => ({ data: reply }) };
						},
					},
				};
				await before.runInNewContext(env, { timeout: 1500 });
				const session = mac(`cine-session-v2:${origin}:${id}`);
				assert.equal(context.get("cineSesion"), session);
				const body = context.get("cineBody") ?? "";
				assert.ok(!body.includes(String(id)) && !body.includes(secret));
				const { command }: { command: Command } = JSON.parse(body);
				const args =
					command.kind === "hold"
						? [command.showId, command.seats, command.key]
						: command.kind === "catalog"
							? []
							: [command.reference ?? null];
				assert.equal(
					context.get("cineFirma"),
					mac(
						JSON.stringify([
							"cine-sim-v2",
							origin,
							session,
							context.get("cineTiempo"),
							command.kind,
							...args,
						]),
					),
				);
				commands.push(command);
				const result = await run(
					auth.sign(
						{ contact: session, channel: `sim:${origin}` },
						command,
						now,
					),
				);
				if (offline) return "";
				if (result.kind === "reservation") {
					const { requestKey: _, ...reservation } = result.reservation;
					reply = { kind: result.kind, reservation };
				} else reply = result;
				await after.runInNewContext(env, { timeout: 1500 });
				const answer = context.get("cineTexto") ?? "";
				assert.ok(
					answer.length > 0 &&
						answer.length <= 4096 &&
						!answer.includes(secret) &&
						!answer.includes(String(id)),
				);
				return answer;
			};
			return { say, commands, reset: () => memory.clear() };
		}
		await assert.rejects(tester(1234).say("hola"), /sesión de simulación/);
		const buyer = tester(),
			other = tester();
		for (const chat of [buyer, other]) {
			assert.match(
				await chat.say("Dos para La última señal hoy por la noche"),
				/20:30.*40,00/s,
			);
			await chat.say("sí");
			await chat.say("B2");
		}
		await buyer.say("B3", true);
		assert.match(await buyer.say("reintentar"), /B2 y B3.*40,00/s);
		assert.deepEqual(buyer.commands.at(-1), buyer.commands.at(-2));
		assert.equal(buyer.commands.at(-1)?.kind, "hold");
		assert.match(await other.say("B3"), /Cambió el cupo/);
		assert.doesNotMatch(await other.say("mi reserva"), /DEMO-|40,00/);
		assert.match(await buyer.say("pagar"), /pendiente/i);
		const receipt = (await buyer.say("aprobar")).match(
			/DEMO-[a-f0-9-]{36}/i,
		)?.[0];
		assert.ok(receipt);
		buyer.reset();
		assert.ok((await buyer.say("mi reserva")).includes(receipt));
		assert.equal(
			(
				await pool.query(
					"SELECT count(*)::int AS n FROM reservations WHERE demo_payment='confirmed'",
				)
			).rows[0].n,
			1,
		);
	});
});
