import { prepare } from "./studio-v2-turn.ts";

// Esbuild fija el origen y el nombre de la clave. Solo Studio conoce su valor.
declare const ORIGIN: string;
declare const CINE_NATIVE: boolean;
declare const SIGN_NAME: string;
declare const $user: { get(key: "id"): unknown };
declare const $secret: { get(name: string): Promise<string> };
declare const $utils: {
	crypto: {
		createHmac(
			algorithm: string,
			key: string,
		): { update(value: string): { digest(format: "hex"): string } };
	};
};
declare const $message: { get(key: "text"): unknown };
declare const $memory: {
	getJson(key: string, fallback: object): { state?: unknown };
	setJson(key: string, value: unknown, seconds: number): void;
};
declare const $context: { set(key: string, value: string): void };

const id = $user.get("id");
if (
	typeof id !== "string" ||
	!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id)
)
	throw new Error("Se requiere una sesión de simulación.");
const secret = await $secret.get(SIGN_NAME);
if (typeof secret !== "string" || !/^[a-f0-9]{64}$/.test(secret))
	throw new Error("Simulación sin configurar.");
const hmac = (message: string) =>
	$utils.crypto.createHmac("sha256", secret).update(message).digest("hex");
const session = hmac(`cine-session-v2:${ORIGIN}:${id}`);
const time = String(Date.now());
const memoryKey = `cineV2${session.slice(0, 24)}`;
const previous = $memory.getJson(memoryKey, {});
const text = $message.get("text");
const { command, state } = prepare(
	typeof text === "string" ? text : "",
	previous.state,
	(CINE_NATIVE ? "mp_" : "") + hmac(`cine-hold-v2:${session}:${time}`),
	!CINE_NATIVE,
);
const args =
	command.kind === "hold"
		? [command.showId, command.seats, command.key]
		: command.kind === "catalog"
			? []
			: [command.reference ?? null];
const signature = hmac(
	JSON.stringify(["cine-sim-v2", ORIGIN, session, time, command.kind, ...args]),
);
// Conservar la clave de un intento antes del envío, por si se pierde su respuesta.
$memory.setJson(memoryKey, { state, command, time }, 3600);
$context.set("cineSesion", session);
$context.set("cineTiempo", time);
$context.set("cineFirma", signature);
$context.set("cineBody", JSON.stringify({ command }));
