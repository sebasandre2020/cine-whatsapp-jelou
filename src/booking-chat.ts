import { randomUUID } from "node:crypto";
import type { Command } from "./auth.ts";
import type { Show } from "./catalog.ts";
import type { Reservation, Result } from "./contracts.ts";
import { showDetails } from "./messages.ts";
import { plain, preferences } from "./preferences.ts";
import { CinemaChat } from "./triage.ts";

type Send = (command: Command) => Promise<Result>;
type Draft = { showId: string; quantity: number; seats: string[] };
type Hold = Extract<Command, { kind: "hold" }>;
type Release = Extract<Command, { kind: "cancel" | "change" }>;
const scope = { channel: "terminal", contact: "local" };
const retry =
	"No pude comprobar el estado. Escribe «mi reserva» antes de continuar.";
const unavailable =
	"Ya no quedan suficientes butacas. Escribe «ver todo» para elegir otra función.";
const deadline = new Intl.DateTimeFormat("es-PE", {
	timeZone: "America/Lima",
	hour: "2-digit",
	minute: "2-digit",
	hourCycle: "h23",
});
const messages = {
	cancelled: "Apartado cancelado.",
	changed: "Liberé las butacas para que puedas cambiar de función.",
	expired: "El apartado venció.",
	pending:
		"Pago simulado pendiente. Escribe «mi reserva» para consultar el estado.",
	rejected: "Pago simulado rechazado. Se liberaron las butacas.",
};

function outcome({ state, receipt }: Reservation) {
	if (state === "held") return retry;
	if (state === "confirmed")
		return receipt
			? `Reserva de prueba confirmada. Comprobante ficticio ${receipt}. Sin cobro real ni emisión de entradas.`
			: retry;
	return messages[state];
}

function summary(reservation: Reservation, shows: readonly Show[]) {
	const show = shows.find((s) => s.id === reservation.showId);
	if (!show) return retry;
	const total = (reservation.amountMinor / 100).toFixed(2).replace(".", ",");
	return [
		`🎟️ Apartado de prueba · ${reservation.reference}`,
		showDetails(show),
		`Butacas ${reservation.seats.join(" y ")} · Total S/ ${total}.`,
		`Apartado hasta las ${deadline.format(new Date(reservation.expiresAt))} de Lima.`,
		"Escribe «cambiar» o «cancelar». El pago aún no está integrado.",
	].join("\n");
}

// El adaptador liga una instancia a un solo titular. La selección parcial vive
// en la conversación. El estado del apartado siempre procede del servicio.
export class BookingChat {
	#send: Send;
	#chat?: CinemaChat;
	#draft: Draft | undefined;
	#confirm: Release | undefined;
	#last: string | undefined;
	#pending: Hold | undefined;
	constructor(send: Send) {
		this.#send = send;
	}

	async turn(input: string, now: Date): Promise<string> {
		const text = plain(input);
		// Un «sí» solo responde al turno inmediatamente anterior, incluso si
		// la comprobación del titular o del catálogo falla durante este turno.
		const confirm = this.#confirm;
		this.#confirm = undefined;
		try {
			const status = await this.#send({ kind: "status" });
			if (status.kind !== "reservation" && status.kind !== "not_found")
				return retry;
			const reservation =
				status.kind === "reservation" ? status.reservation : undefined;
			const catalog = await this.#send({ kind: "catalog" });
			if (catalog.kind !== "catalog") return retry;
			const shows = catalog.shows;
			this.#chat ??= new CinemaChat(shows);

			if (reservation?.state === "pending") {
				this.#last = reservation.reference;
				this.#draft = this.#pending = undefined;
				return messages.pending;
			}
			if (reservation?.state === "held") {
				this.#last = reservation.reference;
				this.#draft = this.#pending = undefined;
				const reply = this.#chat.turn(scope, input, shows, now, {
					kind: "held",
					reference: reservation.reference,
				});
				if (text === "cancelar") {
					this.#confirm = { kind: "cancel", reference: reservation.reference };
					return `¿Quieres cancelar el apartado ${reservation.reference} y liberar sus butacas?`;
				}
				if (reply.kind === "confirmChange") {
					this.#confirm = { kind: "change", reference: reservation.reference };
					return reply.text;
				}
				if (
					confirm?.reference === reservation.reference &&
					/^si(?: por favor)?$/.test(text) &&
					(confirm.kind === "cancel" || reply.kind === "change")
				) {
					const result = await this.#send(confirm);
					if (
						result.kind !== "reservation" ||
						result.reservation.state === "held"
					)
						return retry;
					if (result.reservation.state === "pending") return messages.pending;
					this.#last = undefined;
					return `${outcome(result.reservation)} Escribe «actualizar» para ver las funciones.`;
				}
				return summary(reservation, shows);
			}
			if (this.#last || /\bmi reserva\b/.test(text)) {
				this.#last = undefined;
				if (this.#pending && this.#pending.key !== reservation?.requestKey)
					return "Todavía no pude confirmar este apartado. Escribe «reintentar» para comprobar la misma selección.";
				this.#pending = undefined;
				return reservation
					? `${outcome(reservation)} Escribe «ver todo» para volver a elegir.`
					: "No encontré un apartado para este chat.";
			}
			if (this.#pending) {
				if (text !== "reintentar")
					return "Escribe «reintentar» para comprobar la selección pendiente.";
				return await this.#hold(this.#pending, shows);
			}
			if (this.#draft) {
				if (text === "cancelar" || text === "cambiar") {
					this.#draft = undefined;
					return "Descarté la selección. Escribe «actualizar» para elegir una función.";
				}
				// Las correcciones vuelven al triaje. Nunca completar la selección
				// de la función anterior después de un cambio de preferencia.
				const correction = preferences(
					text,
					{},
					shows.map((s) => s.title),
					now,
				);
				if (
					!correction.changed &&
					!/^(nueva busqueda|cartelera|actualizar)$/.test(text)
				)
					return await this.#pick(this.#draft, text, shows);
				this.#draft = undefined;
			}
			const reply = this.#chat.turn(scope, input, shows, now);
			if (!reply.selection) return reply.text;
			this.#draft = { ...reply.selection, seats: [] };
			const show = shows.find((s) => s.id === reply.selection?.showId);
			return `${reply.text}\nLibres · ${show?.freeSeats.join(", ")}.`;
		} catch {
			return this.#pending
				? "No recibí respuesta. Escribe «reintentar» para recuperar tu apartado."
				: retry;
		}
	}

	async #pick(draft: Draft, text: string, shows: Show[]) {
		const free = shows.find((s) => s.id === draft.showId)?.freeSeats ?? [];
		if (free.length < draft.quantity) {
			this.#draft = undefined;
			return unavailable;
		}
		if (draft.seats.some((s) => !free.includes(s))) {
			draft.seats = [];
			return `Cambió el cupo. Vuelve a elegir entre ${free.join(", ")}.`;
		}
		const seat = text.toUpperCase();
		const remaining = free.filter((s) => !draft.seats.includes(s));
		if (!remaining.includes(seat))
			return `Elige una sola butaca libre, sin repetir. Disponibles · ${remaining.join(", ")}.`;
		draft.seats.push(seat);
		if (draft.seats.length < draft.quantity)
			return `Elegiste ${seat}. ¿Qué otra butaca prefieres?`;
		this.#draft = undefined;
		this.#pending = {
			kind: "hold",
			showId: draft.showId,
			seats: draft.seats,
			key: randomUUID(),
		};
		return this.#hold(this.#pending, shows);
	}

	async #hold(command: Hold, shows: Show[]) {
		const result = await this.#send(command);
		if (result.kind === "unavailable")
			return "No recibí respuesta. Escribe «reintentar» para recuperar tu apartado.";
		this.#pending = undefined;
		if (result.kind === "conflict") {
			if (result.freeSeats.length < command.seats.length) return unavailable;
			this.#draft = {
				showId: command.showId,
				quantity: command.seats.length,
				seats: [],
			};
			return `Cambió el cupo. Elige de nuevo una butaca a la vez entre ${result.freeSeats.join(", ")}.`;
		}
		if (result.kind !== "reservation") return retry;
		const { reservation } = result;
		if (reservation.state !== "held") return outcome(reservation);
		this.#last = reservation.reference;
		return summary(reservation, shows);
	}
}
