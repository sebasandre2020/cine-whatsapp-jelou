import { Buffer } from "node:buffer";
import { createHmac, timingSafeEqual } from "node:crypto";
import { type Context, define, z } from "@jelou/functions";
import { Pool } from "pg";
import { ChannelAuth, type Command, commandValid } from "../../../src/auth.ts";
import { reservationService } from "../../../src/reservations.ts";
import { identity } from "./identidad.ts";

const id = z.string().min(1).max(128);
const commandSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("catalog") }),
  z.strictObject({
    kind: z.literal("hold"),
    showId: id,
    seats: z.array(z.string().min(1).max(16)).max(8),
    key: id,
  }),
  z.strictObject({ kind: z.literal("status"), reference: id.optional() }),
  z.strictObject({ kind: z.literal("change"), reference: id }),
  z.strictObject({ kind: z.literal("cancel"), reference: id }),
  z.strictObject({ kind: z.literal("demo_pay"), reference: id }),
  z.strictObject({ kind: z.literal("demo_approve"), reference: id }),
  z.strictObject({ kind: z.literal("demo_reject"), reference: id }),
  z.strictObject({ kind: z.literal("demo_expire"), reference: id }),
]).refine(commandValid);
const input = z.strictObject({ command: commandSchema });
const key = /^[a-f0-9]{64}$/;

// Firma la operación y el contexto juntos, con un orden independiente de las claves JSON.
function trusted(ctx: Context, request: Request, command: Command, now: Date) {
  const { company, bot, skillId, user, env } = ctx;
  const secret = env.get("CINE_SIGNING_KEY") ?? "";
  const time = request.headers.get("x-cine-time") ?? "";
  const signature = request.headers.get("x-cine-signature") ?? "";
  const age = now.getTime() - Number(time);
  if (
    !ctx.isHttp || request.method !== "POST" ||
    !key.test(secret) || !key.test(signature) || !/^\d{13}$/.test(time) ||
    !(age >= 0 && age < 60000)
  ) return null;
  const args = command.kind === "hold"
    ? [command.showId, command.seats, command.key]
    : command.kind === "catalog"
    ? []
    : [command.reference ?? null];
  // El tester HTTP solo aporta la compañía. Studio firma el seudónimo y la
  // operación completa bajo un dominio independiente del canal físico.
  if (request.headers.has("x-cine-session")) {
    const session = request.headers.get("x-cine-session") ?? "";
    const origin = env.get("CINE_SIM_ORIGIN") ?? "";
    if (
      !key.test(session) || !/^[1-9]\d*\.[1-9]\d*$/.test(origin) ||
      origin.split(".")[0] !== String(company?.id)
    ) return null;
    const data = JSON.stringify([
      "cine-sim-v2",
      origin,
      session,
      time,
      command.kind,
      ...args,
    ]);
    const mac = createHmac("sha256", secret).update(data).digest();
    return timingSafeEqual(mac, Buffer.from(signature, "hex"))
      ? { channel: "sim:" + origin, contact: session }
      : null;
  }
  const actor = identity(ctx);
  if (
    !actor || command.kind.startsWith("demo_") ||
    bot.channel !== "whatsapp" || typeof skillId !== "string" ||
    !skillId.trim() ||
    env.get("CINE_ORIGIN") !== JSON.stringify([company.id, bot.id, skillId])
  ) return null;
  const message = JSON.stringify([
    "cine-v1",
    time,
    company.id,
    bot.channel,
    bot.id,
    user.id,
    skillId,
    command.kind,
    ...args,
  ]);
  const mac = createHmac("sha256", secret).update(message).digest();
  return timingSafeEqual(mac, Buffer.from(signature, "hex")) ? actor : null;
}

export function databaseOptions(env: Context["env"]) {
  const host = env.get("CINE_PG_HOST") ?? "";
  const user = env.get("CINE_PG_USER") ?? "";
  const password = env.get("CINE_PG_PASSWORD");
  const ca = env.get("CINE_PG_CA");
  if (
    !/^aws-\d+-us-west-2\.pooler\.supabase\.com$/.test(host) ||
    !/^cine_app\.[a-z0-9]{20}$/.test(user) || !password?.trim()
  ) {
    throw new Error("Falta configurar el acceso al inventario");
  }
  return {
    host,
    port: 6543,
    user,
    password,
    database: "postgres",
    ssl: { rejectUnauthorized: true, servername: host, ...(ca ? { ca } : {}) },
    max: 3,
    idleTimeoutMillis: 10000,
    connectionTimeoutMillis: 1500,
  };
}

type Options = ReturnType<typeof databaseOptions>;
export function poolProvider() {
  let current: Pool | undefined;
  return (options: Options) => {
    const ssl = current?.options.ssl;
    if (
      current && !current.ending && typeof ssl === "object" &&
      ssl.ca === options.ssl.ca && ssl.servername === options.ssl.servername &&
      current.options.host === options.host &&
      current.options.port === options.port &&
      current.options.database === options.database &&
      current.options.user === options.user &&
      current.options.password === options.password
    ) return current;
    if (current && !current.ending) void current.end().catch(() => {});
    current = new Pool(options);
    // pg retira la conexión inactiva dañada. Nunca volcar el error del controlador.
    current.on("error", () => {});
    return current;
  };
}

export function service(
  connect: (options: Options) => Pool = poolProvider(),
  clock = () => new Date(),
) {
  return define({
    name: "cine-reservas-demo",
    description: "Consulta y gestiona apartados de cine de prueba.",
    input,
    config: { auth: "token", methods: ["POST"], mcp: false, timeout: 8000 },
    async handler(raw, ctx, request) {
      try {
        const parsed = input.safeParse(raw);
        if (!parsed.success) return { kind: "invalid" };
        const { command } = parsed.data;
        const now = clock();
        const actor = trusted(ctx, request, command, now);
        if (!actor) return { kind: "unauthorized" };
        const ownerKey = ctx.env.get("CINE_OWNER_KEY") ?? "";
        if (
          !key.test(ownerKey) || ownerKey === ctx.env.get("CINE_SIGNING_KEY")
        ) return { kind: "unavailable" };
        const auth = new ChannelAuth(Buffer.from(ownerKey, "hex"));
        const run = reservationService(
          connect(databaseOptions(ctx.env)),
          auth,
          clock,
          "supabase",
          true,
        );
        const result = await run(auth.sign(actor, command, now));
        if (result.kind !== "reservation") return result;
        const { requestKey: _private, ...reservation } = result.reservation;
        return {
          kind: result.kind,
          reservation,
          ...(result.paymentStarted && { paymentStarted: true as const }),
        };
      } catch {
        return { kind: "unavailable" };
      }
    },
  });
}
export default service();
