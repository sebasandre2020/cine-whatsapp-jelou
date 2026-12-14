import { createHmac, timingSafeEqual } from "node:crypto";

export type Identity = { channel: string; contact: string };
export type Command =
	| { kind: "catalog" }
	| { kind: "hold"; showId: string; seats: readonly string[]; key: string }
	| { kind: "status"; reference?: string }
	| {
			kind: "demo_pay" | "demo_approve" | "demo_reject" | "demo_expire";
			reference: string;
	  }
	| { kind: "cancel" | "change"; reference: string };
export type SignedRequest = { body: string; signature: string };
type Verified = { owner: string; command: Command };

function fields<K extends string>(
	value: unknown,
	...keys: K[]
): value is Record<K, unknown> {
	return (
		typeof value === "object" &&
		value !== null &&
		!Array.isArray(value) &&
		Object.keys(value).length === keys.length &&
		keys.every((key) => Object.hasOwn(value, key))
	);
}

function identifier(value: unknown, limit = 128): value is string {
	return (
		typeof value === "string" &&
		value.length > 0 &&
		value.length <= limit &&
		value.trim() === value &&
		!/\p{C}/u.test(value)
	);
}

export function commandValid(command: unknown): command is Command {
	if (typeof command !== "object" || !command || !("kind" in command))
		return false;
	switch (command.kind) {
		case "catalog":
			return fields(command, "kind");
		case "hold":
			return (
				fields(command, "kind", "showId", "seats", "key") &&
				identifier(command.showId) &&
				identifier(command.key) &&
				Array.isArray(command.seats) &&
				command.seats.length <= 8 &&
				command.seats.every((s) => identifier(s, 16))
			);
		case "status":
			return fields(command, "kind") || withReference(command);
		case "cancel":
		case "change":
		case "demo_pay":
		case "demo_approve":
		case "demo_reject":
		case "demo_expire":
			return withReference(command);
		default:
			return false;
	}
}

function withReference(command: unknown) {
	return fields(command, "kind", "reference") && identifier(command.reference);
}

// Contrato local de confianza. Solo el adaptador que identificó al contacto firma.
// Nunca enviar el secreto, el cuerpo o la firma al chat ni al inventario.
export class ChannelAuth {
	readonly #secret: Buffer;
	constructor(secret: Buffer) {
		if (!Buffer.isBuffer(secret) || secret.length < 32)
			throw new RangeError("La clave del canal requiere al menos 32 bytes");
		this.#secret = Buffer.from(secret);
	}

	#mac(domain: "request" | "owner", data: string) {
		return createHmac("sha256", this.#secret)
			.update(domain)
			.update("\0")
			.update(data)
			.digest();
	}

	sign(
		{ channel, contact }: Identity,
		command: Command,
		now: Date,
	): SignedRequest {
		const body = JSON.stringify({
			version: 1,
			channel,
			contact,
			issuedAt: now.getTime(),
			command,
		});
		return { body, signature: this.#mac("request", body).toString("hex") };
	}

	verify(request: unknown, now: Date): Verified | null {
		if (!fields(request, "body", "signature")) return null;
		const { body, signature } = request;
		if (
			typeof body !== "string" ||
			body.length > 4096 ||
			/\p{Cs}/u.test(body) ||
			typeof signature !== "string" ||
			!/^[0-9a-f]{64}$/.test(signature) ||
			!timingSafeEqual(
				this.#mac("request", body),
				Buffer.from(signature, "hex"),
			)
		)
			return null;

		let payload: unknown;
		try {
			payload = JSON.parse(body);
		} catch {
			return null;
		}
		if (
			!fields(payload, "version", "channel", "contact", "issuedAt", "command")
		)
			return null;
		const { version, channel, contact, issuedAt, command } = payload;
		if (
			version !== 1 ||
			!identifier(channel) ||
			!identifier(contact) ||
			!commandValid(command) ||
			typeof issuedAt !== "number" ||
			!Number.isSafeInteger(issuedAt)
		)
			return null;
		const age = now.getTime() - issuedAt;
		if (!(age >= 0 && age < 60_000)) return null;

		const owner = this.#mac(
			"owner",
			JSON.stringify([channel, contact]),
		).toString("hex");
		return { owner, command };
	}
}
