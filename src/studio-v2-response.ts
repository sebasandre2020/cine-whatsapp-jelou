import type { Command } from "./auth.ts";
import { plain } from "./preferences.ts";
import {
	type Attempt,
	checkout,
	orderKey,
	pendingText,
	review,
} from "./studio-checkout.ts";
import { booking, respond } from "./studio-v2-turn.ts";

declare const CINE_NATIVE: boolean;

declare const $message: { get(key: "text"): unknown };
declare const $memory: {
	getJson(
		key: string,
		fallback: object,
	): { state?: unknown; command?: Command; time?: string };
	setJson(key: string, value: unknown, seconds: number): void;
};
declare const $context: {
	get(key: string): string;
	set(key: string, value: string): void;
	getHttpResponse(key: string): { json(): unknown };
};

const session = $context.get("cineSesion");
if (!/^[a-f0-9]{64}$/.test(session)) throw new Error("Sesión incompleta.");
const memoryKey = `cineV2${session.slice(0, 24)}`;
const { state, command: saved, time } = $memory.getJson(memoryKey, {});
const text = $message.get("text");
const raw = $context.getHttpResponse("cineApi").json();
const result = raw && typeof raw === "object" && "data" in raw ? raw.data : raw;
let command = saved;
if (!command || !time || time !== $context.get("cineTiempo")) {
	// Un segundo turno del mismo apartado puede adelantarse a la respuesta
	// que ganó el permiso de emisión. Solo recuperar esa respuesta concreta.
	const original = CINE_NATIVE && JSON.parse($context.get("cineBody")).command;
	const current = (state as { active?: { reference: string } })?.active;
	if (
		original?.kind !== "demo_pay" ||
		current?.reference !== original.reference ||
		!checkout(session, original, result, Date.now())
	)
		throw new Error("El turno ya cambió.");
	command = { kind: "demo_pay", reference: original.reference };
}
const reply = respond(
	typeof text === "string" ? text : "",
	state,
	command,
	result,
);
$memory.setJson(memoryKey, { state: reply.state }, 3600);
$context.set("cineTexto", reply.text);

if (CINE_NATIVE) {
	$context.set("cineEmitir", "no");
	const now = Date.now();
	const started = checkout(session, command, result, now);
	const b =
		result &&
		typeof result === "object" &&
		"kind" in result &&
		result.kind === "reservation" &&
		"reservation" in result
			? booking(result.reservation)
			: undefined;
	const key = orderKey(b?.reference ?? "");
	const previous = (b ? $memory.getJson(key, {}) : {}) as Partial<Attempt>;
	const match =
		b && previous.session === session && previous.reference === b.reference;
	if (started && !match) {
		$memory.setJson(key, started, 86400);
		$memory.setJson("cinePagoNativo", {}, 600);
		$context.set("cineImporte", String(started.amount));
		$context.set("cineReferencia", started.reference);
		$context.set("cineConcepto", started.concept);
		$context.set("cineDetalle", started.detail);
		$context.set("cineTexto", review);
		$context.set("cineEmitir", "si");
	} else if (b?.state === "held" && command.kind === "demo_pay") {
		$context.set(
			"cineTexto",
			"Este apartado pertenece a la demo anterior. Escribe «cancelar», confirma con «sí» y vuelve a elegir para usar Mercado Pago. No se generó ninguna orden.",
		);
	} else if (b?.state === "pending") {
		const question = typeof text === "string" ? plain(text) : "";
		const reported =
			/\b(?:ya pague|me cobraron|me rechazaron|te llego|ya esta|se quedo cargando|volver a pagar|problema|no tengo entradas)\b/.test(
				question,
			);
		const remaining = Math.max(
			0,
			Math.floor((Date.parse(b.expiresAt) - now) / 1000),
		);
		const timer = /\b(?:tiempo|minutos|cuando vence|espera)\b/.test(question)
			? `Quedan ${Math.floor(remaining / 60)} min y ${remaining % 60} s. El plazo original se mantiene.\n`
			: "";
		$context.set(
			"cineTexto",
			reported
				? `El inventario aún indica pago pendiente. No vuelvas a pagar. Conserva la referencia ${b.reference} y consulta «mi reserva».`
				: timer + pendingText(match ? (previous as Attempt) : undefined, now),
		);
	} else if (b?.state === "expired" && (match || b.paymentReview)) {
		$context.set(
			"cineTexto",
			`Venció el apartado. Las butacas se liberaron. ${review} Referencia de revisión ${b.reference}.`,
		);
		if (match) {
			delete previous.url;
			$memory.setJson(key, { ...previous, review: true }, 86400);
		}
	} else if (match && (b?.state === "confirmed" || b?.state === "rejected")) {
		$memory.setJson(key, {}, 60);
	}
}
