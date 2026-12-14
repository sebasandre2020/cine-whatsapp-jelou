import { type Filters, normalize, type Show } from "./catalog.ts";
import { parseSchedule } from "./schedule.ts";

export function plain(input: string) {
	return normalize(input.replace(/[^\p{L}\p{M}\d:/-]/gu, " "));
}

type Draft = { -readonly [K in keyof Filters]: Filters[K] };
export type Doubt = "day" | "time" | "quantity" | "title";

const counts =
	"cero una dos tres cuatro cinco seis siete ocho nueve diez".split(" ");
function readQuantity(text: string) {
	const word =
		/^(?:solo )?(\d+|un[ao]?|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez)$/.exec(
			text,
		)?.[1] ??
		/(?<![:/-])\b(\d+|un[ao]?|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez) (?:entradas?|boletos?|butacas?|personas?|tickets?|asientos?)\b/.exec(
			text,
		)?.[1] ??
		/^(?:hola |quiero |mejor )?(\d+|un[ao]?|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez) para\b/.exec(
			text,
		)?.[1] ??
		/\b(?:somos|para) (\d+|un[ao]?|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez)\b(?![:/-]| (?:dic|de diciembre|am|pm))/.exec(
			text,
		)?.[1];
	if (!word) return;
	if (/^un[ao]?$/.test(word)) return 1;
	return /^\d+$/.test(word) ? Number(word) : counts.indexOf(word);
}

// Devolver únicamente nombres o fragmentos de la cartelera, nunca texto libre.
function readTitle(
	text: string,
	titles: readonly string[],
): string | false | null | undefined {
	if (/\b(cualquier pelicula|otras peliculas)\b/.test(text)) return null;
	const full = titles.filter((title) =>
		` ${text} `.includes(` ${plain(title)} `),
	);
	if (full.length === 1) return full[0];
	if (full.length > 1) return false;
	const words = text
		.split(" ")
		.filter(
			(w) =>
				w.length >= 3 &&
				!/^(las|los|una|del|por|para|que|con|ver|esa|hoy|dia)$/.test(w),
		);
	const parts = words.filter((w) =>
		titles.some((title) => plain(title).includes(w)),
	);
	if (parts.length) {
		const matches = titles.filter((title) =>
			parts.every((p) => plain(title).includes(p)),
		);
		if (matches.length === 1) return matches[0];
		if (matches.length > 1) return parts.join(" ");
		return false;
	}
	if (
		/\b(?:quiero ver|pelicula|para ver|ver la|ver el) \w/.test(text) &&
		!/\b(todo|cartelera|funciones|horarios)\b/.test(text) &&
		!/\bver (?:hoy|manana|el \d|a las|por la)\b/.test(text)
	)
		return false;
}

export function clear(
	filters: Filters,
	field: "title" | "day" | "time" | "none",
): Filters {
	const draft: Draft = { ...filters };
	if (field === "time") {
		delete draft.from;
		delete draft.to;
	} else if (field !== "none") delete draft[field];
	return draft;
}

export function preferences(
	text: string,
	previous: Filters,
	titles: readonly string[],
	now: Date,
	pending?: string,
) {
	const all =
		/\b(?:ver todo|muestrame todo|sin preferencias|no se|cualquier cosa)\b/.test(
			text,
		);
	const draft: Draft = all ? {} : { ...previous };
	const quantity = readQuantity(text);
	const title = readTitle(text, titles);
	const { day, time, issue } = parseSchedule(text, now, pending);
	const doubts: Doubt[] = [];
	if (previous.quantity !== undefined) draft.quantity = previous.quantity;
	if (quantity !== undefined) {
		if (quantity === 1 || quantity === 2) draft.quantity = quantity;
		else doubts.push("quantity");
	}
	if (day === null) delete draft.day;
	else if (day) draft.day = day;
	if (time !== undefined) {
		delete draft.from;
		delete draft.to;
		Object.assign(draft, time);
	}
	if (issue === "both") doubts.push("day", "time");
	else if (issue) doubts.push(issue);
	if (title === false) doubts.push("title");
	else if (title === null) delete draft.title;
	else if (title) draft.title = title;
	const changed =
		all ||
		day !== undefined ||
		time !== undefined ||
		quantity !== undefined ||
		title !== undefined ||
		!!issue;
	return { filters: draft, doubts, changed, day, time, title, quantity, all };
}

export function numberedChoice(text: string, offered: readonly Show[]) {
	const ordinal =
		/^(?:la |opcion )?(\d+|primera|segunda|tercera|cuarta|quinta)$/.exec(
			text,
		)?.[1];
	if (ordinal) {
		const index =
			Number(ordinal) ||
			["", "primera", "segunda", "tercera", "cuarta", "quinta"].indexOf(
				ordinal,
			);
		return offered[index - 1] ?? null;
	}
	if (offered.length === 1 && /^si(?: por favor)?$/.test(text))
		return offered[0];
}

export function choice(
	text: string,
	offered: readonly Show[],
	parsed: ReturnType<typeof preferences>,
) {
	const { day, title, time, all } = parsed;
	if (day !== undefined || all || /\b(mejor|cambiar|prefiero|no)\b/.test(text))
		return;
	let matches: readonly Show[] = [];
	if (title && time === undefined)
		matches = offered.filter((show) =>
			normalize(show.title).includes(normalize(title)),
		);
	if (title === undefined && time?.from && time.from.time === time.to?.time)
		matches = offered.filter((show) => show.time === time.from?.time);
	if (matches.length === 1) return matches[0];
}
