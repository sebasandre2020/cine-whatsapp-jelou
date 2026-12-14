import type { Command } from "./auth.ts";
import { movieShow } from "./films.ts";
import { showDetails } from "./messages.ts";
import { booking } from "./studio-v2-turn.ts";

export type Attempt = {
	session: string;
	reference: string;
	amount: number;
	concept: string;
	detail: string;
	deadline: number;
	order?: string;
	external?: string;
	url?: string;
	review?: boolean;
	operation?: string;
	outcome?: "approved" | "rejected";
	demo?: { digest: string; sent: number };
};
export type Branch = "sent" | "pending" | "failed" | "approved" | "error";
type Event = { attempt?: Attempt; command?: Command };
const object = (v: unknown): v is Record<string, unknown> =>
	!!v && typeof v === "object" && !Array.isArray(v);
export const orderKey = (reference: string) =>
	`cineOrden${reference.replaceAll("-", "")}`;

// Probar muestra la salida successPayment. La variable nativa puede contener
// la salida, su value o el resultado interno. No buscar campos recursivamente.
function linkResponse(raw: unknown) {
	if (!object(raw) || "chat_payment" in raw || "payment" in raw) return;
	let value = raw;
	if ("value" in raw) {
		if (
			raw.name !== "successPayment" ||
			raw.type !== "SUCCESS" ||
			raw.state !== true ||
			"paymentLinkResponse" in raw ||
			"gateway_response" in raw ||
			!object(raw.value)
		)
			return;
		value = raw.value;
	}
	if (
		"chat_payment" in value ||
		"payment" in value ||
		"value" in value ||
		"name" in value ||
		"type" in value ||
		"state" in value
	)
		return;
	if ("paymentLinkResponse" in value) {
		if ("gateway_response" in value || !object(value.paymentLinkResponse))
			return;
		value = value.paymentLinkResponse;
	}
	if (
		object(value.gateway_response) &&
		object(value.gateway_response.metadata) &&
		!(
			"payment" in value ||
			"chat_payment" in value ||
			"paymentLinkResponse" in value ||
			"value" in value
		)
	)
		return {
			payment: value,
			gateway: value.gateway_response,
			meta: value.gateway_response.metadata,
		};
}
export function eventReference(raw: unknown) {
	const chat = object(raw) && raw.chat_payment;
	const meta = object(chat) ? chat.metadata : linkResponse(raw)?.meta;
	const concept = object(meta) && meta.concept;
	return typeof concept === "string"
		? /^Cine DEMO ([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})$/.exec(
				concept,
			)?.[1]
		: undefined;
}
const identifier = (v: unknown) =>
	typeof v === "string" && /^[\w.-]{1,128}$/.test(v)
		? v
		: typeof v === "number" && Number.isSafeInteger(v) && v > 0
			? String(v)
			: "";
export const safeUrl = (s: unknown): s is string =>
	typeof s === "string" &&
	s.length <= 2000 &&
	/^https:\/\/chat-payments\.jelou\.ai\/[\w/-]*\?payment_url=[a-zA-Z0-9_=./+%-]+$/.test(
		s,
	);

export function checkout(
	session: string,
	cmd: Command,
	result: unknown,
	now: number,
): Attempt | undefined {
	if (
		cmd.kind !== "demo_pay" ||
		!object(result) ||
		result.kind !== "reservation" ||
		result.paymentStarted !== true
	)
		return;
	const b = booking(result.reservation);
	if (
		!b ||
		b.reference !== cmd.reference ||
		b.state !== "pending" ||
		!(Date.parse(b.expiresAt) > now)
	)
		return;
	const movie = movieShow(b.showId);
	if (
		!movie ||
		b.amountMinor !== movie.unitPriceMinor * b.seats.length ||
		!b.seats.every((code) => movie.freeSeats.includes(code))
	)
		return;
	const amount = b.amountMinor / 100;
	const hour = new Intl.DateTimeFormat("en-GB", {
		timeZone: "America/Lima",
		hour: "2-digit",
		minute: "2-digit",
		hourCycle: "h23",
	}).format(new Date(b.expiresAt));
	return {
		session,
		reference: b.reference,
		amount,
		deadline: Date.parse(b.expiresAt),
		concept: `Cine DEMO ${b.reference}`,
		detail:
			showDetails(movie).replaceAll("*", "") +
			" · Butacas " +
			b.seats.join(" y ") +
			" · Total S/ " +
			amount.toFixed(2).replace(".", ",") +
			". Apartado hasta las " +
			hour +
			" de Lima. No pagues después, aunque el botón siga visible.",
	};
}

export const review =
	"Pago de prueba en revisión. No vuelvas a pagar. Consulta «mi reserva».";
export function pendingText(a: Attempt | undefined, now: number) {
	if (!a || a.review || a.deadline <= now || !safeUrl(a.url))
		return a ? `${review} Referencia de revisión ${a.reference}.` : review;
	return (
		"*Demo sin cargos*\n" +
		a.detail +
		"\nAbre Mercado Pago en modo de prueba\n" +
		a.url +
		"\nUsa solo datos de prueba. La reserva está pendiente. Escribe «mi reserva» para consultar."
	);
}

type Sign = (message: string) => string;
const identity = [
	"environment",
	"country",
	"provider",
	"currency",
	"origin",
	"concept",
	"user_id",
	"execution_id",
	"email",
];

// La orden del nodo DEMO contiene una cuenta de pruebas y la preferencia
// del vendedor. Solo se conserva una firma de su relación con este intento.
function fingerprint(
	a: Attempt,
	meta: Record<string, unknown>,
	seller: unknown,
	sign: Sign,
) {
	if (
		!identifier(seller) ||
		!identifier(meta.user_id) ||
		!identifier(meta.execution_id) ||
		!identifier(meta.workflow_webhook_id) ||
		typeof meta.email !== "string" ||
		!/^test_user_\d+@testuser\.com$/.test(meta.email) ||
		meta.origin !== "CHAT_LINK" ||
		meta.provider !== "MERCADOPAGO" ||
		meta.currency !== "PEN" ||
		meta.environment !== "DEMO" ||
		meta.country !== "PE" ||
		meta.concept !== a.concept
	)
		return;
	return sign(
		JSON.stringify([
			"cine-test-v2",
			a.session,
			a.reference,
			a.amount,
			a.deadline,
			identifier(seller),
			meta.workflow_webhook_id,
			meta.order_id,
			meta.order_reference_id,
			...identity.map((k) => meta[k]),
		]),
	);
}

// En Probar, el simulador de la pasarela también puede marcar live_mode.
// Esta excepción es exclusiva de la demo y no acredita dinero ni entradas reales.
function linkedSimulation(a: Attempt, raw: unknown, now: number, sign: Sign) {
	const result = linkResponse(raw);
	if (!result || !a.demo || !object(raw)) return false;
	const { payment, gateway: g, meta } = result;
	const envelope = object(raw.value) ? raw.value : raw;
	const copy = payment.metadata;
	const approved =
		typeof g.date_approved === "string" ? Date.parse(g.date_approved) : NaN;
	return (
		(!("paymentLinkResponse" in envelope) ||
			envelope.executionId === meta.execution_id) &&
		object(copy) &&
		identity.every((k) => copy[k] === meta[k]) &&
		["order_id", "order_reference_id", "workflow_webhook_id"].every(
			(k) => !(k in copy) || copy[k] === meta[k],
		) &&
		meta.order_reference_id === a.external &&
		typeof g.statement_descriptor === "string" &&
		g.statement_descriptor.toLowerCase() === "mercadopago*fake" &&
		object(g.payer) &&
		g.payer.email === meta.email &&
		typeof g.collector_id === "number" &&
		object(g.api_response) &&
		g.api_response.status === 200 &&
		g.status_detail === "accredited" &&
		g.transaction_amount_refunded === 0 &&
		g.transaction_amount === a.amount &&
		g.currency_id === "PEN" &&
		g.external_reference === a.external &&
		approved >= a.demo.sent &&
		approved <= now &&
		approved < a.deadline &&
		fingerprint(a, meta, g.collector_id, sign) === a.demo.digest
	);
}

// Solo se llama desde la rama fija de aprobación. En una reanudación,
// la memoria nativa puede contener aún el enlace inicial. Nunca sustituir
// una respuesta contradictoria por los datos de otro evento.
export function approvalInput(
	raw: unknown,
	resume: unknown,
	a: Attempt,
	sign: Sign,
	now: number,
) {
	if (!a.demo || !object(raw)) return raw;
	if (Object.keys(raw).length) {
		const chat = raw.chat_payment;
		if (
			"payment" in raw ||
			"value" in raw ||
			"gateway_response" in raw ||
			"paymentLinkResponse" in raw ||
			raw.status !== "success" ||
			!object(chat) ||
			chat.amount !== a.amount ||
			chat.currency !== "PEN" ||
			chat.provider !== "MERCADOPAGO" ||
			!a.url ||
			chat.payment_link_url !== a.url ||
			!object(chat.metadata) ||
			identifier(chat.metadata.order_id) !== a.order ||
			chat.metadata.order_reference_id !== a.external ||
			fingerprint(a, chat.metadata, merchant(a.url), sign) !== a.demo.digest
		)
			return raw;
	}
	let event = resume;
	if (typeof resume === "string") {
		try {
			event = JSON.parse(resume);
		} catch {
			return raw;
		}
	}
	if (
		!object(event) ||
		event.type !== "HTTP_REQUEST" ||
		event.mode !== "resume" ||
		event.method !== "POST" ||
		event.isNewExecution !== false ||
		!object(event.data) ||
		!event.executionId ||
		event.data.executionId !== event.executionId ||
		!object(event.data.paymentLinkResponse) ||
		!linkedSimulation(a, event.data, now, sign)
	)
		return raw;
	return event.data;
}
const merchant = (url: string) => /(?:%3F|%26)pref_id%3D(\d+)-/i.exec(url)?.[1];

function capturedOperation(
	attempt: Attempt,
	raw: unknown,
	now: number,
	sign?: Sign,
) {
	const result = linkResponse(raw);
	if (!result || !attempt.order || !attempt.external) return;
	const { payment, gateway, meta } = result;
	if (
		payment.status !== "success" ||
		("live_mode" in payment && payment.live_mode !== false) ||
		typeof payment.order_id !== "number" ||
		identifier(payment.order_id) !== attempt.order ||
		payment.order_reference_id !== attempt.external ||
		payment.amount !== attempt.amount ||
		payment.currency !== "PEN" ||
		payment.provider !== "MERCADOPAGO" ||
		typeof gateway.id !== "number" ||
		gateway.status !== "approved" ||
		gateway.captured !== true ||
		!Array.isArray(gateway.refunds) ||
		gateway.refunds.length !== 0 ||
		("transaction_amount_refunded" in gateway &&
			gateway.transaction_amount_refunded !== 0) ||
		("order_reference_id" in meta &&
			meta.order_reference_id !== attempt.external) ||
		(attempt.demo
			? typeof gateway.live_mode !== "boolean" ||
				!sign ||
				!linkedSimulation(attempt, raw, now, sign)
			: "live_mode" in gateway && gateway.live_mode !== false) ||
		("currency_id" in gateway && gateway.currency_id !== "PEN") ||
		("transaction_amount" in gateway &&
			gateway.transaction_amount !== attempt.amount) ||
		("external_reference" in gateway &&
			gateway.external_reference !== attempt.external) ||
		meta.origin !== "CHAT_LINK" ||
		meta.environment !== "DEMO" ||
		meta.country !== "PE" ||
		meta.currency !== "PEN" ||
		meta.provider !== "MERCADOPAGO" ||
		meta.concept !== attempt.concept ||
		meta.order_id !== payment.order_id
	)
		return;
	return identifier(gateway.id);
}

// El origen de branch es una conexión fija del nodo nativo. Ningún mensaje de chat llega aquí.
export function output(
	branch: Branch,
	session: string,
	attempt: Attempt | undefined,
	raw: unknown,
	now: number,
	sign?: Sign,
): Event {
	if (!attempt || attempt.session !== session) return {};
	const uncertain = () => {
		const copy = { ...attempt, review: true };
		delete copy.url;
		return { attempt: copy };
	};
	if (branch === "error" || !object(raw) || attempt.operation)
		return uncertain();
	const settle = (operation: string) => {
		const recorded = uncertain();
		recorded.attempt.operation = operation;
		recorded.attempt.outcome = branch === "approved" ? "approved" : "rejected";
		if (!(attempt.deadline > now)) return recorded;
		const command: Command = {
			kind: branch === "approved" ? "demo_approve" : "demo_reject",
			reference: attempt.reference,
		};
		return { ...recorded, command };
	};
	if (
		"value" in raw ||
		"paymentLinkResponse" in raw ||
		"gateway_response" in raw
	) {
		const id =
			branch === "approved" && capturedOperation(attempt, raw, now, sign);
		return id ? settle(id) : uncertain();
	}
	const chat = raw.chat_payment;
	if (
		!object(chat) ||
		chat.currency !== "PEN" ||
		chat.provider !== "MERCADOPAGO" ||
		chat.amount !== attempt.amount
	)
		return uncertain();
	const meta = chat.metadata;
	if (
		!object(meta) ||
		meta.environment !== "DEMO" ||
		meta.country !== "PE" ||
		meta.concept !== attempt.concept
	)
		return uncertain();
	const order = identifier(meta.order_id),
		external = identifier(meta.order_reference_id);
	if (!order || !external) return uncertain();
	if (branch === "sent") {
		if (attempt.deadline <= now) return uncertain();
		if (
			attempt.order === order &&
			attempt.external === external &&
			attempt.url === chat.payment_link_url &&
			safeUrl(attempt.url)
		)
			return { attempt };
		if (attempt.order || attempt.review || !safeUrl(chat.payment_link_url))
			return uncertain();
		const sent = { ...attempt, url: chat.payment_link_url, order, external };
		const digest =
			sign &&
			raw.status === "success" &&
			fingerprint(sent, meta, merchant(sent.url), sign);
		if (digest) sent.demo = { digest, sent: now };
		return { attempt: sent };
	}
	if (attempt.order !== order || attempt.external !== external)
		return uncertain();
	if (branch === "pending") return uncertain();
	// Una orden vinculada al simulador no debe poder degradarse al formato anterior.
	if (attempt.demo && branch === "approved") return uncertain();
	// Ante formatos desconocidos esperar revisión. El éxito de crear el enlace no es una operación aprobada.
	const p = raw.payment;
	if (
		!object(p) ||
		!identifier(p.id) ||
		p.live_mode !== false ||
		p.currency_id !== "PEN" ||
		p.transaction_amount !== attempt.amount ||
		p.external_reference !== external ||
		!(
			(branch === "approved" && p.status === "approved") ||
			(branch === "failed" && p.status === "rejected")
		)
	)
		return uncertain();
	return settle(identifier(p.id));
}
