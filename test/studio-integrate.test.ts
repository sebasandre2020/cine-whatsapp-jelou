import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { test } from "node:test";
import { Script } from "node:vm";
import { demoCatalog } from "../src/fixture.ts";
import { buildAgentStudio } from "../src/studio-agent.ts";
import { integrate, type StudioFile } from "../src/studio-integrate.ts";
import { qaFixture } from "./support/mercado.ts";

const origin = "1.22";
const base = buildAgentStudio({
	origin,
	url: "https://cine-reservas-demo.example.invalid",
});
const v2: StudioFile = {
	workflowName: "Cine WhatsApp Demo V2",
	workflowConfiguration: { hidden: true },
	workflowDefault: false,
	nodes: [
		{ type: "START", title: "Start", id: "START", configuration: {} },
		...base.nodes,
	],
	edges: base.edges.map((e, i) => ({
		...e,
		id: String(i),
		branch:
			e.branch === "Recomendación"
				? "condition:test"
				: e.branch === "default" && e.sourceId === "route"
					? "else"
					: e.branch,
	})),
};
const qa = qaFixture();
const route = v2.nodes.find((n) => n.id === "route");
assert.ok(route);
const firstRoute = (route.configuration.conditions as { id?: string }[])[0];
assert.ok(firstRoute);
firstRoute.id = "test";
test("C27 · El grafo conserva el agente y conecta cinco salidas nativas sin alterar QA", () => {
	const copy = structuredClone(v2),
		before = structuredClone(qa);
	const graph = integrate(v2, qa, origin);
	assert.deepEqual(copy, v2);
	assert.deepEqual(before, qa);
	assert.equal(graph.nodes.filter((x) => x.type === "MCP").length, 1);
	const agent = graph.nodes.find((x) => x.type === "AI_TASK");
	const { endFunction, ...config } = agent?.configuration ?? {};
	assert.ok(endFunction);
	assert.deepEqual(
		config,
		v2.nodes.find((x) => x.type === "AI_TASK")?.configuration,
	);
	const next = (id: string) => graph.edges.filter((e) => e.sourceId === id);
	const mp = graph.nodes.find((x) => x.type === "MCP");
	assert.ok(mp);
	assert.equal(next(mp.id).length, 5);
	for (const [i, name] of [
		"Validar aprobación",
		"Pago pendiente",
		"Enlace de prueba",
		"Validar rechazo",
		"Revisar pago",
	].entries()) {
		const port: StudioFile["edges"][number] | undefined = next(mp.id).find(
			(e) => e.branch === `output:output-${i}:${i < 3 ? "success" : "failed"}`,
		);
		const node = graph.nodes.find((n) => n.title === name);
		assert.ok(node && port && port.targetId === node.id);
		assert.equal(
			next(node.id).find((e) => e.branch === "failed")?.targetId,
			"error",
		);
	}
	for (const e of graph.edges) {
		assert.notEqual(e.sourceId, e.targetId);
		assert.ok(graph.nodes.some((n) => n.id === e.sourceId));
		assert.ok(graph.nodes.some((n) => n.id === e.targetId));
		assert.equal(
			next(e.sourceId).filter((l) => l.branch === e.branch).length,
			1,
		);
	}
	assert.throws(() => integrate({ ...v2, workflowDefault: true }, qa, origin));
	assert.throws(() => integrate(graph, qa, origin));
	const routeCopy = structuredClone(v2);
	const edge = routeCopy.edges.find((e) => e.branch === "condition:test");
	assert.ok(edge);
	edge.branch = "condition:inexistente";
	assert.throws(() => integrate(routeCopy, qa, origin));
	edge.branch = "condition:test";
	const route = routeCopy.nodes.find((n) => n.id === "route");
	assert.ok(route);
	const rule = (
		route.configuration.conditions as { terms: { value2: string }[] }[]
	)[0];
	assert.ok(rule?.terms[0]);
	rule.terms[0].value2 = "no";
	assert.throws(() => integrate(routeCopy, qa, origin));
	for (const [name, variable, yes, no] of [
		["¿Generar enlace?", "cineEmitir", mp.id, "turn"],
		["¿Resultado verificado?", "cineResolver", "api", "turn"],
	] as const) {
		const n = graph.nodes.find((n) => n.title === name);
		assert.ok(n);
		if (variable === "cineEmitir")
			assert.equal(
				next("respond").find((e) => e.branch === "success")?.targetId,
				n.id,
			);
		for (const [i, port] of Array.isArray(mp.configuration.nativeOutputs)
			? mp.configuration.nativeOutputs.entries()
			: []) {
			const dest: string | undefined = next(mp.id).find((e) =>
				e.branch.startsWith(`output:${port.id}:`),
			)?.targetId;
			assert.ok(dest);
			assert.equal(
				next(dest).find((e) => e.branch === "success")?.targetId,
				i === 0 || i === 3
					? graph.nodes.find((item) => item.title === "¿Resultado verificado?")
							?.id
					: "turn",
			);
		}
		const rules = n.configuration.conditions as {
			id: string;
			terms: { value1: string; value2: string; operator: string }[];
		}[];
		const term = rules[0]?.terms[0];
		assert.equal(term?.value1, `{{$context.${variable}}}`);
		assert.equal(term?.value2, "si");
		assert.equal(term?.operator, "equal");
		assert.equal(
			next(n.id).find((e) => e.branch === `condition:${rules[0]?.id}`)
				?.targetId,
			yes,
		);
		assert.equal(next(n.id).find((e) => e.branch === "else")?.targetId, no);
	}
});
for (const amount of [20, 40])
	test(`C28 · Studio abre el enlace por S/ ${amount}, lo recupera y exige respuesta de la pasarela`, async () => {
		const graph = integrate(v2, qa, origin);
		const context = new Map<string, string>(),
			memory = new Map<string, unknown>();
		const id = randomUUID(),
			reference = randomUUID();
		const reservation = {
			state: "held",
			reference,
			showId: "F2",
			seats: amount === 20 ? ["A1"] : ["A1", "A2"],
			amountMinor: amount * 100,
			currency: "PEN",
			expiresAt: new Date(Date.now() + 598000).toISOString(),
		};
		let now = Date.now();
		let text = "",
			data: unknown = { kind: "catalog", shows: demoCatalog() };
		const run = async (title: string) => {
			const code = graph.nodes.find((n) => n.title === title)?.configuration
				.content;
			assert.ok(typeof code === "string", title);
			const env = {
				Date: class extends Date {
					static override now() {
						return now;
					}
				},
				$message: { get: () => text },
				$user: { get: () => id },
				$utils: { crypto: { createHmac } },
				$secret: { get: async () => "b".repeat(64) },
				$memory: {
					getJson: (k: string, d: unknown) =>
						structuredClone(memory.get(k) ?? d),
					setJson: (k: string, v: unknown) => memory.set(k, structuredClone(v)),
				},
				$context: {
					set: (k: string, v: string) => context.set(k, v),
					get: (k: string) => context.get(k),
					getHttpResponse: () => ({ json: () => ({ data }) }),
				},
			};
			await new Script(`(async()=>{${code}})()`).runInNewContext(env, {
				timeout: 1500,
			});
		};
		const request = () => JSON.parse(context.get("cineBody") ?? "{}").command;
		async function turn(input: string, kind: string) {
			context.clear();
			text = input;
			await run("Preparar turno");
			assert.equal(context.get("cineUsarIA"), "no");
			assert.equal(request().kind, kind);
			await run("Mostrar resultado");
			return context.get("cineTexto") ?? "";
		}
		await turn(
			amount === 20
				? "Una entrada para La última señal hoy por la noche"
				: "Dos para La última señal hoy por la noche",
			"catalog",
		);
		await turn("sí", "catalog");
		if (amount === 40) await turn("A1", "catalog");
		data = { kind: "reservation", reservation };
		await turn(amount === 40 ? "A2" : "A1", "hold");
		assert.match(request().key, /^mp_[0-9a-f]{64}$/);
		reservation.state = "pending";
		data = { kind: "reservation", reservation, paymentStarted: true };
		text = "pagar";
		await run("Preparar turno");
		assert.equal(request().kind, "demo_pay");
		const first = new Map(context);
		now += 100;
		await run("Preparar turno");
		assert.notEqual(first.get("cineTiempo"), context.get("cineTiempo"));
		assert.equal(request().kind, "demo_pay");
		for (const [k, v] of first) context.set(k, v);
		await run("Mostrar resultado");
		assert.equal(context.get("cineEmitir"), "si");
		assert.equal(context.get("cineImporte"), String(amount));
		assert.equal(context.get("cineReferencia"), reference);
		const url = "https://chat-payments.jelou.ai/test?payment_url=opaque";
		const chat_payment = {
			amount,
			currency: "PEN",
			provider: "MERCADOPAGO",
			payment_link_url: url,
			metadata: {
				order_id: 42,
				order_reference_id: "order",
				concept: context.get("cineConcepto"),
				country: "PE",
				environment: "DEMO",
			},
		};
		memory.set("cinePagoNativo", { status: "success", chat_payment });
		await run("Enlace de prueba");
		assert.ok(context.get("cineTexto")?.includes(url));
		assert.equal(context.get("cineResolver"), "no");
		data = { kind: "reservation", reservation };
		for (const input of [
			"Ya pagué",
			"Me cobraron pero no tengo entradas",
			"Quiero volver a pagar",
		]) {
			const warning = await turn(input, "status");
			assert.match(warning, /No vuelvas a pagar/);
			assert.ok(!warning.includes(url));
			assert.equal(context.get("cineEmitir"), "no");
		}
		assert.match(
			await turn("¿Cuánto tiempo me queda?", "status"),
			/Quedan \d+ min/,
		);
		for (const msg of [
			"pagar",
			"aprobar",
			"mi reserva",
			"rechazar",
			"vencer",
		]) {
			assert.ok((await turn(msg, "status")).includes(url));
			assert.equal(context.get("cineEmitir"), "no");
		}
		memory.set("cinePagoNativo", {
			status: "success",
			chat_payment,
			payment: {
				id: "op1",
				status: "approved",
				transaction_amount: amount,
				currency_id: "PEN",
				live_mode: false,
				external_reference: "order",
			},
		});
		if (amount === 20) {
			const late = memory.get("cinePagoNativo");
			now += 601000;
			reservation.state = "expired";
			assert.match(await turn("mi reserva", "status"), /revisión/);
			memory.set("cinePagoNativo", late);
			await run("Validar aprobación");
			assert.equal(context.get("cineResolver"), "no");
			assert.equal(
				(
					memory.get(`cineOrden${reference.replaceAll("-", "")}`) as {
						operation?: string;
					}
				).operation,
				"op1",
			);
			return;
		}
		await run("Validar aprobación");
		assert.equal(context.get("cineResolver"), "si");
		assert.deepEqual(request(), { kind: "demo_approve", reference });
		const sign = (data: string) =>
			createHmac("sha256", "b".repeat(64)).update(data).digest("hex");
		const session = sign(`cine-session-v2:${origin}:${id}`);
		assert.equal(
			context.get("cineFirma"),
			sign(
				JSON.stringify([
					"cine-sim-v2",
					origin,
					session,
					context.get("cineTiempo"),
					"demo_approve",
					reference,
				]),
			),
		);
		data = {
			kind: "reservation",
			reservation: {
				...reservation,
				state: "confirmed",
				receipt: `DEMO-${reference}`,
			},
		};
		await run("Mostrar resultado");
		assert.match(context.get("cineTexto") ?? "", /DEMO-/);
		assert.ok(!(context.get("cineTexto") ?? "").includes(url));
		const ticket = context.get("cineTexto");
		assert.match(ticket ?? "", /QR de prueba/);
		assert.equal(await turn("Reenvíame el QR", "status"), ticket);
	});
