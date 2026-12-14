import type { Pool, PoolClient } from "pg";
import type { ChannelAuth, Command } from "./auth.ts";
import type { Reservation, Result } from "./contracts.ts";
import { catalog, type DatabaseMode, transaction } from "./inventory.ts";

export { createInventory } from "./inventory.ts";

type Hold = Extract<Command, { kind: "hold" }>;
const demoStates = {
	demo_pay: "pending",
	demo_approve: "confirmed",
	demo_reject: "rejected",
	demo_expire: "expired",
} as const;
type DemoAction = keyof typeof demoStates;
type Row = Omit<Reservation, "state" | "expiresAt" | "receipt"> & {
	expiresAt: Date;
	closed: "changed" | "cancelled" | null;
	payment: (typeof demoStates)[DemoAction] | null;
};
type Clock = () => Date | Promise<Date>;

async function databaseTime(db: PoolClient): Promise<Date> {
	const {
		rows: [row],
	} = await db.query<{ at: Date }>("SELECT clock_timestamp() AS at");
	if (!row) throw new Error("Reloj de inventario no disponible");
	return row.at;
}

async function lookup(
	db: PoolClient,
	owner: string,
	now: Date,
	reference?: string,
): Promise<Reservation | undefined> {
	const {
		rows: [row],
	} = await db.query<Row>(
		`
 SELECT reference, request_key AS "requestKey", show_id AS "showId", seats, amount AS "amountMinor",
        currency, expires_at AS "expiresAt", closed, demo_payment AS payment
 FROM reservations JOIN hold_requests USING (owner,reference)
 WHERE owner=$1 AND ($2::text IS NULL OR reference::text=$2)
 ORDER BY id DESC LIMIT 1`,
		[owner, reference ?? null],
	);
	if (!row) return;
	const { expiresAt, closed, payment, ...details } = row;
	const recorded = closed ?? payment ?? "held";
	const state =
		(recorded === "held" || recorded === "pending") && expiresAt <= now
			? "expired"
			: recorded;
	return {
		...details,
		expiresAt: expiresAt.toISOString(),
		state,
		...(state === "expired" &&
		payment &&
		/^mp_[a-f0-9]{64}$/.test(row.requestKey)
			? { paymentReview: true as const }
			: {}),
		...(state === "confirmed" ? { receipt: `DEMO-${row.reference}` } : {}),
	};
}

async function conflict(
	db: PoolClient,
	now: Date,
	showId: string,
): Promise<Result> {
	const [show] = await catalog(db, now, showId);
	return { kind: "conflict", freeSeats: [...(show?.freeSeats ?? [])] };
}

type Allocation =
	| { kind: "reservation"; reference: string }
	| { kind: "conflict"; freeSeats: string[] }
	| { kind: "already_held" | "invalid" };

async function allocate(
	db: PoolClient,
	owner: string,
	showId: string,
	seats: string[],
	clock: Clock,
): Promise<Allocation> {
	if (
		seats.length < 1 ||
		seats.length > 2 ||
		new Set(seats).size !== seats.length
	)
		return { kind: "invalid" };
	// Primero adquirir todas las filas en orden estable. La siguiente sentencia
	// ya verá los commits de los competidores que nos hicieron esperar.
	const locked = await db.query(
		`SELECT code FROM seats WHERE show_id=$1 AND code=ANY($2::text[]) ORDER BY code FOR UPDATE`,
		[showId, seats],
	);
	if (locked.rowCount !== seats.length) return { kind: "invalid" };
	const now = await clock();
	const active = await lookup(db, owner, now);
	if (active?.state === "held" || active?.state === "pending")
		return { kind: "already_held" };
	const [show] = await catalog(db, now, showId);
	if (!show) return { kind: "invalid" };
	if (!seats.every((s) => show.freeSeats.includes(s)))
		return { kind: "conflict", freeSeats: [...show.freeSeats] };
	const {
		rows: [created],
	} = await db.query<{ id: string; reference: string }>(
		`
 INSERT INTO reservations(owner,show_id,seats,amount,currency,expires_at)
 SELECT $1,id,$3::text[],unit_price*cardinality($3::text[]),currency,
        LEAST(starts_at,$4::timestamptz+interval '10 minutes')
 FROM shows WHERE id=$2 RETURNING id,reference`,
		[owner, showId, seats, now],
	);
	if (!created) throw new Error("No se creó el apartado");
	const assigned = await db.query(
		`UPDATE seats SET reservation_id=$1
 WHERE show_id=$2 AND code=ANY($3::text[])`,
		[created.id, showId, seats],
	);
	if (assigned.rowCount !== seats.length)
		throw new Error("Asignación incompleta");
	return { kind: "reservation", reference: created.reference };
}

type Receipt = {
	selection: string;
	outcome: "reservation" | "invalid" | "conflict" | "already_held";
	reference: string | null;
};

async function hold(
	db: PoolClient,
	owner: string,
	request: Hold,
	clock: Clock,
): Promise<Result> {
	const { key, showId } = request;
	const seats = [...request.seats].sort();
	const selection = JSON.stringify([showId, seats]);
	const {
		rows: [receipt],
	} = await db.query<Receipt>(
		`
 SELECT selection,outcome,reference FROM hold_requests WHERE owner=$1 AND request_key=$2`,
		[owner, key],
	);
	if (receipt) {
		if (receipt.selection !== selection) return { kind: "key_reused" };
		if (receipt.outcome === "conflict")
			return conflict(db, await clock(), showId);
		if (receipt.outcome !== "reservation") return { kind: receipt.outcome };
		if (!receipt.reference) throw new Error("Falta referencia");
		const reservation = await lookup(
			db,
			owner,
			await clock(),
			receipt.reference,
		);
		if (!reservation) throw new Error("Referencia incoherente");
		return { kind: "reservation", reservation };
	}
	// El vencimiento libera el asiento, pero la pasarela aún podría aceptar la orden.
	// Esta marca persiste aunque se pierda la sesión en el simulador.
	const review = await db.query(
		`SELECT 1 FROM reservations r JOIN hold_requests h USING (owner,reference)
		WHERE owner=$1 AND r.show_id=$2 AND h.request_key ~ '^mp_[a-f0-9]{64}$'
		AND r.demo_payment='expired' LIMIT 1`,
		[owner, showId],
	);
	if (review.rowCount) return { kind: "payment_review" };
	const result = await allocate(db, owner, showId, seats, clock);
	await db.query(
		`INSERT INTO hold_requests(owner,request_key,selection,outcome,reference)
 VALUES ($1,$2,$3,$4,$5)`,
		[
			owner,
			key,
			selection,
			result.kind,
			result.kind === "reservation" ? result.reference : null,
		],
	);
	if (result.kind !== "reservation") return result;
	const reservation = await lookup(db, owner, await clock(), result.reference);
	if (!reservation) throw new Error("No se recuperó el apartado");
	return { kind: "reservation", reservation };
}

async function simulate(
	db: PoolClient,
	owner: string,
	action: DemoAction,
	reservation: Reservation,
	clock: Clock,
): Promise<Result> {
	const from = action === "demo_pay" ? "held" : "pending";
	if (reservation.state !== from) return { kind: "reservation", reservation };
	const { reference } = reservation;
	// Usar el orden del apartado y bloquear también la reserva. Si otra conexión
	// recuperó una plaza durante la espera, nunca escribir sobre su asignación.
	const locked = await db.query<{ assigned: boolean | null }>(
		`WITH target AS (
 SELECT id, show_id, seats FROM reservations
 WHERE owner=$1 AND reference=$2 FOR UPDATE
 )
 SELECT p.reservation_id=r.id AS assigned
 FROM target r JOIN seats p ON p.show_id=r.show_id AND p.code=ANY(r.seats)
 ORDER BY p.code FOR UPDATE OF p`,
		[owner, reference],
	);
	const now = await clock();
	if (Date.parse(reservation.expiresAt) <= now.getTime() || !locked.rowCount) {
		// La reserva puede haber vencido mientras esperábamos por las butacas.
		await db.query(
			`UPDATE reservations SET demo_payment='expired' WHERE owner=$1
			 AND reference=$2 AND demo_payment='pending' AND expires_at<=$3`,
			[owner, reference, now],
		);
		const current = await lookup(db, owner, now, reference);
		return current
			? { kind: "reservation", reservation: current }
			: { kind: "unavailable" };
	}
	if (
		locked.rowCount !== reservation.seats.length ||
		!locked.rows.every((row) => row.assigned)
	)
		return { kind: "unavailable" };
	const updated = await db.query(
		`UPDATE reservations SET demo_payment=$3
 WHERE owner=$1 AND reference=$2 AND closed IS NULL AND expires_at>$4
   AND demo_payment IS NOT DISTINCT FROM $5`,
		[owner, reference, demoStates[action], now, from === "held" ? null : from],
	);
	if (updated.rowCount !== 1) throw new Error("Transición de prueba inválida");
	const result = await lookup(db, owner, await clock(), reference);
	if (!result) throw new Error("Falta la reserva de prueba");
	if (
		action === "demo_pay" &&
		result.state === "pending" &&
		/^mp_[a-f0-9]{64}$/.test(result.requestKey)
	)
		return { kind: "reservation", reservation: result, paymentStarted: true };
	return { kind: "reservation", reservation: result };
}

async function execute(
	db: PoolClient,
	owner: string,
	command: Command,
	clock: Clock,
	requireNativeHolds: boolean,
): Promise<Result> {
	// Serializar cambios del mismo titular también cuando aún no tiene filas.
	// Las claves de titulares distintos nunca sustituyen el control de acceso.
	if (command.kind !== "status" && command.kind !== "catalog")
		await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [
			owner,
		]);
	// Solo la cartelera necesita todas las funciones. Las demás operaciones
	// esperan únicamente por el titular o por la función que se va a apartar.
	let at = await clock();
	for (;;) {
		const {
			rows: [check],
		} = await db.query<{ had_due: boolean }>(
			`WITH due AS MATERIALIZED (
			 SELECT id FROM reservations WHERE demo_payment='pending' AND expires_at<=$1
			 AND ($2::text IS NULL OR owner=$2 OR show_id=$3)
			 ), locked AS (
			 SELECT id FROM reservations WHERE id IN (SELECT id FROM due)
			 AND demo_payment='pending' ORDER BY expires_at,id FOR UPDATE
			 ), expired AS (
			 UPDATE reservations r SET demo_payment='expired' FROM locked WHERE r.id=locked.id
			 )
			 SELECT EXISTS (SELECT FROM due) AS had_due`,
			[
				at,
				command.kind === "catalog" ? null : owner,
				command.kind === "hold" ? command.showId : null,
			],
		);
		if (!check?.had_due) break;
		// Los nuevos vencimientos siguen al último plazo bloqueado, incluso
		// si una función anterior acortó el plazo de un apartado más reciente.
		const after = await clock();
		if (after <= at) break;
		at = after;
	}
	if (command.kind === "catalog")
		return { kind: "catalog", shows: await catalog(db, at) };
	if (command.kind === "hold") return hold(db, owner, command, clock);
	const reservation = await lookup(db, owner, at, command.reference);
	if (!reservation) return { kind: "not_found" };
	if (command.kind === "status") return { kind: "reservation", reservation };
	if (
		requireNativeHolds &&
		command.kind === "demo_pay" &&
		!/^mp_[a-f0-9]{64}$/.test(reservation.requestKey)
	)
		return { kind: "reservation", reservation };
	if (command.kind !== "change" && command.kind !== "cancel")
		return simulate(db, owner, command.kind, reservation, clock);
	if (reservation.state !== "held") return { kind: "reservation", reservation };
	const state = command.kind === "change" ? "changed" : "cancelled";
	// Las butacas quedan libres al cerrar esta referencia. No se modifica el
	// puntero de una butaca que otra reserva haya recuperado por vencimiento.
	const updated = await db.query(
		`UPDATE reservations SET closed=$3 WHERE owner=$1 AND reference=$2
 AND closed IS NULL AND demo_payment IS NULL AND expires_at>$4`,
		[owner, reservation.reference, state, await clock()],
	);
	return {
		kind: "reservation",
		reservation: {
			...reservation,
			state: updated.rowCount ? state : "expired",
		},
	};
}

export function reservationService(
	pool: Pool,
	auth: Pick<ChannelAuth, "verify">,
	clock: () => Date = () => new Date(),
	mode: DatabaseMode = "local",
	requireNativeHolds = false,
) {
	return async (request: unknown): Promise<Result> => {
		const verified = auth.verify(request, clock());
		if (!verified) return { kind: "unauthorized" };
		try {
			return await transaction(
				pool,
				// La hora de la firma pertenece al canal. Los plazos compartidos
				// se calculan en la misma base de datos que valida las transiciones.
				(db) =>
					execute(
						db,
						verified.owner,
						verified.command,
						mode === "supabase" ? () => databaseTime(db) : clock,
						requireNativeHolds,
					),
				mode,
			);
		} catch {
			// El resultado podría haberse confirmado antes de perder la conexión.
			// Reintentar con la misma clave permite recuperar el estado persistido.
			return { kind: "unavailable" };
		}
	};
}
