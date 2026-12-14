import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";
import { z } from "@jelou/functions";
import { createMockContext, createMockRequest } from "@jelou/functions/testing";
import type { Command } from "../../../src/auth.ts";
import type { Result } from "../../../src/contracts.ts";
import endpoint, {
  databaseOptions,
  poolProvider,
  service,
} from "./servicio.ts";

const secret = () => randomBytes(32).toString("hex");
const env: Record<string, string> = {
  CINE_SIGNING_KEY: secret(),
  CINE_OWNER_KEY: secret(),
  CINE_ORIGIN: JSON.stringify([1, "sala", "demo"]),
  CINE_PG_HOST: "aws-0-us-west-2.pooler.supabase.com",
  CINE_PG_USER: "cine_app." + "a".repeat(20),
  CINE_PG_PASSWORD: secret(),
};
function buyer(id = 1, values = env) {
  return createMockContext({
    isHttp: true,
    company: { id: 1, name: "Cine" },
    bot: { channel: "whatsapp", id: "sala", name: "Cine" },
    user: { id },
    skillId: "demo",
    env: {
      get: (k) => values[k],
      has: (k) => Object.hasOwn(values, k),
      toObject: () => ({ ...values }),
    },
  });
}
let now = Date.now();
const clock = () => new Date(now);
function sign(
  id: number,
  parts: unknown[],
  time = String(now),
  channel = "whatsapp",
) {
  const data = JSON.stringify([
    "cine-v1",
    time,
    1,
    channel,
    "sala",
    id,
    "demo",
    ...parts,
  ]);
  return {
    "x-cine-time": time,
    "x-cine-signature": createHmac("sha256", env.CINE_SIGNING_KEY).update(data)
      .digest("hex"),
  };
}
const catalog = { command: { kind: "catalog" as const } };
const schema = z.toJSONSchema(endpoint.tool.input);
assert.deepEqual(schema.required, ["command"]);
assert.equal(schema.additionalProperties, false);
const variants = z.object({
  oneOf: z.array(z.object({
    properties: z.object({ kind: z.object({ const: z.string() }) }).loose(),
    required: z.array(z.string()),
    additionalProperties: z.literal(false),
  })),
}).parse(schema.properties?.command).oneOf;
const required: Record<string, string[]> = {
  catalog: ["kind"],
  hold: ["key", "kind", "seats", "showId"],
  status: ["kind"],
  change: ["kind", "reference"],
  cancel: ["kind", "reference"],
  demo_pay: ["kind", "reference"],
  demo_approve: ["kind", "reference"],
  demo_reject: ["kind", "reference"],
  demo_expire: ["kind", "reference"],
};
assert.deepEqual(
  variants.map((v) => v.properties.kind.const).sort(),
  Object.keys(required).sort(),
);
for (const variant of variants) {
  const kind = variant.properties.kind.const;
  assert.deepEqual(variant.required.sort(), required[kind], "required " + kind);
  assert.deepEqual(
    Object.keys(variant.properties).sort(),
    kind === "status" ? ["kind", "reference"] : required[kind],
  );
}
const unsigned = createMockRequest(catalog);
assert.deepEqual(await endpoint.handler(catalog, buyer(), unsigned), {
  kind: "unauthorized",
});
const hold = {
  kind: "hold" as const,
  showId: "F2",
  seats: ["B2", "B3"],
  key: "privada",
};
for (
  const raw of [{ ...catalog, user: 1 }, { command: { ...hold, amount: 1 } }, {
    command: { kind: "pay" },
  }]
) {
  assert.equal(endpoint.tool.input.safeParse(raw).success, false);
}
let calls = 0;
const blocked = service(() => {
  calls++;
  throw Error("detalle privado");
}, clock);
const signed = sign(1, ["catalog"]);
const marker = secret();
const simulator = buyer(1, { ...env, CINE_SIM_ORIGIN: "1.22" });
function signSim(parts: unknown[], time = String(now), user = marker) {
  return {
    "x-cine-session": user,
    "x-cine-time": time,
    "x-cine-signature": createHmac("sha256", env.CINE_SIGNING_KEY)
      .update(JSON.stringify(["cine-sim-v2", "1.22", user, time, ...parts]))
      .digest("hex"),
  };
}
const pay = { command: { kind: "demo_pay" as const, reference: "prueba" } };
const valid = signSim(["demo_pay", "prueba"]);
for (
  const headers of [
    sign(1, ["demo_pay", "prueba"]),
    signSim(["demo_approve", "prueba"]),
    signSim(["demo_pay", "otra"]),
    signSim(["demo_pay", "prueba"], String(now - 60000)),
    { ...valid, "x-cine-session": secret() },
  ]
) {
  assert.deepEqual(
    await blocked.handler(pay, simulator, createMockRequest(pay, { headers })),
    { kind: "unauthorized" },
  );
}
for (
  const ctx of [buyer(), {
    ...simulator,
    company: { ...simulator.company, id: 2 },
  }, { ...simulator, isHttp: false }]
) {
  assert.deepEqual(
    await blocked.handler(pay, ctx, createMockRequest(pay, { headers: valid })),
    { kind: "unauthorized" },
  );
}
assert.equal(calls, 0);
const invoke = (ctx = buyer(), headers = signed, method = "POST") =>
  blocked.handler(
    catalog,
    ctx,
    createMockRequest(catalog, { method, headers }),
  );
for (
  const ctx of [
    buyer(0),
    buyer(2),
    { ...buyer(), bot: { ...buyer().bot, channel: "web" } },
    buyer(1, { ...env, CINE_ORIGIN: JSON.stringify([1, "sala", "otro"]) }),
    { ...buyer(), skillId: "otra" },
    createMockContext({ ...buyer(), user: undefined }),
    { ...buyer(), isHttp: false },
    buyer(1, { ...env, CINE_SIGNING_KEY: "" }),
  ]
) {
  assert.deepEqual(await invoke(ctx), { kind: "unauthorized" });
}
const web = buyer();
web.bot.channel = "web";
assert.deepEqual(await invoke(web, sign(1, ["catalog"], String(now), "web")), {
  kind: "unauthorized",
});
for (const age of [-1, 60000]) {
  assert.deepEqual(
    await invoke(buyer(), sign(1, ["catalog"], String(now - age))),
    { kind: "unauthorized" },
  );
}
assert.deepEqual(await invoke(buyer(), signed, "PUT"), {
  kind: "unauthorized",
});
const original = sign(1, ["hold", "F2", hold.seats, hold.key]);
for (
  const modified of [{ seats: ["B2"] }, { showId: "F1" }, { key: "duplicada" }]
) {
  const body = { command: { ...hold, ...modified } };
  assert.deepEqual(
    await blocked.handler(
      body,
      buyer(),
      createMockRequest(body, { headers: original }),
    ),
    { kind: "unauthorized" },
  );
}
assert.deepEqual(
  await blocked.handler(
    { command: hold },
    buyer(),
    createMockRequest({ command: hold }, { headers: signed }),
  ),
  { kind: "unauthorized" },
);
for (
  const bad of [
    { CINE_PG_HOST: "localhost" },
    { CINE_PG_HOST: env.CINE_PG_HOST + ".invalid" },
    { CINE_PG_USER: "postgres" },
    { CINE_PG_PASSWORD: "" },
    { CINE_OWNER_KEY: env.CINE_SIGNING_KEY },
  ]
) {
  assert.deepEqual(await invoke(buyer(1, Object.assign({}, env, bad))), {
    kind: "unavailable",
  });
}
assert.equal(calls, 0);
assert.deepEqual(await invoke(), { kind: "unavailable" });
assert.equal(calls, 1);

const { port, password, ca, otherCa } = await new Response(Deno.stdin.readable)
  .json();
const options = databaseOptions(buyer().env);
assert.equal(options.port, 6543);
assert.deepEqual(options.ssl, {
  rejectUnauthorized: true,
  servername: env.CINE_PG_HOST,
});
assert.equal(options.connectionTimeoutMillis, 1500);
const local = {
  ...options,
  host: "127.0.0.1",
  port,
  password,
  user: "cine_app",
};
env.CINE_PG_CA = ca;
const tls = { ...databaseOptions(buyer().env).ssl, servername: "cine.test" };
assert.equal(tls.ca, ca);
// Una raíz pública distinta nunca firmó el certificado local efímero.
assert.match(otherCa, /BEGIN CERTIFICATE/);
assert.notEqual(otherCa, ca);
for (
  const ssl of [{ ...options.ssl, servername: "cine.test" }, {
    ...tls,
    ca: otherCa,
  }, {
    ...tls,
    servername: "otra.test",
  }]
) {
  // Partir de una conexión de confianza activa. Cambiar solo la CA o el DNS.
  const provider = poolProvider();
  const valid = provider({ ...local, ssl: tls });
  await valid.query("SELECT 1");
  const invalid = provider({ ...local, ssl });
  try {
    await assert.rejects(invalid.query("SELECT 1"), {
      code: ssl.servername === "cine.test"
        ? "UNABLE_TO_VERIFY_LEAF_SIGNATURE"
        : "ERR_TLS_CERT_ALTNAME_INVALID",
    });
  } finally {
    await invalid.end();
  }
}
const connect = poolProvider();
const pool = connect({ ...local, ssl: tls });
const demo = service((config) =>
  connect({
    ...config,
    host: local.host,
    port,
    password,
    user: local.user,
    ssl: { ...config.ssl, servername: "cine.test" },
  }), clock);
async function run(id: number, command: Command, args: unknown[]) {
  const raw = demo.tool.input.parse({ command });
  const request = createMockRequest(raw, {
    headers: sign(id, [command.kind, ...args]),
  });
  return await demo.handler(raw, buyer(id), request) as Result;
}
try {
  assert.equal(
    (await pool.query("SELECT ssl FROM pg_stat_ssl WHERE pid=pg_backend_pid()"))
      .rows[0].ssl,
    true,
  );
  const list = await run(1, catalog.command, []);
  assert.ok(list.kind === "catalog" && list.shows.length === 5);
  assert.equal(
    connect({ ...local, ssl: tls }),
    pool,
    "Se debe reutilizar la conexión local",
  );
  const reserve = (id: number) =>
    run(id, hold, ["F2", ["B2", "B3"], "privada"]);
  const dbTime = async () =>
    (await pool.query("SELECT clock_timestamp() AS t")).rows[0].t.getTime();
  const before = await dbTime();
  const both = await Promise.all([reserve(1), reserve(2)]);
  const after = await dbTime();
  const id = both[0].kind === "reservation" ? 1 : 2;
  const result = both[id - 1];
  assert.equal(both[2 - id].kind, "conflict");
  assert.ok(result.kind === "reservation");
  const { reference, seats, amountMinor, expiresAt } = result.reservation;
  assert.deepEqual(seats, ["B2", "B3"]);
  assert.equal(amountMinor, 4000);
  const creationTime = Date.parse(expiresAt) - 600000;
  assert.ok(creationTime >= before && creationTime <= after);
  assert.ok(!("requestKey" in result.reservation));
  now += 1000;
  assert.deepEqual(await reserve(id), result);
  for (const kind of ["status", "change", "cancel"] as const) {
    assert.deepEqual(await run(3 - id, { kind, reference }, [reference]), {
      kind: "not_found",
    });
  }
  assert.deepEqual(await run(id, { kind: "status" }, [null]), result);
  const changed = await run(id, { kind: "change", reference }, [reference]);
  assert.ok(
    changed.kind === "reservation" && changed.reservation.state === "changed",
  );
  const next = await run(id, { ...hold, key: "nueva" }, [
    "F2",
    hold.seats,
    "nueva",
  ]);
  assert.ok(next.kind === "reservation");
  const ref = next.reservation.reference;
  const cancelled = await run(id, { kind: "cancel", reference: ref }, [ref]);
  assert.ok(
    cancelled.kind === "reservation" &&
      cancelled.reservation.state === "cancelled",
  );
  const testSim = async (
    command: Command,
    fields: unknown[],
    session = marker,
  ) => {
    const raw = demo.tool.input.parse({ command });
    const headers = signSim([command.kind, ...fields], String(now), session);
    return await demo.handler(
      raw,
      buyer(1, { ...env, CINE_SIM_ORIGIN: "1.22" }),
      createMockRequest(raw, { headers }),
    ) as Result;
  };
  const nativeHold = { ...hold, key: "mp_" + secret() };
  const first = await testSim(nativeHold, [
    nativeHold.showId,
    nativeHold.seats,
    nativeHold.key,
  ]);
  assert.ok(first.kind === "reservation" && first.reservation.state === "held");
  const referenceSim = first.reservation.reference;
  const act = (kind: "demo_pay" | "demo_approve", session = marker) =>
    testSim({ kind, reference: referenceSim }, [referenceSim], session);
  const pending = await act("demo_pay");
  assert.ok(
    pending.kind === "reservation" && pending.reservation.state === "pending",
  );
  assert.equal(pending.paymentStarted, true);
  assert.ok(!("requestKey" in pending.reservation));
  const retry = { kind: "reservation", reservation: pending.reservation };
  assert.deepEqual(await act("demo_pay"), retry);
  assert.deepEqual(await testSim({ kind: "status" }, [null]), retry);
  assert.deepEqual(await act("demo_approve", secret()), { kind: "not_found" });
  const done = await act("demo_approve");
  assert.ok(
    done.kind === "reservation" && done.reservation.state === "confirmed",
  );
  assert.equal(done.reservation.receipt, "DEMO-" + referenceSim);
  assert.ok(!("requestKey" in done.reservation));
  assert.deepEqual(await act("demo_approve"), done);
  console.log(
    JSON.stringify({ tls: true, shows: list.shows.length, winners: 1 }),
  );
} finally {
  await pool.end();
}
