import type { Show } from "./catalog.ts";

export type Reservation = Readonly<{
	reference: string;
	// Correlación interna para el adaptador. No mostrar en el chat.
	requestKey: string;
	showId: string;
	seats: readonly string[];
	amountMinor: number;
	currency: "PEN";
	expiresAt: string;
	state:
		| "held"
		| "cancelled"
		| "changed"
		| "expired"
		| "pending"
		| "confirmed"
		| "rejected";
	// Comprobante ficticio, derivado de la referencia solo al confirmar.
	receipt?: string;
	paymentReview?: true;
}>;

export type Result =
	| { kind: "catalog"; shows: Show[] }
	| {
			kind: "reservation";
			reservation: Reservation;
			// Solo la transición inicial permite solicitar un enlace de pago.
			paymentStarted?: true;
	  }
	| { kind: "conflict"; freeSeats: string[] }
	| {
			kind:
				| "invalid"
				| "not_found"
				| "unauthorized"
				| "key_reused"
				| "payment_review"
				| "already_held"
				| "unavailable";
	  };
