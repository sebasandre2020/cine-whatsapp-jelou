import { randomBytes } from "node:crypto";
import { createInterface } from "node:readline";
import { ChannelAuth } from "../src/auth.ts";
import { BookingChat } from "../src/booking-chat.ts";
import { DEMO_INSTANT, demoCatalog } from "../src/fixture.ts";
import { createInventory, reservationService } from "../src/reservations.ts";
import { withDatabase } from "./support/postgres.ts";

await withDatabase(async (pool) => {
	await createInventory(pool, demoCatalog());
	const auth = new ChannelAuth(randomBytes(32));
	let now = new Date(DEMO_INSTANT);
	const service = reservationService(pool, auth, () => now);
	const open = (contact: string) =>
		new BookingChat((command) =>
			service(auth.sign({ channel: "demo", contact }, command, now)),
		);
	const chats = { a: open("a"), b: open("b") };
	let active: "a" | "b" = "a";
	const terminal = createInterface({
		input: process.stdin,
		output: process.stdout,
	});
	terminal.on("SIGINT", () => terminal.close());
	console.log(
		"Cine de prueba · PostgreSQL temporal · 18 dic. 2026, 17:00 de Lima. Sin cobros.",
	);
	console.log(
		"Comandos de demo · /a o /b cambia de cliente, /reabrir reinicia su chat, /10 avanza diez minutos y /salir termina.",
	);
	const prompt = () => {
		if (process.stdin.isTTY) {
			terminal.setPrompt(`Cliente ${active.toUpperCase()} > `);
			terminal.prompt();
		}
	};
	prompt();
	for await (const line of terminal) {
		const input = line.trim().toLowerCase();
		if (input === "/salir") break;
		if (input === "/a" || input === "/b") {
			active = input === "/a" ? "a" : "b";
			console.log(`Cliente ${active.toUpperCase()}`);
		} else if (input === "/10") {
			now = new Date(now.getTime() + 600000);
			console.log(now.toLocaleString("es-PE", { timeZone: "America/Lima" }));
		} else if (input === "/reabrir") {
			chats[active] = open(active);
			console.log(
				"Chat reabierto. Escribe «mi reserva» para recuperar el apartado.",
			);
		} else console.log(await chats[active].turn(line, now));
		prompt();
	}
});
