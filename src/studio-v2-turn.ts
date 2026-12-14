import type { Command } from "./auth.ts";
import { type Show, validDay } from "./catalog.ts";
import type { Reservation } from "./contracts.ts";
import {
	changeFilm,
	changeSeat,
	explore,
	isReceipt,
	paymentRequest,
	reservationInfo,
	withCount,
} from "./dialog.ts";
import { filmShows } from "./films.ts";
import { DEMO_INSTANT, demoCatalog } from "./fixture.ts";
import { showDetails } from "./messages.ts";
import { plain, preferences } from "./preferences.ts";
import { pendingClock } from "./schedule.ts";
import {
	chooseSeats,
	chosenSeats,
	type SeatDraft,
	seatOptions,
} from "./seats.ts";
import { ticketQR } from "./ticket.ts";
import {
	asksForChange,
	asksForReservation,
	type Session,
	textTurn,
} from "./triage.ts";

type Hold = Extract<Command, { kind: "hold" }>;
type Booking = Omit<Reservation, "requestKey">;
type Active = Pick<Booking, "reference"> & { state: "held" | "pending" };
type Draft = SeatDraft;
type Release = {
	kind: "cancel" | "change";
	reference: string;
	filters?: Session["filters"];
};
type State = {
	version: 2;
	session: Session;
	draft?: Draft;
	pendingHold?: Hold;
	active?: Active;
	release?: Release;
};

const demoTime = new Date(DEMO_INSTANT);
const clock = new Intl.DateTimeFormat("en-GB", {
	timeZone: "America/Lima",
	hour: "2-digit",
	minute: "2-digit",
	hourCycle: "h23",
});
const tryStatus =
	"No pude comprobar el estado. Escribe «mi reserva» para volver a consultarlo.";
const tryHold =
	"No pude comprobar el apartado. Escribe «reintentar» para recuperar la misma selección.";
const reconnect =
	"Ya hay un apartado activo. Escribe «mi reserva» para recuperarlo.";
const tooLong = "Escribe un mensaje de hasta 240 caracteres.";
const demoStates = [
	"held",
	"pending",
	"confirmed",
	"rejected",
	"expired",
	"changed",
	"cancelled",
];
const payment = {
	aprobar: "demo_approve",
	rechazar: "demo_reject",
	vencer: "demo_expire",
} as const;
const statusWords = (text: string) =>
	asksForReservation(text) ||
	isReceipt.test(text) ||
	paymentRequest.test(text) ||
	/^(?:aprobar|rechazar|vencer)$/.test(text);
const startOver =
	/^(?:nueva busqueda|reiniciar demo|cartelera|actualizar|ver todo)$/;
const affirmative = /^si(?: por favor)?$/;
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const seatCode = /^[A-Z][1-9]\d{0,2}$/;
const time = /^([01]\d|2[0-3]):[0-5]\d$/;
const showId = /^F[1-9]\d{0,2}$/;
const attemptKey = /^[A-Za-z0-9_-]{1,128}$/;
const bag = (x: unknown): x is Record<string, unknown> =>
	typeof x === "object" && x !== null && !Array.isArray(x);
const id = (x: unknown): x is string => typeof x === "string" && showId.test(x);
const reference = (x: unknown): x is string =>
	typeof x === "string" && uuid.test(x);
const seat = (x: unknown): x is string =>
	typeof x === "string" && seatCode.test(x);

function seats(x: unknown, max: number): x is readonly string[] {
	return (
		Array.isArray(x) &&
		x.length <= max &&
		x.every(seat) &&
		new Set(x).size === x.length
	);
}

function show(x: unknown): x is Show {
	return (
		bag(x) &&
		id(x.id) &&
		typeof x.title === "string" &&
		x.title.trim().length > 0 &&
		x.title.length <= 128 &&
		typeof x.room === "string" &&
		x.room.trim().length > 0 &&
		x.room.length <= 80 &&
		typeof x.day === "string" &&
		validDay(x.day) &&
		typeof x.time === "string" &&
		time.test(x.time) &&
		x.currency === "PEN" &&
		typeof x.unitPriceMinor === "number" &&
		Number.isSafeInteger(x.unitPriceMinor) &&
		x.unitPriceMinor > 0 &&
		x.unitPriceMinor <= 1073741823 &&
		seats(x.freeSeats, 40)
	);
}

function filters(x: unknown): x is Session["filters"] {
	if (!bag(x)) return false;
	const { day, title, quantity, from, to } = x;
	return (
		(day === undefined || (typeof day === "string" && validDay(day))) &&
		(title === undefined ||
			(typeof title === "string" && /^[\p{L} ]{1,128}$/u.test(title))) &&
		(quantity === undefined || quantity === 1 || quantity === 2) &&
		[from, to].every(
			(bound) =>
				bound === undefined ||
				(bag(bound) &&
					typeof bound.time === "string" &&
					time.test(bound.time) &&
					typeof bound.inclusive === "boolean"),
		)
	);
}

function session(x: unknown): Session {
	if (!bag(x) || !filters(x.filters)) return { filters: {} };
	const saved: Session = {
		filters: x.filters,
		textVersion:
			typeof x.textVersion === "number" && Number.isSafeInteger(x.textVersion)
				? x.textVersion
				: 0,
	};
	const q = x.question;
	if (
		Array.isArray(x.allowed) &&
		x.allowed.length <= 40 &&
		x.allowed.every(
			(t) => typeof t === "string" && /^[\p{L} ]{1,128}$/u.test(t),
		)
	)
		saved.allowed = x.allowed;
	if (
		typeof x.age === "number" &&
		Number.isInteger(x.age) &&
		x.age >= 0 &&
		x.age < 100
	)
		saved.age = x.age;
	if (
		Array.isArray(x.alternatives) &&
		x.alternatives.length === 2 &&
		x.alternatives.every(id)
	)
		saved.alternatives = x.alternatives;
	if (!bag(q)) return saved;
	if (
		q.kind === "list" &&
		typeof q.version === "string" &&
		Array.isArray(q.shows) &&
		q.shows.length <= 40 &&
		q.shows.every(show)
	)
		saved.question = { kind: "list", version: q.version, shows: q.shows };
	if ((q.kind === "retry" || q.kind === "quantity") && show(q.show))
		saved.question = { kind: q.kind, show: q.show };
	if (
		q.kind === "relax" &&
		(q.field === "time" ||
			q.field === "day" ||
			q.field === "title" ||
			q.field === "none")
	)
		saved.question = { kind: "relax", field: q.field };
	if (
		q.kind === "clarify" &&
		Array.isArray(q.fields) &&
		q.fields.length <= 4 &&
		q.fields.every((field) =>
			["day", "time", "title", "quantity"].includes(field),
		)
	)
		saved.question = {
			kind: "clarify",
			fields: q.fields,
			...(typeof q.hour === "string" &&
				q.hour.length <= 240 &&
				pendingClock(q.hour) === q.hour && { hour: q.hour }),
			...(show(q.show) && { show: q.show }),
		};
	return saved;
}

function restore(memory: unknown): State {
	const state: State = { version: 2, session: { filters: {} } };
	if (!bag(memory) || memory.version !== 2) return state;
	const { draft, pendingHold, active, release } = memory;
	state.session = session(memory.session);
	if (
		bag(draft) &&
		id(draft.showId) &&
		(draft.quantity === 1 || draft.quantity === 2) &&
		seats(draft.seats, draft.quantity - 1)
	)
		state.draft = {
			showId: draft.showId,
			quantity: draft.quantity,
			seats: draft.seats,
			...(bag(draft.proposal) &&
				seats(draft.proposal.seats, draft.quantity) &&
				draft.proposal.seats.length === draft.quantity &&
				typeof draft.proposal.awaiting === "boolean" && {
					proposal: {
						seats: draft.proposal.seats,
						awaiting: draft.proposal.awaiting,
					},
				}),
		};
	if (
		bag(pendingHold) &&
		id(pendingHold.showId) &&
		seats(pendingHold.seats, 2) &&
		pendingHold.seats.length &&
		typeof pendingHold.key === "string" &&
		attemptKey.test(pendingHold.key)
	)
		state.pendingHold = {
			kind: "hold",
			showId: pendingHold.showId,
			seats: pendingHold.seats,
			key: pendingHold.key,
		};
	if (
		bag(active) &&
		reference(active.reference) &&
		(active.state === "held" || active.state === "pending")
	)
		state.active = { reference: active.reference, state: active.state };
	if (
		state.active?.state === "held" &&
		bag(release) &&
		release.reference === state.active.reference &&
		(release.kind === "cancel" || release.kind === "change")
	)
		state.release = {
			kind: release.kind,
			reference: state.active.reference,
			...(filters(release.filters) && { filters: release.filters }),
		};
	return state;
}

export function prepare(
	input: string,
	memory: unknown,
	key: string,
	simulateByText = true,
): { command: Command; state: unknown } {
	const state = restore(memory);
	const text = input.length <= 240 ? plain(input) : "";
	const { active, release, pendingHold, draft } = state;
	const selected = draft && chosenSeats(draft, /[¿?]/.test(input) ? "" : text);
	delete state.release;
	const plan = (command: Command) => ({ command, state });

	if (pendingHold)
		return plan(text === "reintentar" ? pendingHold : { kind: "status" });
	if (active) {
		if (release && affirmative.test(text) && !/[¿?]/.test(input)) {
			if (release.filters) state.session = { filters: release.filters };
			return plan({ kind: release.kind, reference: release.reference });
		}
		if (
			active.state === "held" &&
			paymentRequest.test(text) &&
			!/[¿?]/.test(input)
		)
			return plan({ kind: "demo_pay", reference: active.reference });
		if (
			simulateByText &&
			active.state === "pending" &&
			Object.hasOwn(payment, text)
		)
			return plan({
				kind: payment[text as keyof typeof payment],
				reference: active.reference,
			});
		return plan({ kind: "status", reference: active.reference });
	}
	if (statusWords(text)) return plan({ kind: "status" });
	if (draft && selected && attemptKey.test(key)) {
		state.pendingHold = {
			kind: "hold",
			showId: draft.showId,
			seats: selected,
			key,
		};
		delete state.draft;
		return plan(state.pendingHold);
	}
	return plan({ kind: "catalog" });
}

export function booking(value: unknown): Booking | undefined {
	if (
		!bag(value) ||
		!reference(value.reference) ||
		!id(value.showId) ||
		!seats(value.seats, 2) ||
		!value.seats.length ||
		value.currency !== "PEN" ||
		typeof value.amountMinor !== "number" ||
		!Number.isSafeInteger(value.amountMinor) ||
		typeof value.expiresAt !== "string" ||
		!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value.expiresAt) ||
		!Number.isFinite(Date.parse(value.expiresAt)) ||
		typeof value.state !== "string" ||
		!demoStates.includes(value.state) ||
		(value.state === "confirmed" && value.receipt !== `DEMO-${value.reference}`)
	)
		return;
	return value as Booking;
}

function sameSelection(hold: Hold, booking: Booking) {
	return (
		hold.showId === booking.showId &&
		hold.seats.length === booking.seats.length &&
		hold.seats.every((code) => booking.seats.includes(code))
	);
}

function present(booking: Booking, show: Show) {
	const details = [
		showDetails(show),
		`Butacas ${booking.seats.join(" y ")} · Total S/ ${(booking.amountMinor / 100).toFixed(2).replace(".", ",")}.`,
	];
	switch (booking.state) {
		case "held":
			return [
				"Apartado de prueba",
				...details,
				`Vence a las ${clock.format(new Date(booking.expiresAt))} de Lima.`,
				"Escribe «pagar», «cambiar» o «cancelar».",
			].join("\n");
		case "pending":
			return [
				"Pago simulado pendiente",
				...details,
				`Vence a las ${clock.format(new Date(booking.expiresAt))} de Lima.`,
				"Escribe «aprobar», «rechazar» o «vencer» para simular el resultado.",
			].join("\n");
		case "confirmed":
			return [
				"Reserva de prueba confirmada",
				...details,
				`Comprobante ficticio ${booking.receipt}. Sin validez como entrada.`,
				"Escribe «mi reserva» para recuperarlo o «cartelera» para buscar otra función.",
				ticketQR(booking.reference),
			].join("\n");
		case "rejected":
		case "expired":
		case "changed":
		case "cancelled":
			return `${
				{
					rejected: "Pago simulado rechazado.",
					expired: "Tu apartado venció.",
					changed: "Se liberaron las butacas para cambiar de función.",
					cancelled: "Apartado cancelado.",
				}[booking.state]
			} Escribe «cartelera» para volver a elegir.`;
	}
}

function search(state: State, text: string, shows: readonly Show[]) {
	const draft = state.draft;
	const request = explore(text, state.session, shows, demoTime, draft?.showId);
	if (request.answer) {
		if (request.reset) delete state.draft;
		return request.answer;
	}
	text = request.text;
	shows = request.shows;
	const reset =
		request.reset ||
		startOver.test(text) ||
		text === "cambiar" ||
		text === "cancelar";
	if (reset) {
		delete state.draft;
		if (
			text === "nueva busqueda" ||
			text === "reiniciar demo" ||
			text === "cancelar"
		)
			state.session = { filters: {} };
	}
	if (draft && !reset) {
		const free =
			shows.find((entry) => entry.id === draft.showId)?.freeSeats ?? [];
		const correction = preferences(
			text,
			{},
			shows.map((entry) => entry.title),
			demoTime,
		);
		const prompt = chooseSeats(draft, text, free, correction.changed);
		if (prompt) {
			if (free.length < draft.quantity) {
				delete state.draft;
				return "La función ya no tiene cupo suficiente. Escribe «ver todo» para elegir otra.";
			}
			return prompt;
		}
		delete state.draft;
	}
	const before = state.session.question;
	const reply = textTurn(state.session, text, shows, demoTime);
	if (
		before?.kind === "list" &&
		before.shows.length === 2 &&
		(reply.selection || reply.kind === "quantity")
	)
		state.session.alternatives = before.shows.map((s) => s.id);
	if (reply.kind === "results") delete state.session.alternatives;
	if (reply.kind === "greeting")
		return `${reply.text}\nHoy es 18/12/2026 en esta demo.`;
	if (!reply.selection)
		return request.note ? `${request.note}\n${reply.text}` : reply.text;
	const { showId, quantity } = reply.selection;
	const selected = shows.find((entry) => entry.id === showId);
	if (!selected) return tryStatus;
	state.session.filters = {
		...state.session.filters,
		title: selected.title,
		day: selected.day,
		quantity,
	};
	state.draft = { showId, quantity, seats: [] };
	const intro =
		quantity === 2
			? `💺 ${showDetails(selected)}\nElige ambas a la vez o empieza por tu primera butaca. Aún no hay asientos apartados.`
			: reply.text;
	return `${intro}\n${seatOptions(state.draft, selected.freeSeats)}`;
}

export function respond(
	input: string,
	memory: unknown,
	command: Command,
	result: unknown,
): { text: string; state: unknown } {
	const state = restore(memory);
	const answer = (text: string) => ({
		text: `*Demo sin cargos*\n${text}`,
		state,
	});
	if (input.length > 240) return answer(tooLong);
	const text = plain(input);
	const retry = () => answer(state.pendingHold ? tryHold : tryStatus);
	if (!bag(result)) return retry();
	if (command.kind === "catalog")
		return result.kind === "catalog" &&
			Array.isArray(result.shows) &&
			result.shows.length <= 40 &&
			result.shows.every(show)
			? answer(search(state, text, result.shows))
			: retry();
	if (command.kind === "hold") {
		if (result.kind === "payment_review") {
			delete state.pendingHold;
			delete state.draft;
			state.session = { filters: {} };
			return answer(
				"Hay un pago anterior en revisión para esta función. No vuelvas a pagar. Escribe «cartelera» para elegir otra función.",
			);
		}
		if (result.kind === "conflict" && seats(result.freeSeats, 40)) {
			delete state.pendingHold;
			if (result.freeSeats.length < command.seats.length)
				return answer(
					"Ya no quedan suficientes butacas. Escribe «ver todo» para elegir otra función.",
				);
			state.draft = {
				showId: command.showId,
				quantity: command.seats.length,
				seats: [],
			};
			return answer(
				`Cambió el cupo. Elige de nuevo.\n${seatOptions(state.draft, result.freeSeats)}`,
			);
		}
		if (result.kind === "already_held") {
			delete state.pendingHold;
			return answer(reconnect);
		}
		if (result.kind === "key_reused" || result.kind === "invalid") {
			delete state.pendingHold;
			return answer(
				"El servicio rechazó este intento. Escribe «cartelera» para volver a elegir.",
			);
		}
	}
	if (result.kind === "not_found" && command.kind === "status") {
		delete state.active;
		return state.pendingHold
			? retry()
			: answer(
					"No encontré un apartado para este chat. Escribe «cartelera» para buscar una función.",
				);
	}
	const reservation =
		result.kind === "reservation" ? booking(result.reservation) : undefined;
	if (
		!reservation ||
		("reference" in command &&
			command.reference &&
			command.reference !== reservation.reference) ||
		(command.kind === "hold" && !sameSelection(command, reservation))
	)
		return retry();
	const metadata = [...demoCatalog(), ...filmShows()];
	const movie = metadata.find((entry) => entry.id === reservation.showId);
	if (
		!movie ||
		reservation.amountMinor !==
			movie.unitPriceMinor * reservation.seats.length ||
		!reservation.seats.every((code) => movie.freeSeats.includes(code))
	)
		return retry();
	if (command.kind === "hold") delete state.pendingHold;
	delete state.active;
	if (reservation.state === "held" || reservation.state === "pending") {
		state.active = {
			state: reservation.state,
			reference: reservation.reference,
		};
		delete state.draft;
		if (state.pendingHold && sameSelection(state.pendingHold, reservation))
			delete state.pendingHold;
	}
	if (state.pendingHold) return answer(tryHold);
	if (
		command.kind === "status" &&
		(reservation.state === "held" || reservation.state === "confirmed")
	) {
		const extra = reservationInfo(
			text,
			movie,
			reservation.expiresAt,
			reservation.state === "held",
		);
		if (extra) return answer(`${extra}\n${present(reservation, movie)}`);
	}
	if (command.kind === "status" && reservation.state === "held") {
		// «No, mejor mañana» corrige la fecha. «No sé» permite quitar filtros.
		if (/\bno\b(?! (?:mejor|se)\b)/.test(text))
			return answer(present(reservation, movie));
		if (
			/^(?:quiero )?cancelar(?: (?:mi |la )?(?:reserva|compra|apartado))?$/.test(
				text,
			)
		) {
			state.release = {
				kind: "cancel",
				reference: reservation.reference,
				filters: {},
			};
			return answer(
				"¿Quieres cancelar el apartado y liberar tus butacas? Escribe «sí» o «no».",
			);
		}
		const newSearch = /\bnueva busqueda\b/.test(text) || changeFilm.test(text);
		const otherSeats = changeSeat.test(text);
		const correction = preferences(
			changeFilm.test(text) ? "" : withCount(text),
			newSearch ? {} : state.session.filters,
			metadata.map((entry) => entry.title),
			demoTime,
		);
		if (
			(newSearch ||
				otherSeats ||
				asksForChange(text) ||
				(!statusWords(text) && correction.changed)) &&
			!correction.doubts.length
		) {
			state.release = {
				kind: "change",
				reference: reservation.reference,
				filters: otherSeats
					? {
							title: movie.title,
							day: movie.day,
							from: { time: movie.time, inclusive: true },
							to: { time: movie.time, inclusive: true },
							quantity: reservation.seats.length,
						}
					: correction.filters,
			};
			return answer(
				otherSeats
					? "¿Quieres liberar tus butacas y elegir otras en esta función? Escribe «sí» o «no»."
					: "¿Quieres liberar tus butacas y cambiar de función? Escribe «sí» o «no».",
			);
		}
	}
	return answer(present(reservation, movie));
}
