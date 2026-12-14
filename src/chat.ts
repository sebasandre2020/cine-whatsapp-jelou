import { createInterface } from "node:readline";
import { DEMO_INSTANT, demoCatalog } from "./fixture.ts";
import { CinemaChat } from "./triage.ts";

const catalog = demoCatalog();
const chat = new CinemaChat(catalog);
const now = new Date(DEMO_INSTANT);
const scope = { channel: "local", contact: "demo" };
const terminal = createInterface({
	input: process.stdin,
	output: process.stdout,
	prompt: "Tú > ",
});

console.log("Cine de prueba · 18 dic. 2026, 17:00 de Lima");
console.log(
	"La demo llega hasta elegir función y cantidad. Escribe «nueva búsqueda» para reiniciar o «salir» para terminar.",
);
if (process.stdin.isTTY) terminal.prompt();
for await (const line of terminal) {
	if (line.trim().toLowerCase() === "salir") break;
	const reply = chat.turn(scope, line, catalog, now);
	console.log(`Cine > ${reply.text}`);
	if (reply.selection)
		console.log(
			`[Fin de la demo · ${reply.selection.showId} · entradas ${reply.selection.quantity}]`,
		);
	if (process.stdin.isTTY) terminal.prompt();
}
