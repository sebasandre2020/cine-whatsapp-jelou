import { type Show, validDay } from "./catalog.ts";

// El reloj de la demo es explícito. El catálogo real siempre recibirá la hora del servicio.
export const DEMO_INSTANT = "2026-12-18T17:00:00-05:00";

export function demoCatalog(firstDay = "2026-12-18"): Show[] {
	if (!validDay(firstDay)) throw new RangeError("Fecha de cartelera inválida");
	const next = new Date(firstDay);
	next.setUTCDate(next.getUTCDate() + 1);
	const secondDay = next.toISOString().slice(0, 10);
	const ola = "La última ola";
	const signal = "La última señal";

	function show(id: string, title: string, day: string, time: string): Show {
		return {
			id,
			title,
			day,
			time,
			room: "Sala 1",
			freeSeats: ["A1", "A2", "A3", "A4", "B1", "B2", "B3", "B4"],
			unitPriceMinor: 2000,
			currency: "PEN",
		};
	}

	return [
		show("F1", ola, firstDay, "18:00"),
		show("F2", signal, firstDay, "20:30"),
		show("F3", signal, secondDay, "15:30"),
		show("F4", signal, secondDay, "18:00"),
		show("F5", ola, secondDay, "20:30"),
	];
}
