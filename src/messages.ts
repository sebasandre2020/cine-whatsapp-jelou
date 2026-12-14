import { type Filters, type Show, validDay } from "./catalog.ts";

// El catálogo ya da el día civil de Lima. Evitar desplazarlo a la víspera.
const dates = new Intl.DateTimeFormat("es-PE", {
	day: "numeric",
	month: "short",
	year: "numeric",
	timeZone: "UTC",
});
const date = (day: string) => dates.format(new Date(day));
const clockTime = /^([01]\d|2[0-3]):[0-5]\d$/;
const tickets = (count: number) => (count === 1 ? "1 entrada" : "2 entradas");

function total(show: Show, count: number) {
	const cents = show.unitPriceMinor * count;
	if (
		(count !== 1 && count !== 2) ||
		!Number.isSafeInteger(show.unitPriceMinor) ||
		!Number.isSafeInteger(cents) ||
		cents <= 0 ||
		show.currency !== "PEN"
	)
		throw new RangeError("Importe de entradas inválido");
	return `S/ ${Math.floor(cents / 100)},${String(cents % 100).padStart(2, "0")}`;
}

export function showDetails(show: Show) {
	if (
		!show.title.trim() ||
		!show.room.trim() ||
		!validDay(show.day) ||
		!clockTime.test(show.time)
	)
		throw new RangeError("Faltan datos de la función");
	return `*${show.title}* · ${date(show.day)} · ${show.time}, Lima · ${show.room}`;
}

export function showList(shows: readonly Show[], quantity?: number): string {
	const first = shows[0];
	if (!first) return noResults({}, "none");
	const pricing =
		quantity === undefined
			? "Precio por entrada"
			: `Total por ${tickets(quantity)}`;
	if (shows.length === 1)
		return `🎬 ${showDetails(first)}\n${pricing} · ${total(first, quantity ?? 1)}. ¿Eliges esta función?`;
	const lines = [`🎬 Funciones en Lima · ${pricing}`];
	for (const [i, show] of shows.entries()) {
		if (shows[i - 1]?.day !== show.day) lines.push(`*${date(show.day)}*`);
		lines.push(
			`${i + 1}. ${show.time} · ${show.title} · ${total(show, quantity ?? 1)}`,
		);
	}
	return [...lines, "Elige por número o escribe el horario."].join("\n");
}

function schedule({ from, to }: Filters) {
	if (from?.inclusive && to?.inclusive && from.time === to.time)
		return `a las ${from.time}`;
	return [
		from && `${from.inclusive ? "desde" : "después de"} las ${from.time}`,
		to && `${to.inclusive ? "hasta" : "antes de"} las ${to.time}`,
	]
		.filter(Boolean)
		.join(" y ");
}

// El título debe venir de la cartelera, nunca del texto libre del contacto.
export function noResults(
	filters: Filters,
	relax: "time" | "day" | "title" | "none",
): string {
	const { title, day, quantity } = filters;
	const description = [
		"🎬 No encontré funciones",
		title && `de *${title}*`,
		"en Lima",
		day && `el ${date(day)}`,
		schedule(filters),
		quantity && `para ${tickets(quantity)}`,
	]
		.filter(Boolean)
		.join(" ");
	const prompts = {
		time: "¿Busco otros horarios?",
		day: "¿Busco otros días?",
		title: "¿Busco otras películas?",
		none: "Puedes consultar la cartelera más tarde.",
	};
	return `${description}.\n${prompts[relax]}`;
}

export function reservationMessage(
	kind: "summary" | "pending" | "confirmed" | "rejected" | "review",
	show: Show,
	seats: readonly string[],
	details: { expiresAt?: string; reference?: string },
): string {
	if (
		seats.some((seat) => !seat.trim()) ||
		new Set(seats).size !== seats.length
	)
		throw new RangeError("Butacas inválidas");
	const booking = `${showDetails(show)} · ${seats.join(" y ")}\nTotal ${total(show, seats.length)}.`;
	const { expiresAt, reference } = details;
	if ((kind === "confirmed" || kind === "review") && !reference?.trim())
		throw new RangeError("Falta la referencia");
	switch (kind) {
		case "summary":
			if (!expiresAt || !clockTime.test(expiresAt))
				throw new RangeError("Falta un vencimiento válido");
			return `🎟️ Resumen de prueba\n${booking} Apartado hasta las ${expiresAt} de Lima. ¿Pagar, cambiar o cancelar?`;
		case "pending":
			return `⏳ Pago de prueba pendiente\n${booking} Escribe «mi reserva» para consultar el estado. No vuelvas a pagar.`;
		case "rejected":
			return `Pago de prueba rechazado\n${booking} Puedes volver a elegir tus butacas.`;
		case "review":
			return `Pago de prueba en revisión · ${reference}\n${booking} No es una entrada. No vuelvas a pagar. Consulta «mi reserva».`;
		case "confirmed":
			return `✅ Reserva de prueba confirmada · ${reference}\n${booking} Escribe «mi reserva» para consultarla.`;
	}
}
