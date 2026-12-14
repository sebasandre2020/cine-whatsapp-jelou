import {
	type Attempt,
	approvalInput,
	type Branch,
	eventReference,
	orderKey,
	output,
	pendingText,
	review,
} from "./studio-checkout.ts";

declare const BRANCH: Branch;
declare const ORIGIN: string;
declare const SIGN_NAME: string;
declare const $context: {
	get(key: string): string;
	set(key: string, value: string): void;
};
declare const $memory: {
	getJson(key: string, fallback: object): unknown;
	setJson(key: string, value: unknown, ttl: number): void;
};
declare const $user: { get(key: "id"): unknown };
declare const $secret: { get(key: string): Promise<string> };
declare const $utils: {
	crypto: {
		createHmac(
			algorithm: string,
			key: string,
		): { update(data: string): { digest(format: "hex"): string } };
	};
};

$context.set("cineResolver", "no");
$context.set("cineUsarIA", "no");
$context.set("cineTexto", review);
const id = $user.get("id");
const secret = await $secret.get(SIGN_NAME);
if (
	typeof id !== "string" ||
	!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id) ||
	typeof secret !== "string" ||
	!/^[a-f0-9]{64}$/.test(secret)
)
	throw new Error("Sesión de pago incompleta");
const hmac = (message: string) =>
	$utils.crypto.createHmac("sha256", secret).update(message).digest("hex");
const session = hmac(`cine-session-v2:${ORIGIN}:${id}`);
const chatKey = `cineV2${session.slice(0, 24)}`;
const { state } = $memory.getJson(chatKey, {}) as {
	state?: { active?: { reference: string; state: string } };
};
const now = Date.now();
const raw = $memory.getJson("cinePagoNativo", {});
$memory.setJson("cinePagoNativo", {}, 60);
const ref =
	eventReference(raw) ??
	($context.get("cineReferencia") ||
		(BRANCH === "approved" && state?.active?.state === "pending"
			? state.active.reference
			: undefined));
const key = orderKey(ref || "");
const record = (ref ? $memory.getJson(key, {}) : {}) as Attempt;
if (
	record?.reference &&
	record.session === session &&
	record.reference === ref
) {
	const event =
		BRANCH === "approved" && record.demo
			? approvalInput(raw, $context.get("webhook_response"), record, hmac, now)
			: raw;
	const { command, attempt } = output(
		BRANCH,
		session,
		record,
		event,
		now,
		hmac,
	);
	if (attempt) $memory.setJson(key, attempt, 86400);
	if (
		command &&
		state?.active?.reference === record.reference &&
		state.active.state === "pending" &&
		(command.kind === "demo_approve" || command.kind === "demo_reject")
	) {
		const time = String(now);
		const signature = hmac(
			JSON.stringify([
				"cine-sim-v2",
				ORIGIN,
				session,
				time,
				command.kind,
				command.reference,
			]),
		);
		$memory.setJson(chatKey, { state, command, time }, 3600);
		$context.set("cineSesion", session);
		$context.set("cineTiempo", time);
		$context.set("cineFirma", signature);
		$context.set("cineBody", JSON.stringify({ command }));
		$context.set("cineResolver", "si");
	} else {
		$context.set("cineTexto", pendingText(attempt, now));
	}
}
