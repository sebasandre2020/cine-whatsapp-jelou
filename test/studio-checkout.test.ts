import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { test } from "node:test";
import { Script } from "node:vm";
import { buildSync } from "esbuild";
import type { Command } from "../src/auth.ts";
import {
	type Attempt,
	approvalInput,
	checkout,
	eventReference,
	orderKey,
	output,
} from "../src/studio-checkout.ts";
import { prepare } from "../src/studio-v2-turn.ts";

const reference = randomUUID();
const pending = {
	version: 2,
	session: { filters: {} },
	active: { reference, state: "pending" },
};

test("V2 nativa: el texto del usuario jamás resuelve el pago", () => {
	for (const input of [
		"aprobar",
		"rechazar",
		"VENCER",
		"pagar",
		"mi reserva",
	]) {
		const args: Parameters<typeof prepare> = [input, pending, "turno", false];
		const read: Command = { kind: "status", reference };
		assert.deepEqual(prepare(...args).command, read);
	}
});

const now = Date.parse("2026-12-18T17:00:00-05:00");
const reservation = {
	reference,
	state: "pending",
	showId: "F2",
	seats: ["B1", "B2"],
	currency: "PEN",
	amountMinor: 4000,
	expiresAt: new Date(now + 600000).toISOString(),
};
const result = { kind: "reservation", reservation, paymentStarted: true };
const cmd = { kind: "demo_pay", reference } as const;
const session = "a".repeat(64);
const link = "https://chat-payments.jelou.ai/test?payment_url=opaque";
const fresh = () => checkout(session, cmd, result, now);

test("Solo se prepara el importe de un apartado válido al ganar el inicio", () => {
	const start = fresh();
	assert.ok(start);
	assert.equal(start.amount, 40);
	assert.match(start.detail, /B1 y B2.*40,00/);
	assert.equal(
		checkout(session, cmd, { ...result, paymentStarted: false }, now),
		undefined,
	);
	assert.equal(
		checkout(session, { kind: "status", reference }, result, now),
		undefined,
	);
	assert.equal(checkout(session, cmd, result, now + 600000), undefined);
	for (const changes of [
		{ currency: "USD" },
		{ amountMinor: 20 },
		{ reference: randomUUID() },
		{ state: "held" },
		{ seats: ["B1", "B1"] },
		{ seats: ["B1", "Z9"] },
	]) {
		assert.equal(
			checkout(
				session,
				cmd,
				{ ...result, reservation: { ...reservation, ...changes } },
				now,
			),
			undefined,
		);
	}
});
test("C30 · El cobro admite la nueva cartelera sin aceptar un código de función ajeno", () => {
	for (const [showId, title] of [
		["F6", "Avengers Endgame"],
		["F7", "Star Wars"],
		["F8", "Jurassic Park"],
		["F9", "Titanic"],
		["F10", "Toy Story"],
	] as const) {
		const a = checkout(
			session,
			cmd,
			{ ...result, reservation: { ...reservation, showId } },
			now,
		);
		assert.equal(a?.amount, 40);
		assert.ok(a?.detail.includes(title));
	}
	assert.equal(
		checkout(
			session,
			cmd,
			{ ...result, reservation: { ...reservation, showId: "F999" } },
			now,
		),
		undefined,
	);
});
function fixture(start: Attempt) {
	return {
		chat_payment: {
			provider: "MERCADOPAGO",
			currency: "PEN",
			amount: 40,
			payment_link_url: link,
			metadata: {
				environment: "DEMO",
				country: "PE",
				concept: start.concept,
				order_id: "12",
				order_reference_id: "R1",
			},
		},
		status: "success",
	};
}
test("La rama de envío muestra un enlace válido y nunca confirma", () => {
	const start = fresh();
	assert.ok(start);
	const example = fixture(start);
	const sent = output("sent", session, start, example, now);
	assert.equal(sent.attempt?.url, link);
	assert.deepEqual(output("sent", session, sent.attempt, example, now), sent);
	assert.equal(sent.command, undefined);
	for (const url of [
		"https://chat-payments.jelou.ai.evil.test/?payment_url=evil",
		"javascript:void(0)",
		`${link}&redirect=bad`,
		`${link}\n`,
		link.replace("/test", "/../bad"),
	]) {
		const bad = structuredClone(example);
		bad.chat_payment.payment_link_url = url;
		assert.equal(
			output("sent", session, start, bad, now).attempt?.url,
			undefined,
		);
	}
	assert.equal(
		output("sent", session, start, example, now + 600000).attempt?.url,
		undefined,
	);
	assert.equal(
		output("sent", "b".repeat(64), start, example, now).attempt?.url,
		undefined,
	);
});

test("Solo una salida oficial y vinculada puede resolver el pago antes del plazo", () => {
	const start = fresh();
	assert.ok(start);
	const example = fixture(start);
	const saved = output("sent", session, start, example, now).attempt;
	assert.ok(saved);
	const payment = {
		id: 234,
		status: "approved",
		live_mode: false,
		currency_id: "PEN",
		transaction_amount: 40,
		external_reference: "R1",
	};
	const data = { ...example, payment };
	const ok = output("approved", session, saved, data, now);
	const late = output("approved", session, saved, data, now + 600000);
	assert.equal(late.attempt?.operation, "234");
	assert.equal(late.attempt?.review, true);
	assert.equal(late.attempt?.url, undefined);
	assert.deepEqual(ok.command, { kind: "demo_approve", reference });
	assert.equal(
		output("approved", session, saved, example, now).command,
		undefined,
	);
	assert.equal(
		output("approved", session, start, data, now).command,
		undefined,
	);
	assert.equal(
		output("approved", session, saved, data, now + 600000).command,
		undefined,
	);
	assert.equal(output("failed", session, saved, data, now).command, undefined);
	assert.equal(output("pending", session, saved, data, now).command, undefined);
	assert.equal(output("error", session, saved, data, now).command, undefined);
	for (const change of [
		{ status: "pending" },
		{ id: "" },
		{ live_mode: true },
		{ currency_id: "USD" },
		{ transaction_amount: 20 },
		{ external_reference: "R2" },
	]) {
		assert.equal(
			output(
				"approved",
				session,
				saved,
				{ ...data, payment: { ...payment, ...change } },
				now,
			).command,
			undefined,
		);
	}
	assert.deepEqual(
		output(
			"failed",
			session,
			saved,
			{ ...data, payment: { ...payment, status: "rejected" } },
			now,
		).command,
		{ kind: "demo_reject", reference },
	);
	const other = structuredClone(data);
	other.chat_payment.metadata.order_id = "222";
	assert.equal(
		output("approved", session, saved, other, now).command,
		undefined,
	);
});

// Los identificadores son ficticios. Esta muestra excluye los datos del pagador.
function nativeCase() {
	const start = fresh();
	assert.ok(start);
	const sent = fixture(start);
	const saved = output("sent", session, start, sent, now).attempt;
	assert.ok(saved);
	const paymentLinkResponse = {
		status: "success",
		order_id: 12,
		order_reference_id: "R1",
		amount: 40,
		currency: "PEN",
		provider: "MERCADOPAGO",
		gateway_response: {
			id: 927,
			status: "approved",
			captured: true,
			refunds: [],
			metadata: {
				origin: "CHAT_LINK",
				concept: start.concept,
				country: "PE",
				currency: "PEN",
				order_id: 12,
				provider: "MERCADOPAGO",
				environment: "DEMO",
			},
		},
	};
	const data = { executionId: "demo", paymentLinkResponse };
	const wrapper = {
		id: "output",
		name: "successPayment",
		type: "SUCCESS",
		state: true,
		value: data,
	};
	return { start, sent, saved, data, wrapper };
}

function simulatedPurchase() {
	const { start, sent, data } = nativeCase();
	const sign = (message: string) =>
		createHmac("sha256", "synthetic").update(message).digest("hex");
	const payment = data.paymentLinkResponse;
	const gateway = payment.gateway_response;
	const metadata = {
		...gateway.metadata,
		order_reference_id: "R1",
		execution_id: "demo",
		user_id: "fiction",
		workflow_webhook_id: "fake-hook",
		email: "test_user_123@testuser.com",
	};
	const initial = {
		...sent,
		chat_payment: {
			...sent.chat_payment,
			metadata,
			payment_link_url:
				"https://chat-payments.jelou.ai/test?payment_url=demo%3Fpref_id%3D12345-fake",
		},
	};
	const receipt = {
		...data,
		paymentLinkResponse: {
			...payment,
			metadata,
			gateway_response: {
				...gateway,
				metadata,
				statement_descriptor: "Mercadopago*fake",
				live_mode: true,
				collector_id: 12345,
				payer: { email: metadata.email },
				api_response: { status: 200 },
				status_detail: "accredited",
				transaction_amount: 40,
				transaction_amount_refunded: 0,
				external_reference: "R1",
				currency_id: "PEN",
				date_approved: new Date(now + 1000).toISOString(),
			},
		},
	};
	const attempt = output("sent", session, start, initial, now, sign).attempt;
	assert.ok(attempt);
	return { attempt, receipt, initial, sign };
}
test("C30 · El simulador requiere evidencia enlazada de ambas cuentas ficticias, ejecución y orden", () => {
	const { attempt, receipt, sign } = simulatedPurchase();
	const approve = (value: unknown) =>
		output("approved", session, attempt, value, now + 3000, sign);
	assert.doesNotMatch(JSON.stringify(attempt), /testuser|fake-hook|fiction/);
	const p = receipt.paymentLinkResponse;
	const g = p.gateway_response;
	assert.deepEqual(approve(receipt).command, {
		kind: "demo_approve",
		reference,
	});
	assert.deepEqual(approve(p).command, { kind: "demo_approve", reference });
	assert.equal(
		output("approved", session, attempt, receipt, attempt.deadline, sign)
			.command,
		undefined,
	);
	assert.equal(
		output("approved", session, attempt, receipt, now + 3000).command,
		undefined,
	);
	assert.equal(approve({ ...receipt, executionId: "otro" }).command, undefined);
	for (const change of [
		{ statement_descriptor: "otro" },
		{ live_mode: undefined },
		{ live_mode: false, statement_descriptor: "otro" },
		{ collector_id: 7 },
		{ payer: { email: "test_user_42@testuser.com" } },
		{ api_response: { status: 403 } },
		{ status_detail: "pending" },
		{ transaction_amount_refunded: 1 },
		{ external_reference: "otra" },
		{ date_approved: "invalida" },
		{ date_approved: new Date(now + 4000).toISOString() },
		{ date_approved: new Date(now - 1000).toISOString() },
		...[
			"user_id",
			"email",
			"order_reference_id",
			"workflow_webhook_id",
			"execution_id",
			"concept",
		].map((field) => ({ metadata: { ...g.metadata, [field]: "otro" } })),
	])
		assert.equal(
			approve({ ...p, gateway_response: { ...g, ...change } }).command,
			undefined,
			JSON.stringify(change),
		);
	for (const change of [
		{ environment: "LIVE" },
		{ execution_id: "otro" },
		{ email: "otro" },
		{ order_id: 98 },
		{ order_reference_id: "otra" },
		{ workflow_webhook_id: "otro" },
	])
		assert.equal(
			approve({ ...p, metadata: { ...p.metadata, ...change } }).command,
			undefined,
		);
});
test("C30 · La reanudación del nodo solo admite la respuesta de esa misma prueba", () => {
	const { attempt, receipt, initial, sign } = simulatedPurchase();
	const event = {
		type: "HTTP_REQUEST",
		mode: "resume",
		method: "POST",
		isNewExecution: false,
		executionId: "demo",
		data: receipt,
	};
	for (const raw of [{}, initial]) {
		for (const resume of [event, JSON.stringify(event)]) {
			const value = approvalInput(raw, resume, attempt, sign, now + 3000);
			assert.deepEqual(value, receipt);
		}
		for (const bad of [
			{ ...event, mode: "start" },
			{ ...event, executionId: "x" },
			{ ...event, isNewExecution: true },
			"invalid",
		])
			assert.equal(approvalInput(raw, bad, attempt, sign, now + 3000), raw);
	}
	for (const raw of [
		{ paymentLinkResponse: {} },
		{ ...initial, payment: {} },
		{ unknown: true },
		{ name: "error" },
		{ ...initial, chat_payment: { ...initial.chat_payment, amount: 2 } },
	])
		assert.equal(approvalInput(raw, event, attempt, sign, now + 3000), raw);
});

test("C30 · En Probar solo la confirmación nativa vinculada permite resolver el apartado", () => {
	const { start, sent, saved, data, wrapper } = nativeCase();
	for (const value of [wrapper, data, data.paymentLinkResponse]) {
		assert.equal(eventReference(value), reference);
		const approved = output(
			"approved",
			session,
			saved,
			value,
			saved.deadline - 1,
		);
		assert.deepEqual(approved.command, { kind: "demo_approve", reference });
		assert.deepEqual(approved.attempt, {
			...start,
			order: "12",
			external: "R1",
			operation: "927",
			outcome: "approved",
			review: true,
		});
		assert.equal(
			output("approved", session, approved.attempt, value, now).command,
			undefined,
		);
	}
	assert.equal(
		output("approved", session, start, data, now).command,
		undefined,
	);
	assert.equal(
		output("approved", session, saved, sent, now).command,
		undefined,
	);
	assert.deepEqual(output("approved", "otra", saved, data, now), {});
	for (const event of [
		{ ...wrapper, name: "messageSent" },
		{ ...wrapper, type: "FAILED" },
		{ ...wrapper, state: false },
		{ ...data, name: "messageSent" },
		{ ...data, state: false },
		{ ...data, type: "FAILED" },
		{ ...wrapper, value: { ...data, ...sent } },
		{ ...wrapper, ...data },
		{ ...data, ...sent },
		{ ...data, ...data.paymentLinkResponse },
		{ ...data, payment: { status: "approved" } },
	])
		assert.equal(
			output("approved", session, saved, event, now).command,
			undefined,
		);
	for (const branch of ["sent", "pending", "error", "failed"] as const)
		assert.equal(output(branch, session, saved, data, now).command, undefined);
	for (const delta of [0, 20_000]) {
		const late = output(
			"approved",
			session,
			saved,
			data,
			saved.deadline + delta,
		);
		assert.equal(late.command, undefined);
		assert.equal(late.attempt?.review, true);
		assert.equal(late.attempt?.operation, "927");
		assert.equal(late.attempt?.url, undefined);
	}
});

test("C30 · Inconsistencias de proveedor, orden, importe o captura van a revisión", () => {
	const { saved, data } = nativeCase();
	const payment = data.paymentLinkResponse;
	const gateway = payment.gateway_response;
	const reject = (changes: object) => {
		const event = { paymentLinkResponse: { ...payment, ...changes } };
		const reply = output("approved", session, saved, event, now);
		assert.equal(reply.command, undefined);
		assert.equal(reply.attempt?.url, undefined);
		assert.equal(reply.attempt?.review, true);
	};
	for (const change of [
		{ status: "pending" },
		{ amount: 20 },
		{ amount: "40" },
		{ provider: "otro" },
		{ currency: "USD" },
		{ order_id: 37 },
		{ order_id: "12" },
		{ order_reference_id: "R2" },
		{ live_mode: true },
		{ gateway_response: null },
	])
		reject(change);
	for (const change of [
		{ status: "pending" },
		{ status: "rejected" },
		{ id: null },
		{ id: "arbitrario" },
		{ id: 0 },
		{ captured: false },
		{ captured: "true" },
		{ refunds: [{ amount: 40 }] },
		{ refunds: undefined },
		{ metadata: null },
		{ live_mode: true },
		{ transaction_amount: 20 },
		{ external_reference: "otra" },
		{ currency_id: "USD" },
	])
		reject({ gateway_response: { ...gateway, ...change } });
	for (const change of [
		{ environment: "LIVE" },
		{ origin: "OTHER" },
		{ country: "BR" },
		{ concept: `Cine DEMO ${randomUUID()}` },
		{ order_id: 99 },
		{ provider: "otro" },
		{ currency: "USD" },
	])
		reject({
			gateway_response: {
				...gateway,
				metadata: { ...gateway.metadata, ...change },
			},
		});
});

test("C30 · El nodo compilado firma una sola aprobación, del titular y sin replicar datos del proveedor", async () => {
	const origin = "1.22",
		user = randomUUID(),
		key = "b".repeat(64);
	const sign = (s: string) => createHmac("sha256", key).update(s).digest("hex");
	const owner = sign(`cine-session-v2:${origin}:${user}`);
	const order = orderKey(reference),
		chat = `cineV2${owner.slice(0, 24)}`;
	const { wrapper, saved } = nativeCase();
	const js = buildSync({
		entryPoints: ["src/studio-payment-output.ts"],
		write: false,
		bundle: true,
		platform: "neutral",
		format: "esm",
		target: "es2022",
		minify: true,
		define: {
			ORIGIN: JSON.stringify(origin),
			SIGN_NAME: '"TEST"',
			BRANCH: '"approved"',
		},
	}).outputFiles[0]?.text;
	assert.ok(js);
	const script = new Script(`(async()=>{${js}})()`);
	const memory = new Map<string, unknown>([
		[order, { ...saved, session: owner }],
		[chat, { state: pending }],
	]);
	const run = async (id: string, resume?: object) => {
		const fields = new Map<string, string>();
		if (resume) fields.set("webhook_response", JSON.stringify(resume));
		memory.set("cinePagoNativo", resume ? {} : structuredClone(wrapper));
		await script.runInNewContext(
			{
				Date: class extends Date {
					static override now() {
						return now + 3000;
					}
				},
				$context: fields,
				$memory: {
					getJson: (k: string, d: unknown) =>
						structuredClone(memory.get(k) ?? d),
					setJson: (k: string, v: unknown) => memory.set(k, structuredClone(v)),
				},
				$user: { get: () => id },
				$secret: { get: async () => key },
				$utils: { crypto: { createHmac } },
			},
			{ timeout: 1500 },
		);
		assert.deepEqual(memory.get("cinePagoNativo"), {});
		assert.doesNotMatch(
			JSON.stringify([...memory.values()]),
			/gateway_response|paymentLinkResponse|executionId/,
		);
		assert.equal(fields.get("cineUsarIA"), "no");
		return fields;
	};
	assert.equal((await run(randomUUID())).get("cineResolver"), "no");
	const valid = await run(user);
	assert.equal(valid.get("cineResolver"), "si");
	assert.equal(
		valid.get("cineFirma"),
		sign(
			JSON.stringify([
				"cine-sim-v2",
				origin,
				owner,
				String(now + 3000),
				"demo_approve",
				reference,
			]),
		),
	);
	assert.deepEqual(JSON.parse(valid.get("cineBody") ?? "{}"), {
		command: { kind: "demo_approve", reference },
	});
	assert.equal((await run(user)).get("cineResolver"), "no");
	const { receipt, initial } = simulatedPurchase();
	const active = fresh();
	assert.ok(active);
	const linked = output(
		"sent",
		owner,
		{ ...active, session: owner },
		initial,
		now,
		sign,
	);
	assert.ok(linked.attempt?.demo);
	memory.set(order, linked.attempt);
	memory.set(chat, { state: pending });
	const event = {
		type: "HTTP_REQUEST",
		mode: "resume",
		method: "POST",
		isNewExecution: false,
		executionId: "demo",
		data: receipt,
	};
	assert.equal((await run(user, event)).get("cineResolver"), "si");
	assert.equal((await run(user, event)).get("cineResolver"), "no");
});
