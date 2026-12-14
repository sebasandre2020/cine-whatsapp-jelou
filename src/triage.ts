import { type Filters, type Show, searchShows } from "./catalog.ts";
import { noResults, showDetails, showList } from "./messages.ts";
import {
	choice,
	clear,
	type Doubt,
	numberedChoice,
	plain,
	preferences,
} from "./preferences.ts";
import { pendingClock } from "./schedule.ts";

type Contact = { channel: string; contact: string };
type Button = { version: string; showId: string };
type Checkout = { kind: "pending" } | { kind: "held"; reference: string };
type Kind =
	| "greeting"
	| "results"
	| "clarify"
	| "empty"
	| "quantity"
	| "ready"
	| "retry"
	| "stale"
	| "status"
	| "confirmChange"
	| "change"
	| "keep";
type Reply = {
	kind: Kind;
	text: string;
	filters: Filters;
	options: readonly Button[];
	selection?: { showId: string; quantity: number };
};
type Question =
	| { kind: "list"; version: string; shows: readonly Show[] }
	| { kind: "relax"; field: Parameters<typeof noResults>[1] }
	| { kind: "change"; reference: string; filters: Filters }
	| { kind: "quantity"; show: Show }
	| { kind: "retry"; show: Show }
	| { kind: "clarify"; fields: Doubt[]; hour?: string; show?: Show };
export type Session = {
	filters: Filters;
	allowed?: string[];
	age?: number;
	alternatives?: string[];
	question?: Question;
	textVersion?: number;
};

const greeting =
	"🎬 ¿Qué te gustaría ver? Puedes decirme una película, un día o una hora, o pedirme la cartelera.";
const questions = {
	title: "No reconocí la película. ¿Qué título buscas?",
	quantity: "¿Quieres una o dos entradas por compra?",
	day: "¿Para qué día? Puedes escribir la fecha como 19/12/2026.",
	time: "¿Es por la mañana o por la noche? También puedes darme la hora en formato de 24 horas.",
};

function reply(filters: Filters, kind: Kind, text: string): Reply {
	return { kind, text, filters: { ...filters }, options: [] };
}

function sameShow(a: Show, b: Show) {
	return (
		a.id === b.id &&
		a.day === b.day &&
		a.time === b.time &&
		a.title === b.title &&
		a.room === b.room &&
		a.currency === b.currency &&
		a.unitPriceMinor === b.unitPriceMinor
	);
}

function present(
	state: Session,
	catalog: readonly Show[] | null,
	now: Date,
	newVersion: () => string,
	chosen?: Show,
): Reply {
	const { filters } = state;
	delete state.question;
	const result = searchShows(catalog, filters, now);
	switch (result.kind) {
		case "unavailable":
			if (chosen) state.question = { kind: "retry", show: chosen };
			return reply(
				filters,
				"retry",
				"No puedo consultar la cartelera ahora. Escribe «reintentar» para actualizarla.",
			);
		case "invalid":
			return reply(filters, "clarify", questions[result.field]);
		case "ambiguous":
			return reply(
				filters,
				"clarify",
				`🎬 ¿Qué película prefieres, ${result.titles.map((t) => `*${t}*`).join(" o ")}?`,
			);
	}
	const { shows } = result;
	const current = chosen && shows.find((s) => sameShow(s, chosen));
	if (current) {
		if (!filters.quantity) {
			state.question = { kind: "quantity", show: current };
			return reply(
				filters,
				"quantity",
				`${showDetails(current)}\n¿Una o dos entradas?`,
			);
		}
		return {
			...reply(
				filters,
				"ready",
				`💺 ${showDetails(current)}\nElige tu primera butaca. Aún no hay asientos apartados.`,
			),
			selection: { showId: current.id, quantity: filters.quantity },
		};
	}
	const warning = chosen
		? "Cambió la disponibilidad de la función. Revisa las opciones actuales.\n"
		: "";
	if (!shows.length) {
		const field =
			filters.from || filters.to
				? "time"
				: filters.day
					? "day"
					: filters.title
						? "title"
						: "none";
		state.question = { kind: "relax", field };
		return reply(filters, "empty", warning + noResults(filters, field));
	}
	const version = newVersion();
	state.question = { kind: "list", version, shows };
	return {
		...reply(filters, "results", warning + showList(shows, filters.quantity)),
		options: shows.map((s) => ({ showId: s.id, version })),
	};
}

function ask(
	state: Session,
	fields: Doubt[],
	text: string,
	show?: Show,
	hour?: string,
): Reply {
	const ambiguous = pendingClock(text) ?? hour;
	state.question = {
		kind: "clarify",
		fields,
		...(show && { show }),
		...(ambiguous && fields.includes("time") && { hour: ambiguous }),
	};
	const next = fields[0] ?? "title";
	const message =
		next === "time" && !ambiguous
			? "¿Qué hora o intervalo prefieres? Usa el formato de 24 horas, por ejemplo 18:00 a 20:00."
			: questions[next];
	return reply(state.filters, "clarify", message);
}

export const asksForReservation = (text: string) => /\bmi reserva\b/.test(text);
export const asksForChange = (text: string) =>
	/\b(cambiar|otra funcion|nueva busqueda)\b/.test(text);

function bookingTurn(
	state: Session,
	checkout: Checkout | undefined,
	text: string,
	titles: readonly string[],
	now: Date,
) {
	const { question, filters } = state;
	delete state.question;
	if (checkout?.kind !== "held" || asksForReservation(text))
		return reply(
			filters,
			"status",
			"Consultemos el estado de tu reserva en este chat.",
		);
	if (
		question?.kind === "change" &&
		question.reference === checkout.reference &&
		/^si(?: por favor)?$/.test(text)
	) {
		state.filters = question.filters;
		return reply(
			question.filters,
			"change",
			"Solicitaste cambiar de función. Primero hay que verificar y liberar tu apartado.",
		);
	}
	const parsed = preferences(text, filters, titles, now);
	if ((parsed.changed || asksForChange(text)) && !parsed.doubts.length) {
		state.question = {
			kind: "change",
			reference: checkout.reference,
			filters: text === "nueva busqueda" ? {} : parsed.filters,
		};
		return reply(
			filters,
			"confirmChange",
			"Tienes butacas apartadas. ¿Quieres liberarlas y cambiar de función?",
		);
	}
	return reply(
		filters,
		"keep",
		"Tu apartado se mantiene. Escribe «mi reserva» para consultarlo.",
	);
}

// Un proceso local de demostración. El adaptador proporcionará identidad y
// estado de compra verificados, independientes de lo que escriba el usuario.
export class CinemaChat {
	#sessions = new Map<string, Session>();
	#titles: string[];
	constructor(program: readonly Show[]) {
		this.#titles = [...new Set(program.map((show) => show.title))];
	}

	turn(
		scope: Contact,
		input: string | Button,
		catalog: readonly Show[] | null,
		now: Date,
		checkout?: Checkout,
	): Reply {
		const key = JSON.stringify([scope.channel, scope.contact]);
		const state: Session = this.#sessions.get(key) ?? { filters: {} };
		this.#sessions.set(key, state);
		const result = advance(
			state,
			input,
			catalog,
			now,
			this.#titles,
			() => globalThis.crypto.randomUUID(),
			checkout,
		);
		if (
			result.kind === "greeting" &&
			typeof input === "string" &&
			plain(input) === "nueva busqueda"
		)
			this.#sessions.delete(key);
		return result;
	}
}

// Una sola conversación de texto. El llamador conserva su estado entre turnos.
export function textTurn(
	session: Session,
	input: string,
	program: readonly Show[],
	now: Date,
) {
	const titles = [...new Set(program.map((show) => show.title))];
	return advance(session, input, program, now, titles, () => {
		session.textVersion = (session.textVersion ?? 0) + 1;
		return `texto-${session.textVersion}`;
	});
}

function advance(
	state: Session,
	input: string | Button,
	catalog: readonly Show[] | null,
	now: Date,
	titles: readonly string[],
	newVersion: () => string,
	checkout?: Checkout,
): Reply {
	const { question, filters } = state;
	const text = typeof input === "string" ? plain(input) : "";

	if (checkout || asksForReservation(text))
		return bookingTurn(state, checkout, text, titles, now);

	if (typeof input !== "string") {
		const show =
			question?.kind === "list" &&
			input.version === question.version &&
			question.shows.find((s) => s.id === input.showId);
		if (!show)
			return reply(
				filters,
				"stale",
				"Esa opción ya no está vigente. Usa la lista más reciente o escribe «actualizar».",
			);
		return present(state, catalog, now, newVersion, show);
	}

	if (text === "nueva busqueda") {
		return reply({}, "greeting", greeting);
	}
	if (question?.kind === "retry" && text === "reintentar")
		return present(state, catalog, now, newVersion, question.show);
	if (
		question?.kind === "relax" &&
		question.field !== "none" &&
		/^si(?: por favor)?$/.test(text)
	) {
		state.filters = clear(filters, question.field);
		return present(state, catalog, now, newVersion);
	}
	const offered = question?.kind === "list" ? question.shows : [];
	const option = offered.length ? numberedChoice(text, offered) : undefined;
	if (option === null)
		return reply(
			filters,
			"stale",
			"Elige un número de la última lista o escribe «actualizar».",
		);
	if (option) return present(state, catalog, now, newVersion, option);

	const hour = question?.kind === "clarify" ? question.hour : undefined;
	const declined =
		question?.kind === "relax" &&
		/\bno\b/.test(text) &&
		!/\bno se\b/.test(text);
	// Ante un rechazo, interpretar solo la alternativa afirmativa explícita.
	// «No quiero otros horarios, mejor otras películas» conserva la franja.
	const correction = declined
		? (/\b(?:mejor|prefiero|en cambio|pero si|busca|muestrame) (.+)$/.exec(
				text.split(/\bno\b/).at(-1) ?? "",
			)?.[1] ?? "")
		: text;
	const parsed = preferences(
		correction,
		filters,
		titles,
		now,
		question?.kind === "clarify" && question.fields[0] === "time"
			? hour
			: undefined,
	);
	if (declined && !parsed.changed) {
		delete state.question;
		return reply(
			filters,
			"clarify",
			"Mantengo tus preferencias. ¿Quieres cambiar de día, película u hora?",
		);
	}
	const pick = offered.length ? choice(text, offered, parsed) : undefined;
	if (pick && !parsed.doubts.length) {
		state.filters = parsed.filters;
		return present(state, catalog, now, newVersion, pick);
	}

	const { day, time, title, quantity } = parsed;
	const keepShow =
		day === undefined &&
		time === undefined &&
		title === undefined &&
		!parsed.all;
	const selected =
		keepShow && (question?.kind === "quantity" || question?.kind === "clarify")
			? question.show
			: undefined;
	const missing =
		question?.kind === "clarify" && !parsed.all
			? question.fields.filter((field) => parsed[field] === undefined)
			: [];
	const doubts = [...new Set([...missing, ...parsed.doubts])];
	if (selected && quantity === undefined && !doubts.length)
		doubts.push("quantity");
	state.filters = parsed.filters;
	if (doubts.length)
		return ask(
			state,
			doubts,
			text,
			selected,
			missing.includes("time") ? hour : undefined,
		);

	if (
		!parsed.changed &&
		!/\b(cartelera|actualizar|reintentar|funciones|horarios|que hay|todo)\b/.test(
			text,
		)
	) {
		delete state.question;
		if (
			/^(?:hola )?(?:hola|buenos dias|buenas tardes|buenas noches|buenas|)$/.test(
				text,
			)
		)
			return reply(filters, "greeting", greeting);
		return reply(
			filters,
			"clarify",
			"Dime qué película, día u hora prefieres, o escribe «actualizar» para ver las opciones.",
		);
	}
	return present(state, catalog, now, newVersion, selected);
}
