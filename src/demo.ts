import { searchShows } from "./catalog.ts";
import { DEMO_INSTANT, demoCatalog } from "./fixture.ts";

const result = searchShows(demoCatalog(), {}, new Date(DEMO_INSTANT));
if (result.kind !== "results")
	throw new Error("Cartelera de prueba indisponible");
console.log("Cartelera de prueba · Sala 1 · Lima · 18 dic 2026, 17:00");
for (const show of result.shows) {
	console.log(
		[
			show.id,
			show.day,
			show.time,
			show.title,
			`${show.freeSeats.length} libres`,
			`${show.currency} ${(show.unitPriceMinor / 100).toFixed(2)}`,
		].join(" | "),
	);
}
