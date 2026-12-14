import { type Filters, validDay } from "./catalog.ts";

type Schedule = {
	day?: string | null;
	time?: Pick<Filters, "from" | "to"> | null;
	issue?: "day" | "time" | "both";
};

const lima = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Lima" });
const weekdays = "domingo lunes martes miercoles jueves viernes sabado".split(
	" ",
);
const relative = ["hoy", "manana", "pasado manana"];
const dates = new RegExp(
	[
		/\b(?:cualquier dia|hoy|pasado manana|(?<!\bla )manana)\b/.source,
		String.raw`\b(?:${weekdays.join("|")})\b`,
		/\b(?:\d{4}-\d{2}-\d{2}|\d{1,2}-\d{1,2}-\d{4}|\d{1,2}\/\d{1,2}(?:\/\d{4})?)\b/
			.source,
		/\b\d{1,2} (?:de )?dic(?:iembre)?(?: (?:de )?\d{4})?\b/.source,
	].join("|"),
	"g",
);
const pad = (value: number) => String(value).padStart(2, "0");

function calendarDay(token: string, today: string) {
	if (token === "cualquier dia") return null;
	if (/^\d{4}-/.test(token)) return token;
	if (/^\d/.test(token)) {
		const [day = "", month = "", year = today.slice(0, 4)] = token
			.replace(/ (?:de )?dic(?:iembre)?/, "/12")
			.split(/[/-]| (?:de )?/);
		return `${year}-${pad(Number(month))}-${pad(Number(day))}`;
	}
	// El calendario local ya está fijado. UTC solo se usa para sumar días.
	const date = new Date(today);
	const weekday = weekdays.indexOf(token);
	const days =
		weekday < 0
			? relative.indexOf(token)
			: (weekday - date.getUTCDay() + 7) % 7;
	date.setUTCDate(date.getUTCDate() + days);
	return date.toISOString().slice(0, 10);
}

const bound = (time: string, inclusive = true) => ({ time, inclusive });
const periods = new Map([
	["manana", { from: bound("06:00"), to: bound("12:00", false) }],
	["tarde", { from: bound("12:00"), to: bound("18:00", false) }],
	["noche", { from: bound("18:00") }],
]);
const words =
	"cero una dos tres cuatro cinco seis siete ocho nueve diez once doce".split(
		" ",
	);
const clock = new RegExp(
	/\b(?:(desde|despues de|hasta|antes de|entre) )?(?:(las?|a la) )?/.source +
		String.raw`(\d+|${words.join("|")})` +
		/(?::(\d+))?(?: ?([ap] ?m)| (?:de|por|en) la (manana|tarde|noche))?\b/
			.source,
	"g",
);

function clockToken(match: RegExpExecArray) {
	const [full, mode, article, raw = "", minutes, meridiem, period] = match;
	const suffix = meridiem ?? period;
	// Una cantidad o un ordinal aislado, como «la 2», no indica una hora.
	if (!mode && !minutes && !suffix && (!article || article === "la")) return [];
	return [
		{
			mode,
			raw,
			minutes,
			suffix,
			start: match.index,
			end: match.index + full.length,
		},
	];
}

function readHour(
	{ raw, minutes, suffix }: ReturnType<typeof clockToken>[number],
	context?: string,
) {
	let hour = /^\d/.test(raw) ? Number(raw) : words.indexOf(raw);
	if (hour > 23 || /^\d{3}/.test(raw)) return;
	if (minutes !== undefined && (minutes.length !== 2 || Number(minutes) > 59))
		return;
	const part = suffix ?? context;
	if (part && hour > 12) {
		if (part !== (hour < 18 ? "tarde" : "noche")) return;
	} else if (part) {
		if (hour < 1) return;
		hour = (hour % 12) + (/^(a|manana)/.test(part) ? 0 : 12);
	} else if (hour >= 1 && hour <= 12 && !minutes) return;
	return `${pad(hour)}:${minutes ?? "00"}`;
}

// Conservar solo la expresión horaria que falta aclarar, sin el mensaje completo.
export function pendingClock(text: string) {
	const [first, second, extra] = [...text.matchAll(clock)].flatMap(clockToken);
	if (
		!first ||
		extra ||
		first.minutes ||
		first.suffix ||
		Number(first.raw) > 12
	)
		return;
	if (
		second &&
		(first.mode !== "entre" ||
			text.slice(first.end, second.start).trim() !== "y")
	)
		return;
	if (!second && first.mode === "entre") return;
	const expression = text.slice(first.start, second?.end ?? first.end);
	if (/\d{3}/.test(expression)) return;
	return expression;
}

function parseTime(text: string, pending?: string): Schedule {
	const periodsFound = text.match(/\b(?:la manana|tarde|noche)\b/g) ?? [];
	const part = periodsFound[0]?.replace("la ", "");
	const [first, second, extra] = [...text.matchAll(clock)].flatMap(clockToken);
	if (!first) {
		if (periodsFound.length > 1) return { issue: "time" };
		if (pending && part) return parseTime(`${pending} de la ${part}`);
		const time = part && periods.get(part);
		if (time) return { time };
		if (/\b(otros horarios|cualquier (hora|horario))\b/.test(text))
			return { time: null };
		return {};
	}
	const start = readHour(first, second?.suffix ?? part);
	if (!start || extra) return { issue: "time" };
	const { mode } = first;
	if (second) {
		const between =
			mode === "entre" && text.slice(first.end, second.start).trim() === "y";
		const fromUntil = mode === "desde" && second.mode === "hasta";
		const range = !mode && text.slice(first.end, second.start).trim() === "a";
		if (!between && !fromUntil && !range) return { issue: "time" };
		const end = readHour(second, first.suffix ?? part);
		if (!end || end < start) return { issue: "time" };
		return { time: { from: bound(start), to: bound(end) } };
	}
	if (mode === "entre") return { issue: "time" };
	if (mode === "desde" || mode === "despues de")
		return { time: { from: bound(start, mode === "desde") } };
	if (mode === "hasta" || mode === "antes de")
		return { time: { to: bound(start, mode === "hasta") } };
	return { time: { from: bound(start), to: bound(start) } };
}

export function parseSchedule(
	text: string,
	now: Date,
	pending?: string,
): Schedule {
	// Ante la pregunta «¿por la mañana o por la noche?» una respuesta aislada
	// indica franja. En «mañana por la noche» el primer término sigue siendo día.
	if (pending && text === "manana") return parseTime("por la manana", pending);
	// «Para dos por la noche» tiene cantidad y franja, sin hora exacta.
	const withoutCount = text.replace(
		/\b(?:para|somos) (?:un[ao]?|dos|tres|\d+)\b(?![:/-]| ?[ap] ?m\b)/g,
		" ",
	);
	const result = parseTime(withoutCount.replace(dates, " "), pending);
	const tokens = text.match(dates);
	if (!tokens) return result;
	if (!Number.isFinite(now.getTime())) return { ...result, issue: "day" };
	const today = lima.format(now);
	const days = new Set(tokens.map((token) => calendarDay(token, today)));
	const [day] = days;
	if (days.size !== 1 || day === undefined || (day !== null && !validDay(day)))
		return { ...result, issue: result.issue === "time" ? "both" : "day" };
	return { ...result, day };
}
