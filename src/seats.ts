export type SeatDraft = {
	showId: string;
	quantity: number;
	seats: readonly string[];
	proposal?: { seats: readonly string[]; awaiting: boolean };
};

// Las dos filas se corresponden con la sala de demostración. La base comprueba
// las plazas de todas las solicitudes juntas en una sola transacción.
const inRoom = (code: string) => /^[AB][1-4]$/.test(code);

// Solo una elección expresa puede apartar. «No quiero A3» o «A3 o A4»
// contienen códigos, pero no representan una elección.
function choices(text: string) {
	const body = text
		.replace(
			/^(?:(?:quiero|dame|elijo|prefiero|ahora|me quedo con|reserva|aparta) )?(?:(?:las?|los?|el) )?(?:(?:butacas?|asientos?) )?/,
			"",
		)
		.replace(/ por favor$/, "")
		.replace(/ *\/ */g, " ");
	if (!/^[a-z]\d{1,3}(?: (?:y )?(?:(?:la|el) )?[a-z]\d{1,3})*$/.test(body))
		return;
	return body.toUpperCase().match(/[A-Z]\d{1,3}/g) ?? [];
}

export function chosenSeats(draft: SeatDraft, text: string) {
	// La propuesta solo puede confirmarse en el turno inmediatamente posterior,
	// aunque se pierda la respuesta del inventario al siguiente mensaje.
	const proposal = draft.proposal;
	if (proposal?.awaiting) {
		proposal.awaiting = false;
		if (/^si(?: por favor)?$/.test(text) && proposal.seats.every(inRoom))
			return proposal.seats;
	} else delete draft.proposal;
	const codes = choices(text);
	if (!codes?.every(inRoom)) return;
	const selected = codes.length === 1 ? [...draft.seats, ...codes] : codes;
	if (
		selected.length === draft.quantity &&
		new Set(selected).size === draft.quantity &&
		draft.seats.every((code) => selected.includes(code))
	)
		return selected;
}

function seatMap(draft: SeatDraft, free: readonly string[]) {
	const row = (letter: string) =>
		[1, 2, 3, 4]
			.map((column) => {
				const code = letter + column;
				if (!free.includes(code)) return "🟥—";
				return (draft.seats.includes(code) ? "🟦" : "🟩") + code;
			})
			.join("  ");
	return `*PANTALLA*\n${row("A")}\n${row("B")}\n🟩 Libre · 🟥 Ocupada${draft.seats.length ? " · 🟦 Elegida" : ""}`;
}

export function seatOptions(draft: SeatDraft, free: readonly string[]) {
	const available = free.filter((code) => !draft.seats.includes(code));
	const count = draft.quantity - draft.seats.length;
	const hint =
		count === 2
			? `Escribe ambas («${available.slice(0, 2).join(" y ")}»), una por mensaje o «dos juntas».`
			: `Escribe el código, por ejemplo «${available[0]}».`;
	return `${seatMap(draft, free)}\nDisponibles · ${available.join(", ")}.\n${hint}`;
}

function propose(draft: SeatDraft, seats: readonly string[]) {
	draft.proposal = { seats, awaiting: true };
	return `Te propongo ${seats.join(" y ")}. Aún no hay asientos apartados. Responde «sí» para apartar o elige otra opción.`;
}

function suggest(draft: SeatDraft, text: string, free: readonly string[]) {
	const row = /\bfila ([a-z])\b/.exec(text)?.[1]?.toUpperCase();
	const front = /\b(adelante|delante|primera fila|frente)\b/.test(text);
	const back = /\b(atras|fondo|ultima fila)\b/.test(text);
	const center = /\b(centro|medio|central(?:es)?|centrad[oa]s?)\b/.test(text);
	const aisle = /\bpasillo\b/.test(text);
	const together = /\b(junt[oa]s|consecutiv[oa]s|contigu[oa]s|al lado)\b/.test(
		text,
	);
	if (
		!row &&
		!front &&
		!back &&
		!center &&
		!aisle &&
		!together &&
		!/\b(cualquiera|mejores|mejor (?:asiento|butaca)|elige tu)\b/.test(text)
	)
		return;
	if (
		/\b(no|sin|excepto)\b/.test(text) ||
		/\bfila [a-z] .*\bfila [a-z]\b/.test(text) ||
		(front && back) ||
		(center && aisle) ||
		(row && ((front && row !== "A") || (back && row !== "B")))
	)
		return "¿Qué fila o posición prefieres? ";
	if (row && !/^[AB]$/.test(row)) return "La sala tiene filas A y B. ";
	if (
		/\b(0|[3-9]|\d\d+|cero|tres|cuatro|cinco|seis|siete|ocho|nueve|diez)\b/.test(
			text,
		) ||
		(draft.quantity === 1 && (together || /\b(dos|2)\b/.test(text))) ||
		(draft.quantity === 2 &&
			/^(?:quiero |dame )?(?:una?|1) (?!pasillo|lad[oa])/.test(text))
	)
		return `Pediste ${draft.quantity} entrada${draft.quantity === 1 ? "" : "s"}. Para cambiar la cantidad, escribe «una entrada» o «dos entradas». `;
	const target = row ?? (front ? "A" : back ? "B" : "");
	const options = free
		.filter((code) => inRoom(code) && code.startsWith(target))
		.sort();
	const column = (code: string) => Number(code[1]);
	const edge = (code: string) => /[14]$/.test(code);
	let best: string[] = [];
	let score = -1;
	// Preferir asientos contiguos y centrales. Los empates se resuelven por
	// fila y columna para que la misma disponibilidad dé la misma propuesta.
	for (const [i, first] of options.entries()) {
		const others = draft.quantity === 1 ? [""] : options.slice(i + 1);
		for (const second of others) {
			const adjacent =
				first[0] === second[0] && column(second) - column(first) === 1;
			const seats = second ? [first, second] : [first];
			if (
				(together && !adjacent) ||
				(center && seats.some(edge)) ||
				(aisle && !seats.some(edge)) ||
				!draft.seats.every((code) => seats.includes(code))
			)
				continue;
			const rank =
				(adjacent ? 3 : 0) + seats.filter((code) => !edge(code)).length;
			if (rank > score) {
				score = rank;
				best = seats;
			}
		}
	}
	return best.length
		? best
		: together
			? "No hay dos juntas con esa preferencia. "
			: "No hay plazas con esa preferencia. ";
}

function alternatives(
	draft: SeatDraft,
	free: readonly string[],
	avoid: readonly string[],
) {
	if (!avoid.length)
		return "¿Al lado de qué butaca? Indica un código del mapa. ";
	const rest = free.filter((code) => !avoid.includes(code));
	const sameRow = (code: string) =>
		avoid.some((previous) => code[0] === previous[0]);
	const next = rest.filter((code) =>
		avoid.some(
			(previous) =>
				code[0] === previous[0] &&
				Math.abs(Number(code[1]) - Number(previous[1])) <= draft.quantity,
		),
	);
	const find = (options: readonly string[]) =>
		suggest(
			{ ...draft, seats: [] },
			draft.quantity === 2 ? "juntas" : "cualquiera",
			options,
		);
	const side = find(next);
	if (Array.isArray(side)) return propose(draft, side);
	const other = find(rest.filter((code) => !sameRow(code)));
	return Array.isArray(other)
		? `Al lado no hay espacio suficiente. En otra fila hay sitio. ${propose(draft, other)}`
		: "No queda sitio al lado. Elige otra posición. ";
}

export function chooseSeats(
	draft: SeatDraft,
	text: string,
	free: readonly string[],
	correction: boolean,
) {
	const offered = draft.proposal?.seats;
	delete draft.proposal;
	const old = draft.seats.filter((code) => free.includes(code));
	const lost = old.length !== draft.seats.length;
	draft.seats = old;
	let message = lost
		? "Cambió el cupo. "
		: old.length
			? `Ya elegiste ${old[0]}. `
			: "";
	const codes = choices(text);
	const change =
		/^(?:mejor )?cambia(?:r|me)? (?:la )?([a-z]\d+) por (?:la )?([a-z]\d+)$/.exec(
			text,
		);
	const remove = /^(?:quita|retira|elimina)(?:r|me)? (?:la )?([a-z]\d+)$/.exec(
		text,
	);
	if (
		/^(?:no quiero esas?|otras? butacas?|cambiar (?:mis )?butacas?|borrar seleccion)$/.test(
			text,
		)
	) {
		draft.seats = [];
		message = "";
	} else if (change || remove) {
		const before = (change ?? remove)?.[1]?.toUpperCase() ?? "";
		const after = change?.[2]?.toUpperCase();
		const current = offered ?? old;
		if (!current.includes(before))
			message = "Esa butaca no está seleccionada. ";
		else if (after && !free.includes(after))
			message = `${after} no está disponible. `;
		else {
			const updated = current.flatMap((code) =>
				code !== before ? [code] : after ? [after] : [],
			);
			if (new Set(updated).size !== updated.length)
				message = "Esa butaca está repetida. ";
			else if (!updated.every((code) => free.includes(code)))
				message = "Cambió el cupo. ";
			else if (updated.length === draft.quantity)
				return propose(draft, updated);
			else {
				draft.seats = updated;
				message = after ? `Elegiste ${after}. ` : `Quité ${before}. `;
			}
		}
	} else if (codes?.length) {
		const unknown = codes.find((code) => !inRoom(code));
		const occupied = codes.find((code) => !free.includes(code));
		if (unknown) message = `${unknown} no existe en esta sala. `;
		else if (new Set(codes).size !== codes.length)
			message = "Esa butaca está repetida. ";
		else if (codes.length > draft.quantity)
			message = `Pediste ${draft.quantity} entrada${draft.quantity === 1 ? "" : "s"}. `;
		else if (occupied) message = `${occupied} está ocupada. `;
		else if (codes.length === draft.quantity) return propose(draft, codes);
		else if (!old.length && codes.length < draft.quantity) {
			draft.seats = codes;
			message = `Elegiste ${codes[0]}. `;
		}
	} else if (/\b(?:las?|los?|el) de al lado\b/.test(text)) {
		const answer = alternatives(draft, free, offered ?? old);
		if (draft.proposal) return answer;
		message = answer;
	} else if (
		/\b(?:no|ni) (?:tan |muy )?(?:cerca|adelante|delante)\b.*\b(?:tampoco|ni) (?:tan |muy )?atras\b/.test(
			text,
		)
	) {
		const explanation = "Solo hay dos filas. A está delante y B detrás. ";
		const back = suggest(draft, "centro fila b", free);
		const central = Array.isArray(back)
			? back
			: suggest(draft, "centro fila a", free);
		if (Array.isArray(central))
			return `${explanation}Hay sitio en el centro. ${propose(draft, central)}`;
		message = `${explanation}No hay sitio en el centro. `;
	} else {
		const suggestion = suggest(draft, text, free);
		if (Array.isArray(suggestion)) return propose(draft, suggestion);
		if (suggestion) message = suggestion;
		else if (correction) return;
		else if (!message) message = "Indica qué butaca prefieres. ";
	}
	const next = draft.seats.length ? "segunda" : "primera";
	return `${message}Elige tu ${next} butaca.\n${seatOptions(draft, free)}`;
}
