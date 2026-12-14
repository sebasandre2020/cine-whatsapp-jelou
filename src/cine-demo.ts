import { type Show, validDay } from "./catalog.ts";
import { DEMO_INSTANT, demoCatalog } from "./fixture.ts";
import { reservationMessage, showDetails } from "./messages.ts";
import { plain } from "./preferences.ts";
import { pendingClock } from "./schedule.ts";
import { type Session, textTurn } from "./triage.ts";

type Picked = { showId: string; quantity: number; seats: string[] };
type Booking = Picked & {
	stage: "held" | "payment" | "confirmed";
	until: number;
	release?: true;
};
type State =
	| { stage: "search"; session: Session }
	| (Picked & { stage: "choose" })
	| Booking;

const catalog = demoCatalog();
const movieTime = new Date(DEMO_INSTANT);
const clock = new Intl.DateTimeFormat("en-GB", {
	timeZone: "America/Lima",
	hour: "2-digit",
	minute: "2-digit",
	hourCycle: "h23",
});
const tenMinutes = 600_000;
const noHold = "No tienes un apartado activo.";
const greeting =
	"🎬 *¿Qué te gustaría ver?*\nHoy es 18 dic. de 2026 en este cine de prueba.\nEscribe «cartelera» o prueba con «Dos para La última señal hoy por la noche».";
const isRecord = (x: unknown): x is Record<string, unknown> =>
	typeof x === "object" && x !== null && !Array.isArray(x);

function validSearch(s: unknown): s is Session {
	if (!isRecord(s) || !isRecord(s.filters)) return false;
	if (s.textVersion !== undefined && !Number.isSafeInteger(s.textVersion))
		return false;
	if (
		Object.keys(s.filters).some(
			(k) => !["title", "day", "quantity", "from", "to"].includes(k),
		)
	)
		return false;
	const { title, day, quantity, from, to } = s.filters;
	if (
		title !== undefined &&
		(typeof title !== "string" ||
			!/^[\p{L} ]{1,240}$/u.test(title) ||
			!plain(title)
				.split(" ")
				.every((w) => w && catalog.some((c) => plain(c.title).includes(w))))
	)
		return false;
	if (day !== undefined && (typeof day !== "string" || !validDay(day)))
		return false;
	if (quantity !== undefined && quantity !== 1 && quantity !== 2) return false;
	for (const bound of [from, to]) {
		if (
			bound !== undefined &&
			!(
				isRecord(bound) &&
				typeof bound.time === "string" &&
				/^([01]\d|2[0-3]):[0-5]\d$/.test(bound.time) &&
				Object.keys(bound).length === 2 &&
				typeof bound.inclusive === "boolean"
			)
		)
			return false;
	}
	const q = s.question;
	if (q === undefined) return true;
	if (!isRecord(q)) return false;
	if (
		q.hour !== undefined &&
		(q.kind !== "clarify" ||
			typeof q.hour !== "string" ||
			q.hour.length > 240 ||
			pendingClock(q.hour) !== q.hour)
	)
		return false;
	const known = (show: unknown) =>
		isRecord(show) &&
		catalog.some(
			(f) =>
				f.id === show.id &&
				f.title === show.title &&
				f.day === show.day &&
				f.time === show.time,
		);
	if (q.kind === "list") return Array.isArray(q.shows) && q.shows.every(known);
	if (q.kind === "quantity" || q.kind === "retry") return known(q.show);
	if (q.kind === "relax")
		return (
			typeof q.field === "string" &&
			["title", "time", "day", "none"].includes(q.field)
		);
	return (
		q.kind === "clarify" &&
		Array.isArray(q.fields) &&
		q.fields.every((f) => ["quantity", "time", "title", "day"].includes(f)) &&
		(q.show === undefined || known(q.show))
	);
}

function restore(value: unknown): State | undefined {
	if (!isRecord(value)) return;
	if (value.stage === "search" && validSearch(value.session)) {
		const { filters, question, textVersion = 0 } = value.session;
		return {
			stage: "search",
			session: { filters, textVersion, ...(question && { question }) },
		};
	}
	const { showId, quantity, seats, stage, until } = value;
	const show = catalog.find((s) => s.id === showId);
	if (
		!show ||
		(quantity !== 1 && quantity !== 2) ||
		!Array.isArray(seats) ||
		seats.some((s) => !show.freeSeats.includes(s)) ||
		new Set(seats).size !== seats.length
	)
		return;
	const selected = { showId: show.id, quantity, seats };
	if (stage === "choose" && seats.length < quantity)
		return { ...selected, stage };
	if (
		(stage === "held" || stage === "payment" || stage === "confirmed") &&
		seats.length === quantity &&
		typeof until === "number" &&
		Number.isSafeInteger(until) &&
		until > 0 &&
		until <= 8.64e15
	)
		return {
			...selected,
			stage,
			until,
			...(value.release === true && { release: true }),
		};
}

function answer(
	text: string,
	state: State = { stage: "search", session: { filters: {} } },
) {
	return { text: `*Demo sin cargos*\n${text}`, state };
}

function seatsPrompt(show: Show, draft: Picked, warning = "") {
	const available = show.freeSeats.filter((s) => !draft.seats.includes(s));
	const next = draft.seats.length
		? `Elegiste ${draft.seats[0]}. Elige tu segunda butaca.`
		: "Elige tu primera butaca.";
	return answer(
		`💺 ${showDetails(show)}\n${warning}${next}\n${available.join(" · ")}\nEscribe el código o «cambiar».`,
		{ ...draft, stage: "choose" },
	);
}

function search(input: string, session: Session) {
	const result = textTurn(session, input, catalog, movieTime);
	if (result.kind === "greeting")
		return answer(greeting, { stage: "search", session });
	const pick = result.selection;
	if (!pick) return answer(result.text, { stage: "search", session });
	const show = catalog.find((s) => s.id === pick.showId);
	return show ? seatsPrompt(show, { ...pick, seats: [] }) : answer(greeting);
}

function summary(show: Show, booking: Booking) {
	const expiresAt = clock.format(booking.until);
	const reference = `DEMO-${show.id}-${booking.until.toString(36).toUpperCase()}`;
	if (booking.stage === "confirmed") {
		return answer(
			`${reservationMessage("confirmed", show, booking.seats, { reference })}\nComprobante ficticio sin validez. Escribe «nueva búsqueda» para volver al inicio.`,
			booking,
		);
	}
	if (booking.stage === "payment") {
		return answer(
			`${reservationMessage("pending", show, booking.seats, {})}\nHasta las ${expiresAt} de Lima. Simula un resultado con «aprobar», «rechazar» o «vencer».`,
			booking,
		);
	}
	return answer(
		`⏱️ Apartado de 10 minutos\n${reservationMessage("summary", show, booking.seats, { expiresAt })}`,
		booking,
	);
}

// Una simulación por contacto. Nunca comparte inventario ni llama a una pasarela.
export function cineDemo(
	input: string,
	state: unknown,
	nowMs: number,
): { text: string; state: unknown } {
	const current = restore(state);
	const confirmRelease = current && "release" in current && current.release;
	if (current && "release" in current) delete current.release;
	if (
		!Number.isSafeInteger(nowMs) ||
		nowMs <= 0 ||
		nowMs > 8.64e15 - tenMinutes
	)
		return answer("No pude consultar la hora. Vuelve a intentarlo.", current);
	if (input.length > 240)
		return answer(
			"Escribe un mensaje más breve, de hasta 240 caracteres.",
			current,
		);
	const text = plain(input);
	const reset = /^(reiniciar demo|nueva busqueda|cambiar|cancelar)$/.test(text);
	if (!current || current.stage === "search") {
		if (reset) return answer(greeting);
		if (text === "mi reserva" || /^(hola|inicio|)$/.test(text)) {
			// «Sí» ya no confirma una lista ni un cambio de filtro. La hora
			// ambigua y la función que espera una cantidad siguen vigentes.
			const question = current?.session.question;
			if (current && (question?.kind === "list" || question?.kind === "relax"))
				delete current.session.question;
			return answer(
				text === "mi reserva"
					? `${noHold} Puedes consultar la cartelera.`
					: greeting,
				current,
			);
		}
		return search(text, current?.session ?? { filters: {} });
	}
	const show = catalog.find((s) => s.id === current.showId);
	if (!show) return answer(greeting);
	if (current.stage === "choose") {
		if (reset) return answer(greeting);
		if (text === "mi reserva") return seatsPrompt(show, current, `${noHold} `);
		const picked = text.toUpperCase();
		if (picked.includes(" "))
			return seatsPrompt(show, current, "Elige una butaca por mensaje. ");
		if (current.seats.includes(picked))
			return seatsPrompt(show, current, "Ya elegiste esa butaca. ");
		if (!show.freeSeats.includes(picked))
			return seatsPrompt(show, current, "Esa butaca no está disponible. ");
		const seats = [...current.seats, picked];
		if (seats.length < current.quantity)
			return seatsPrompt(show, { ...current, seats });
		return summary(show, {
			...current,
			seats,
			stage: "held",
			until: nowMs + tenMinutes,
		});
	}
	if (current.stage === "confirmed")
		return reset && text !== "cancelar"
			? answer(greeting)
			: summary(show, current);
	if (
		nowMs >= current.until ||
		(current.stage === "payment" && text === "vencer")
	) {
		return answer(
			"⌛ Tu apartado venció. Se liberaron las butacas. Escribe «cartelera» para volver a elegir.",
		);
	}
	if (current.stage === "held" && reset)
		return answer(
			`¿Quieres liberar ${current.seats.join(" y ")} y volver al inicio? Escribe «sí» o «no».`,
			{ ...current, release: true },
		);
	if (current.stage === "held" && confirmRelease) {
		return text === "si"
			? answer(`Se liberaron tus butacas.\n${greeting}`)
			: summary(show, current);
	}
	if (current.stage === "held" && text === "pagar")
		return summary(show, { ...current, stage: "payment" });
	if (current.stage === "payment") {
		if (text === "aprobar")
			return summary(show, { ...current, stage: "confirmed" });
		if (text === "rechazar")
			return answer(
				`${reservationMessage("rejected", show, current.seats, {})}\nEscribe «cartelera» para empezar de nuevo.`,
			);
	}
	return summary(show, current);
}
