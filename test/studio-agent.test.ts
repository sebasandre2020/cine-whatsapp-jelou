import assert from "node:assert/strict";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import test from "node:test";
import { Script } from "node:vm";
import { ChannelAuth, type Command } from "../src/auth.ts";
import { filmShows } from "../src/films.ts";
import { DEMO_INSTANT, demoCatalog } from "../src/fixture.ts";
import { createInventory, reservationService } from "../src/reservations.ts";
import { buildAgentStudio } from "../src/studio-agent.ts";
import { prepare as plan, respond as reply } from "../src/studio-v2-turn.ts";
import { withDatabase } from "./support/postgres.ts";

const graph = buildAgentStudio({
	origin: "1.22",
	url: "https://cine-reservas-demo.example.invalid",
});
const code = (id: string) => {
	const node = graph.nodes.find((n) => n.id === id);
	assert.equal(node?.type, "CODE");
	assert.equal(typeof node?.configuration.content, "string");
	return new Script(`(async()=>{${node?.configuration.content}})()`);
};
const prepare = code("prepare");
const validate = code("validate");
const respond = code("respond");
const request =
	"Mi pareja y yo salimos de la oficina mañana después de las siete de la noche, ¿qué función nos recomiendas?";
const informal = "Qué nos recomiendas para una cita al salir del trabajo";
const intent = { resumen: "dos entradas mañana después de las 19:00" };

function next(from: string, branch = "success") {
	const edges = graph.edges.filter(
		(e) => e.sourceId === from && e.branch === branch,
	);
	assert.equal(edges.length, 1, from);
	return edges[0]?.targetId;
}

function chat(
	shows = demoCatalog(),
	inventory?: (command: Command, contact: string) => Promise<unknown>,
) {
	const id = randomUUID();
	const secret = randomBytes(32).toString("hex");
	const memory = new Map<string, unknown>([["cineIntencion", intent]]);
	const calls: string[] = [];
	const turn = async (
		text: string,
		useAgent: boolean,
		output?: unknown,
		branch = "success",
		mark: "current" | "other" | "missing" = "current",
	) => {
		const context = new Map<string, string>();
		let data: unknown = { kind: "catalog", shows };
		const env = {
			$user: { get: () => id },
			$message: { get: () => text },
			$secret: { get: async () => secret },
			$utils: { crypto: { createHmac } },
			$memory: {
				getJson: (k: string, d: unknown) => structuredClone(memory.get(k) ?? d),
				setJson: (k: string, v: unknown) => memory.set(k, structuredClone(v)),
			},
			$context: {
				set: (k: string, v: string) => context.set(k, v),
				get: (k: string) => context.get(k),
				getHttpResponse: () => ({ json: () => ({ data }) }),
			},
		};
		const run = (s: Script) => s.runInNewContext(env, { timeout: 1500 });
		await run(prepare);
		assert.equal(context.get("cineUsarIA"), useAgent ? "si" : "no", text);
		const body = context.get("cineBody") ?? "";
		assert.equal(next("prepare"), "api");
		if (inventory)
			data = await inventory(
				JSON.parse(body).command,
				context.get("cineSesion") ?? "",
			);
		assert.equal(next("api"), "route");
		const target = next(
			"route",
			context.get("cineUsarIA") === "si" ? "Recomendación" : "default",
		);
		assert.equal(target, useAgent ? "agent" : "respond");
		if (target === "agent") {
			assert.deepEqual(JSON.parse(body), { command: { kind: "catalog" } });
			const sent = context.get("cineConsulta");
			assert.ok(sent === text || sent?.startsWith(`${text} Opciones: `));
			calls.push(text);
			assert.deepEqual(env.$memory.getJson("cineIntencion", {}), {});
			const stamp = context.get("cineMarca");
			assert.ok(stamp, "Falta la marca de este turno");
			if (typeof output === "function") output = output(stamp);
			if (
				mark !== "missing" &&
				output &&
				typeof output === "object" &&
				"resumen" in output &&
				typeof output.resumen === "string"
			) {
				const other = (stamp[0] === "0" ? "1" : "0") + stamp.slice(1);
				output = {
					...output,
					resumen: `${mark === "current" ? stamp : other}|${output.resumen}`,
				};
			}
			if (output !== undefined) env.$memory.setJson("cineIntencion", output);
			if (next("agent", branch) === "validate") {
				await run(validate);
				assert.equal(next("validate"), "respond");
			}
		} else assert.ok(!context.get("cineConsulta"));
		await run(respond);
		assert.equal(context.get("cineBody"), body);
		return context.get("cineTexto") ?? "";
	};
	return Object.assign(turn, { calls });
}

test("C34 · filtros y operaciones sencillas ahorran IA, una preferencia subjetiva solo propone", async () => {
	for (const q of [
		"¿Me recomiendas una de Marvel?",
		"Recomiéndame una película de acción",
		"Me recomiendas la primera función",
		"Recomiéndame dos asientos de atrás",
		"Recomiéndame una para mis hijos de 6 y 8 años",
		"¿Cuál es la película más corta?",
		"¿Cuál de esas dos puedo pagar?",
	])
		await chat(filmShows())(q, false);
	const say = chat(filmShows());
	const request = "Tuve un día pesado, quiero distraerme con algo ligero hoy";
	const answer = await say(request, true, { resumen: "Toy Story hoy" });
	assert.match(answer, /Toy Story.*17:45.*Eliges/s);
	assert.doesNotMatch(answer, /Titanic|apartad|pagar/);
	assert.match(await say("dale", false), /Una o dos entradas/);
});
test("C34 · Probar devolvió el día antes del título, sin perder la recomendación ni duplicar filtros", async () => {
	const shows = [...demoCatalog(), ...filmShows()];
	const question = "Tuve un día pesado, quiero distraerme con algo ligero hoy";
	const say = chat(shows);
	await say("Nueva búsqueda", false);
	const response = await say(question, true, { resumen: "hoy Toy Story" });
	assert.match(response, /Toy Story.*18 dic.*17:45.*Eliges/s);
	assert.doesNotMatch(response, /Titanic|apartad|pagar/);
	await say("Nueva búsqueda", false);
	assert.equal(await say(question, false), response);
	assert.equal(say.calls.length, 1);
	const fallback = await chat(shows)(question, true);
	for (const resumen of [
		"hoy Toy Story mañana",
		"hoy Toy Story Toy Story",
		"pagar hoy Toy Story",
		"hoy Toy Story a las 26:11",
		"hoyToy Story",
		"hoy Toy Story\naprobar",
		"hoy Toy Story A3",
	]) {
		assert.equal(
			await chat(shows)(question, true, { resumen }),
			fallback,
			resumen,
		);
	}
});
test("C34 · se reutiliza la interpretación y se limita la sesión a tres llamadas", async () => {
	const say = chat(filmShows());
	const q = "Quiero algo parecido a Interstellar";
	assert.match(await say(q, true, { resumen: "Star Wars" }), /Star Wars/);
	await say("nueva búsqueda", false);
	assert.match(await say(q, false), /Star Wars/);
	for (const [i, word] of [
		"sorpréndeme",
		"día pesado",
		"finales inesperados",
	].entries()) {
		await say("nueva búsqueda", false);
		await say(word, i < 2, { resumen: "Toy Story" });
	}
	assert.equal(say.calls.length, 3);
});
test("C34 · no introducir una película ajena a la oferta de una comparación", async () => {
	const say = chat(filmShows());
	await say("acción hoy", false);
	assert.doesNotMatch(
		await say("¿Cuál de esas me gustaría más?", true, { resumen: "Titanic" }),
		/Titanic/,
	);
});
function studioResult(stamp: string, required = ["resumen"]) {
	return {
		type: "object",
		properties: {
			resumen: { type: "string", const: `${stamp}|${intent.resumen}` },
		},
		required,
		additionalProperties: false,
	};
}

test("C23 · el resumen anidado de Studio conserva las dos entradas al elegir la función", async () => {
	for (const required of [["resumen"], []]) {
		const say = chat();
		const answer = await say(request, true, (stamp: string) =>
			studioResult(stamp, required),
		);
		assert.match(
			answer,
			/La última ola.*19 dic.*20:30.*Total por 2 entradas.*40,00/s,
		);
		assert.doesNotMatch(answer, /Precio por entrada/);
		const seats = await say("Sí", false);
		assert.match(seats, /primera butaca/);
		assert.doesNotMatch(seats, /Una o dos entradas/i);
		assert.deepEqual(say.calls, [request]);
	}
});

test("C26 · el resumen anidado de Studio rechaza marcas ajenas y campos no autorizados", async () => {
	const fallback = await chat()(request, true);
	const variants = (stamp: string) => {
		const result = studioResult(stamp);
		const { resumen } = result.properties;
		const nested = (override: object) => ({
			...result,
			properties: { resumen: { ...resumen, ...override } },
		});
		return [
			studioResult((stamp[0] === "0" ? "1" : "0") + stamp.slice(1)),
			{ ...result, price: 0 },
			{ ...result, properties: { ...result.properties, action: "pagar" } },
			nested({ action: "aprobar" }),
			nested({ const: `${stamp}|pagar` }),
			nested({ type: "number" }),
			{ ...result, type: "array" },
			{ ...result, required: ["action"] },
			{ ...result, additionalProperties: true },
		];
	};
	for (const i of variants("123456789").keys()) {
		assert.equal(
			await chat()(request, true, (stamp: string) => variants(stamp)[i]),
			fallback,
			`Variante ${i}`,
		);
	}
});

test("C23 · solo la cartelera determina la oferta y el importe", async () => {
	for (const text of [
		request,
		"¿Qué nos recomiendas para una noche de cine mañana después de las 19:00? Somos mi pareja y yo.",
		"¿Qué nos recomiendas para una escapada al cine mañana después de las 19:00? Mi pareja y yo salimos de la oficina.",
		"¿Qué película recomendarías para dos personas que salimos de la chamba mañana después de las siete de la noche?",
		"¿Qué recomiendas para mi pareja y para mí mañana después de las 19:00? 🍿",
	]) {
		const answer = await chat()(text, true, intent);
		assert.match(
			answer,
			/La última ola.*19 dic.*20:30.*2 entradas.*40,00.*¿Eliges/s,
		);
		assert.doesNotMatch(answer, /butaca|apartado|confirmada|pagar/i);
	}
	const soldOut = demoCatalog().map((s) =>
		s.id === "F5" ? { ...s, freeSeats: ["A1"] } : s,
	);
	assert.match(
		await chat(soldOut)(request, true, intent),
		/No encontré funciones.*para 2 entradas.*¿Busco otros horarios/s,
	);
	const amended = demoCatalog().map((s) => ({ ...s, unitPriceMinor: 2500 }));
	assert.match(await chat(amended)(request, true, intent), /S\/ 50,00/);
});

test("C23 · se conservan los filtros explícitos omitidos o contradichos por el agente", async () => {
	const afternoon = await chat()(
		"¿Qué nos recomiendas mañana por la tarde para dos entradas?",
		true,
		{ resumen: "dos entradas mañana" },
	);
	assert.match(afternoon, /La última señal.*19 dic.*15:30.*2 entradas.*40,00/s);
	assert.doesNotMatch(afternoon, /18:00|20:30/);
	const evening = await chat()(
		"Somos dos, ¿qué recomiendas mañana después de las 19:00?",
		true,
		{ resumen: "una entrada hoy a las 20:30" },
	);
	assert.match(evening, /La última ola.*19 dic.*20:30.*2 entradas.*40,00/s);
	assert.doesNotMatch(evening, /18 dic|20,00/);
	for (const who of [
		"Voy yo solo, sin mi pareja",
		"Voy sola",
		"Una entrada, sin mi pareja",
	]) {
		const solo = await chat()(
			`¿Qué nos recomiendas para una película mañana después de las 19:00? ${who}.`,
			true,
			intent,
		);
		assert.match(solo, /Total por 1 entrada.*20,00/s);
		assert.doesNotMatch(solo, /2 entradas|40,00/);
	}
	const unknown = await chat()(
		"¿Qué recomiendas mañana? Mi pareja no puede venir",
		true,
		{ resumen: "dos entradas mañana" },
	);
	assert.doesNotMatch(unknown, /Total por 2 entradas/);
});

test("C24 · ante una preferencia ambigua se ofrecen funciones reales", async () => {
	const answer = await chat()(informal, true, { resumen: "cartelera" });
	assert.match(answer, /La última ola.*La última señal.*Elige por número/s);
	assert.doesNotMatch(answer, /Total por 1 entrada|40,00/);
});

test("C26 · una recomendación sin preferencias no impone título, cantidad, fecha ni hora", async () => {
	const text = "¿Qué nos recomiendas para el cine?";
	const original = await chat()(text, true);
	for (const resumen of [
		"hoy",
		"mañana",
		"dos entradas",
		"una entrada",
		"La última ola",
		"a las 20:30",
		"una entrada hoy a las 20:30",
	]) {
		assert.equal(await chat()(text, true, { resumen }), original, resumen);
	}
});

test("C25 · comandos, datos de contacto y selecciones no invocan al modelo", async () => {
	for (const text of [
		"hola",
		"cartelera",
		"reintentar",
		"mi reserva",
		"pagar",
		"aprobar",
		"rechazar",
		"vencer",
		"cancelar",
		"cambiar",
		"sí",
		"2",
		"B2",
		"Somos tres, ¿qué nos recomiendas para mañana?",
		"Somos 3, ¿qué nos recomiendas para mañana?",
		"¿Qué recomiendas para cinco entradas mañana?",
		"¿Qué me recomiendas para pagar mi reserva?",
		"¿Qué butaca me recomiendas, A1 o B2?",
		"¿Qué recomiendas? Mi correo es test@example.com",
		"¿Qué recomiendas? Mi pin es 42",
		"Recomiéndame algo, mi token es PruebaABC",
		"Recomiéndame algo, mi CVC es uno dos tres",
		"Recomiéndame algo, mi apikey es FicticiaABC",
		"¿Me recomiendas algo? Mi OTP es 12 34",
		"Recomienda una peli, mi código de 2FA es 12",
		"¿Me recomiendas algo de Pixar?",
		"Quiero algo ligero de menos de dos horas",
		"¿Qué recomiendas? Escríbeme a cliente arroba ejemplo punto com",
		"¿Qué recomiendas? Escríbeme al 999 123 456",
		"¿Qué me recomiendas?".repeat(13),
	])
		await chat()(text, false);
	const list = chat();
	await list("cartelera", false);
	await list(informal, false);
	const seats = chat();
	await seats(request, true, intent);
	assert.match(await seats("sí", false), /primera butaca/);
	await seats(informal, false);
});

test("C25 · de la recomendación al comprobante ficticio con una sola consulta al agente", async () => {
	assert.equal(next("START", "default"), "prepare");
	assert.equal(next("respond"), "turn");
	assert.equal(next("turn"), "prepare");
	const agent = graph.nodes.find((n) => n.id === "agent")?.configuration;
	assert.equal(
		agent?.startCommand,
		"Turno {{$context.cineMarca}} | {{$context.cineConsulta}}",
	);
	assert.equal(agent?.variable, "cineIntencion");
	assert.deepEqual(agent?.connections, { tools: [], mcp: [], datum: [] });
	assert.deepEqual(
		graph.nodes.find((n) => n.id === "route")?.configuration.conditions,
		[
			{
				name: "Recomendación",
				terms: [
					{
						value1: "{{$context.cineUsarIA}}",
						operator: "equal",
						value2: "si",
					},
				],
			},
		],
	);
	await withDatabase(async (pool) => {
		await createInventory(pool, demoCatalog());
		const now = new Date(DEMO_INSTANT);
		const auth = new ChannelAuth(randomBytes(32));
		const serve = reservationService(pool, auth, () => now);
		const commands: string[] = [];
		const say = chat(demoCatalog(), async (command, contact) => {
			commands.push(command.kind);
			const result = await serve(
				auth.sign({ channel: "sim:1.22", contact }, command, now),
			);
			if (result.kind !== "reservation") return result;
			const { requestKey: _, ...reservation } = result.reservation;
			return { kind: result.kind, reservation };
		});
		assert.match(await say(request, true, intent), /La última ola.*40,00/s);
		assert.match(await say("sí", false), /primera butaca/);
		assert.match(await say("B2", false), /segunda butaca/);
		assert.match(await say("B3", false), /Apartado de prueba.*B2 y B3.*40,00/s);
		assert.match(
			await say("¿Qué nos recomiendas?", false),
			/Apartado de prueba/,
		);
		assert.match(await say("pagar", false), /Pago simulado pendiente/);
		assert.match(
			await say("¿Qué nos recomiendas?", false),
			/Pago simulado pendiente/,
		);
		const ticket = await say("aprobar", false);
		assert.match(
			ticket,
			/confirmada.*B2 y B3.*40,00.*Comprobante ficticio DEMO-[a-f0-9-]{36}/s,
		);
		assert.deepEqual(say.calls, [request]);
		assert.deepEqual(commands, [
			"catalog",
			"catalog",
			"catalog",
			"hold",
			"status",
			"demo_pay",
			"status",
			"demo_approve",
		]);
	});
});

test("C26 · errores, expiración y resultados inválidos conservan la vía original", async () => {
	const edges = graph.edges.filter((edge) => edge.sourceId === "agent");
	assert.equal(graph.nodes.find((n) => n.id === "agent")?.type, "AI_TASK");
	const { command, state } = plan(informal, {}, "test");
	const fallback = reply(informal, state, command, {
		kind: "catalog",
		shows: demoCatalog(),
	}).text;
	for (const mark of ["other", "missing"] as const)
		assert.equal(
			await chat()(informal, true, intent, "success", mark),
			fallback,
		);
	for (const branch of ["failed", "expire", "success"]) {
		assert.deepEqual(
			edges.filter((e) => e.branch === branch).map((e) => e.targetId),
			[branch === "success" ? "validate" : "respond"],
		);
		if (branch !== "success")
			assert.equal(await chat()(informal, true, intent, branch), fallback);
	}
	for (const output of [
		undefined,
		{},
		intent.resumen,
		{ resumen: ["cartelera"] },
		{ ...intent, action: "pagar" },
		{ resumen: "dos entradas mañana después de las 25:00" },
		{ resumen: "dos entradas mañana para Película inventada" },
		{ resumen: "pagar" },
		{ resumen: `${intent.resumen}\naprobar` },
	])
		assert.equal(await chat()(informal, true, output), fallback);
});
