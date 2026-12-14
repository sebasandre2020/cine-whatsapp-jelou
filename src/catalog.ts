export type Show = Readonly<{
	id: string;
	title: string;
	day: string;
	time: string;
	room: string;
	freeSeats: readonly string[];
	unitPriceMinor: number;
	currency: "PEN";
}>;

type Bound = Readonly<{ time: string; inclusive: boolean }>;
export type Filters = Readonly<{
	day?: string;
	title?: string;
	from?: Bound;
	to?: Bound;
	quantity?: number;
}>;

export type SearchResult =
	| { kind: "results"; shows: readonly Show[] }
	| { kind: "ambiguous"; titles: string[] }
	| { kind: "invalid"; field: "day" | "time" | "quantity" | "title" }
	| { kind: "unavailable" };

const lima = new Intl.DateTimeFormat("en-CA", {
	timeZone: "America/Lima",
	year: "numeric",
	month: "2-digit",
	day: "2-digit",
	hourCycle: "h23",
	hour: "2-digit",
	minute: "2-digit",
});

function localMinute(now: Date) {
	const parts = Object.fromEntries(
		lima.formatToParts(now).map(({ type, value }) => [type, value]),
	);
	return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

export function validDay(day: string): boolean {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
	const date = new Date(day);
	return Number.isFinite(date.getTime()) && date.toISOString().startsWith(day);
}

export function normalize(text: string) {
	return text
		.normalize("NFD")
		.replace(/\p{M}/gu, "")
		.trim()
		.replace(/\s+/g, " ")
		.toLowerCase();
}

function validTime({ time, inclusive }: Bound) {
	return (
		typeof inclusive === "boolean" && /^([01]\d|2[0-3]):[0-5]\d$/.test(time)
	);
}

export function searchShows(
	catalog: readonly Show[] | null,
	filters: Filters,
	now: Date,
): SearchResult {
	if (!catalog || !Number.isFinite(now.getTime()))
		return { kind: "unavailable" };
	const { day, title, from, to, quantity = 1 } = filters;
	if (quantity !== 1 && quantity !== 2)
		return { kind: "invalid", field: "quantity" };
	if (day !== undefined && !validDay(day))
		return { kind: "invalid", field: "day" };
	if (
		(from && !validTime(from)) ||
		(to && !validTime(to)) ||
		(from && to && from.time > to.time)
	)
		return { kind: "invalid", field: "time" };
	const query = title === undefined ? undefined : normalize(title);
	if (query === "") return { kind: "invalid", field: "title" };

	const minute = localMinute(now);
	const available = catalog
		.map((show) => ({ ...show, freeSeats: [...new Set(show.freeSeats)] }))
		.filter((show) => {
			if (
				show.freeSeats.length < quantity ||
				`${show.day}T${show.time}` <= minute
			)
				return false;
			if (day && show.day !== day) return false;
			if (
				from &&
				(show.time < from.time || (!from.inclusive && show.time === from.time))
			)
				return false;
			if (
				to &&
				(show.time > to.time || (!to.inclusive && show.time === to.time))
			)
				return false;
			return true;
		})
		.sort(
			(a, b) =>
				a.day.localeCompare(b.day) ||
				a.time.localeCompare(b.time) ||
				a.id.localeCompare(b.id),
		);

	if (query === undefined) return { kind: "results", shows: available };
	const exact = catalog.some((show) => normalize(show.title) === query);
	const candidates = new Map<string, string>();
	const matches = available.filter((show) => {
		const key = normalize(show.title);
		if (exact ? key !== query : !key.includes(query)) return false;
		if (!candidates.has(key)) candidates.set(key, show.title);
		return true;
	});
	if (candidates.size > 1)
		return { kind: "ambiguous", titles: [...candidates.values()] };
	return { kind: "results", shows: matches };
}
