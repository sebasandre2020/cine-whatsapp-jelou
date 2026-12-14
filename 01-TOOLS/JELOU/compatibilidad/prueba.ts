import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { createMockContext, createMockRequest } from "@jelou/functions/testing";
import { Pool } from "pg";
import { ChannelAuth, type Command } from "../../../src/auth.ts";
import { transaction } from "../../../src/inventory.ts";
import { reservationService } from "../../../src/reservations.ts";
import diagnostic, { identity, probe } from "./index.ts";

function buyer(id: number, bot = "sala", company = 1) {
  return createMockContext({
    company: { id: company, name: "Cine" },
    bot: { id: bot, name: "Sala", channel: "whatsapp" },
    user: { id },
    requestId: crypto.randomUUID(),
  });
}

const first = identity(buyer(1));
assert.ok(first, "El contexto de prueba debe identificar al titular");
assert.deepEqual(first, identity(buyer(1)));
for (const other of [buyer(2), buyer(1, "otra"), buyer(1, "sala", 2)]) {
  assert.notDeepEqual(first, identity(other));
}
const web = buyer(1);
web.bot.channel = "web";
assert.notDeepEqual(first, identity(web));
for (
  const invalid of [
    buyer(0),
    buyer(1.5),
    buyer(Number.MAX_SAFE_INTEGER + 1),
    buyer(1, "sala", 0),
    buyer(1, ""),
    buyer(1, " "),
    buyer(1, "x".repeat(129)),
    buyer(1, "sala\nlocal"),
    createMockContext({ user: undefined }),
  ]
) {
  assert.equal(identity(invalid), null);
}
const request = createMockRequest({});
assert.equal(diagnostic.tool.input.safeParse({ user: 1 }).success, false);
assert.deepEqual(await diagnostic.handler({}, buyer(1), request), {
  context: true,
  driver: true,
  available: null,
});
const rejected = probe(() => assert.fail("Leyó sin titular"));
assert.deepEqual(await rejected.handler({}, buyer(0), request), {
  context: false,
  driver: true,
  available: null,
});
const read = probe((actor) => {
  assert.deepEqual(actor, first);
  return Promise.resolve(true);
});
assert.deepEqual(await read.handler({}, buyer(1), request), {
  context: true,
  driver: true,
  available: true,
});

const { port, password } = await new Response(Deno.stdin.readable).json();
assert.ok(Number.isInteger(port) && port > 0 && port <= 65535);
assert.ok(typeof password === "string" && /^[a-f0-9]{64}$/.test(password));
const pool = new Pool({
  host: "127.0.0.1",
  port,
  user: "cine_test",
  database: "postgres",
  password,
  ssl: false,
  max: 10,
  connectionTimeoutMillis: 2000,
});
try {
  const auth = new ChannelAuth(randomBytes(32));
  const service = reservationService(pool, auth);
  // Un fallo tras una escritura debe deshacerla, aunque se reutilice la conexión.
  const interrupted = new Error("Interrupción de prueba");
  await assert.rejects(
    transaction(pool, async (db) => {
      const deleted = await db.query(
        "DELETE FROM seats WHERE show_id='F2' AND code='B3'",
      );
      assert.equal(deleted.rowCount, 1);
      throw interrupted;
    }),
    (error) => error === interrupted,
  );
  const before = await pool.query(
    "SELECT code FROM seats WHERE show_id='F2' AND code='B3'",
  );
  assert.equal(before.rowCount, 1);
  const run = (ctx: ReturnType<typeof buyer>, command: Command) => {
    const actor = identity(ctx);
    assert.ok(actor);
    return service(auth.sign(actor, command, new Date()));
  };
  const hold = (seats: string[]): Command => ({
    kind: "hold",
    showId: "F2",
    seats,
    key: "una",
  });
  const observe = async (count: number) => {
    for (let i = 0; i < 100; i++) {
      const locks = await pool.query(
        `SELECT pid FROM pg_stat_activity WHERE datname=current_database()
         AND wait_event_type='Lock' AND cardinality(pg_blocking_pids(pid))>0`,
      );
      if (locks.rows.length === count) return locks.rows.length;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    assert.fail("No se observó la disputa por B2");
  };
  // Mantener la fila ocupada hasta ver las dos solicitudes en la cola de PostgreSQL.
  const blocker = await pool.connect();
  const single = hold(["B2"]);
  let one, pair, waiters;
  try {
    await blocker.query("BEGIN");
    await blocker.query(
      "SELECT code FROM seats WHERE show_id='F2' AND code='B2' FOR UPDATE",
    );
    one = run(buyer(1), single);
    await observe(1);
    pair = run(buyer(2), hold(["B2", "B3"]));
    waiters = await observe(2);
  } finally {
    await blocker.query("ROLLBACK");
    blocker.release();
  }
  const [original, loser] = await Promise.all([one, pair]);
  assert.equal(original.kind, "reservation");
  assert.equal(loser.kind, "conflict");
  const { reference } = original.reservation;
  assert.deepEqual(await run(buyer(1), single), original);
  const after = await run(buyer(3), { kind: "catalog" });
  assert.ok(after.kind === "catalog");
  const seats = after.shows.find((s) => s.id === "F2")?.freeSeats;
  assert.ok(seats && !seats.includes("B2"));
  assert.ok(seats.includes("B3"));
  assert.deepEqual(loser.freeSeats, seats);
  for (
    const other of [
      buyer(2),
      buyer(1, "otra"),
      buyer(1, "sala", 2),
    ]
  ) {
    for (const kind of ["status", "cancel"] as const) {
      assert.deepEqual(await run(other, { kind, reference }), {
        kind: "not_found",
      });
    }
  }
  assert.deepEqual(await run(buyer(1), { kind: "status" }), original);
  const cancel = await run(buyer(1), { kind: "cancel", reference });
  assert.ok(
    cancel.kind === "reservation" && cancel.reservation.state === "cancelled",
  );

  const clients = new Set<string>();
  const active = new Set<string>();
  let peak = 0;
  let reads = 0;
  // El servicio toma una conexión por consulta de cartelera durante esta medición.
  pool.on("acquire", () => reads++);
  const fn = probe(async (actor) => {
    clients.add(actor.contact);
    active.add(actor.contact);
    peak = Math.max(peak, active.size);
    const result = await service(
      auth.sign(actor, { kind: "catalog" }, new Date()),
    );
    active.delete(actor.contact);
    return result.kind === "catalog" && result.shows.length === 5 &&
      result.shows.every((s) => s.freeSeats.length === 8);
  });
  const times: number[] = [];
  let errors = 0;
  await Promise.all(Array.from({ length: 10 }, async (_, i) => {
    for (let j = 0; j < 10; j++) {
      const start = performance.now();
      const ctx = buyer(i + 1);
      const result = await fn.handler(
        fn.tool.input.parse({}),
        ctx,
        createMockRequest({}),
      );
      times.push(performance.now() - start);
      if (!("available" in result) || result.available !== true) errors++;
    }
  }));
  times.sort((a, b) => a - b);
  console.log(
    JSON.stringify({
      deno: Deno.version.deno,
      waiters,
      clients: clients.size,
      peak,
      reads,
      requests: times.length,
      errors,
      p95ms: times[Math.ceil(times.length * 0.95) - 1],
    }),
  );
} finally {
  await pool.end();
}
