import { type Show, searchShows } from "./catalog.ts";
import { films } from "./films.ts";
import { plain, preferences } from "./preferences.ts";
import type { Session } from "./triage.ts";

export const paymentRequest =
	/^(?:pagar|quiero pagar|proceder al pago|mandame el (?:link|enlace)|enviame el (?:link|enlace)|ir a pagar)(?: por favor)?$/;
export const isReceipt =
	/\b(?:mis entradas|mis boletos|mi entrada|mi boleto|mi qr|mi comprobante|mi apartado|mi compra|que reserve|que asientos elegi|mi pago|me cobraron|ya pague|me rechazaron la tarjeta|te llego el pago|estado del pago|no me abre el enlace|se quedo cargando|reenvia\w* (?:el )?qr|enviamelo otra vez|volver a pagar|cuanto tiempo me queda|cuanto es en total|en que sala es|mis butacas)\b/;
export const changeSeat =
	/\b(?:cambia(?:r)?|modifica(?:r)?|otras?|nuevas?) (?:mis |de |las? )?(?:butacas?|asientos?)\b/;
export const changeFilm =
	/\b(?:otra pelicula|cambia(?:r)? (?:de |la )?pelicula|empezar de nuevo)\b/;
const positive =
	/^(?:dale|ok|vale|claro|de acuerdo|esa|esa esta bien|me quedo con esa|(?:perfecto )?vamos con esa|perfecto|confirmo|correcto|si quiero|si por favor)$/;
const clearSearch =
	/^(?:nueva busqueda|reiniciar demo|cancelar|empezar de nuevo|cartelera|ver todo)$/;

export function withCount(text: string) {
	if (/\bibamos a ser (?:3|tres) pero uno ya no viene\b/.test(text))
		return text.replace(
			/ibamos a ser (?:3|tres) pero uno ya no viene/,
			"dos entradas",
		);
	if (/\bno quiero (?:dos|2) entradas\b.*\bsolo una\b/.test(text))
		return text
			.replace(/no quiero (?:dos|2) entradas/, "una entrada")
			.replace(/solo una/, "");
	if (/\b(?:sin|no|nunca|excepto|ni)\b/.test(text)) return text;
	return text
		.replace(
			/\b(?:mi (?:novi[oa]|espos[oa]|amig[oa]) y yo|para mi (?:novi[oa]|espos[oa]|amig[oa]) y (?:para )?mi|voy con (?:un amigo|una amiga|mi novi[oa])|(?:mejor )?que sean (?:dos|2)|una para cada uno)\b/g,
			"dos entradas",
		)
		.replace(
			/\b(?:al final voy sol[ao]|para mi sol[ao]|solo para mi|voy sol[ao]|solo quiero una entrada)\b/g,
			"una entrada",
		);
}
const has = (text: string, w: string) => ` ${text} `.includes(` ${plain(w)} `);
function similar(a: string, b: string) {
	if (a === b) return true;
	if (a.length < 5 || Math.abs(a.length - b.length) > 1) return false;
	let i = 0;
	while (i < a.length && a[i] === b[i]) i++;
	if (a.length !== b.length)
		return a.length > b.length
			? a.slice(i + 1) === b.slice(i)
			: b.slice(i + 1) === a.slice(i);
	return (
		a.slice(i + 1) === b.slice(i + 1) ||
		(a[i] === b[i + 1] &&
			a[i + 1] === b[i] &&
			a.slice(i + 2) === b.slice(i + 2))
	);
}
function identify(text: string, shows: readonly Show[]) {
	const titles = [...new Set(shows.map((s) => s.title))];
	const exact = titles.filter(
		(t) =>
			has(text, t) ||
			films.find((f) => f.title === t)?.aliases.some((a) => has(text, a)),
	);
	if (exact.length) return exact;
	const words = text.split(" ");
	return titles.filter((t) => {
		const tokens = plain(t).split(" ");
		return words.some((_, i) =>
			tokens.every((v, j) => similar(v, words[i + j] ?? "")),
		);
	});
}
// Quitar primero los títulos negados para que la búsqueda por fragmentos no
// los vuelva a interpretar como la película elegida. Priorizar el alias largo.
function excludeTitles(input: string, shows: readonly Show[]) {
	const omitted = new Set<string>();
	if (!/\b(no|excepto|sin|salvo|menos|ni)\b/.test(input))
		return { text: input, omitted };
	let text = ` ${input} `;
	for (const title of new Set(shows.map((s) => s.title))) {
		const labels = [
			title,
			...(films.find((f) => f.title === title)?.aliases ?? []),
		]
			.map(plain)
			.sort((a, b) => b.length - a.length);
		for (const label of labels) {
			const index = text.indexOf(` ${label} `);
			if (index < 0) continue;
			const before = text.slice(0, index);
			const negative =
				/\b(?:no(?: quiero(?: ver)?| ver| sea(?: de)?)?|excepto|salvo|menos|sin|ni)$/.exec(
					before,
				);
			if (!negative) continue;
			omitted.add(title);
			text =
				before.slice(0, negative.index) + text.slice(index + label.length + 1);
		}
	}
	return { text: plain(text), omitted };
}
export function finishTime(show: Show) {
	const film = films.find((f) => f.title === show.title);
	if (!film) return "No tengo la duración de esa película.";
	const sum =
		Number(show.time.slice(0, 2)) * 60 +
		Number(show.time.slice(3)) +
		film.minutes;
	return (
		"Termina aproximadamente a las " +
		String(Math.floor(sum / 60) % 24).padStart(2, "0") +
		":" +
		String(sum % 60).padStart(2, "0") +
		(sum >= 1440 ? " del día siguiente" : "") +
		" en Lima, sin contar avances."
	);
}
export function reservationInfo(
	text: string,
	show: Show,
	expiresAt: string,
	held: boolean,
) {
	if (/\b(?:a que hora termina|cuando termina|hora de salida)\b/.test(text))
		return finishTime(show);
	if (/\b(?:cada entrada|por entrada|precio unitario)\b/.test(text))
		return (
			"Cada entrada cuesta S/ " +
			(show.unitPriceMinor / 100).toFixed(2).replace(".", ",") +
			"."
		);
	if (
		held &&
		/\b(?:cuanto tiempo|cuantos minutos|cuando vence|espera)\b/.test(text)
	) {
		const sec = Math.max(
			0,
			Math.floor((Date.parse(expiresAt) - Date.now()) / 1000),
		);
		return (
			"Quedan " +
			Math.floor(sec / 60) +
			" min y " +
			(sec % 60) +
			" s. La consulta no amplía el plazo."
		);
	}
	if (
		/\b(?:como (?:puedo )?pagar|aceptan tarjeta|metodos de pago|por que tengo que pagar|como pago)\b/.test(
			text,
		)
	)
		return "Mercado Pago en modo DEMO acepta tarjeta de prueba. Usa solo datos ficticios. El pago verificado dentro de los 10 minutos confirma el apartado.";
	if (
		/\b(?:a que hora debo llegar|cuando debo llegar|con cuanto tiempo)\b/.test(
			text,
		)
	)
		return "Te sugerimos llegar 15 minutos antes de la función.";
	if (/\b(?:donde queda|direccion|ubicacion|como llego)\b/.test(text))
		return "Esta sala de demostración es virtual. No tiene una dirección física.";
	if (
		!held &&
		/\b(?:cambiar|problema|ayuda|devolucion|cancelar|reembolso)\b/.test(text)
	)
		return "Si necesitas ayuda, conserva la referencia para revisión. La demo no permite cambiar una entrada confirmada ni emite reembolsos.";
	if (held && /\b(?:ya pague|me cobraron|te llego el pago)\b/.test(text))
		return "No veo un pago confirmado. No repitas la operación. Conserva la referencia para revisión.";
	return "";
}

type Request = {
	text: string;
	shows: readonly Show[];
	answer?: string;
	reset?: boolean;
	note?: string;
};
export function explore(
	input: string,
	session: Session,
	shows: readonly Show[],
	now: Date,
	draft?: string,
): Request {
	let text = withCount(input)
		.replace(/\besta noche\b/, "hoy por la noche")
		.replace(/\besta tarde\b/, "hoy por la tarde");
	const reply = (answer: string): Request => ({ answer, shows, text });
	const question = session.question;
	const list = question?.kind === "list" ? question.shows : [];
	const focus =
		(draft ? shows.find((s) => s.id === draft) : undefined) ??
		(question?.kind === "quantity"
			? question.show
			: list.length === 1
				? list[0]
				: undefined);
	if (
		/\b(?:a que hora debo llegar|cuando debo llegar|con cuanto tiempo)\b/.test(
			text,
		)
	)
		return reply("Te sugerimos llegar 15 minutos antes de la función.");
	if (
		/\b(?:donde queda|direccion del cine|ubicacion del cine|como llego)\b/.test(
			text,
		)
	)
		return reply(
			"La sala de demostración es virtual. No tiene una dirección física.",
		);
	const travel =
		/\bsalgo a las (\d\d?)(?::(\d\d))?( de la (?:tarde|noche|manana))? y (?:demoro|tardo) (?:mas o menos )?(una|dos|\d+) (horas?|minutos?)/.exec(
			text,
		);
	if (travel) {
		let hour = Number(travel[1]);
		if (hour < 13 && !travel[3])
			return reply(
				"¿Sales por la mañana o por la tarde? Por ejemplo, «salgo a las 18 y demoro una hora».",
			);
		if (hour < 12 && /tarde|noche/.test(travel[3] ?? "")) hour += 12;
		const minutes = Number(travel[2] ?? 0);
		const arrival =
			hour * 60 +
			minutes +
			(travel[4] === "una" ? 1 : travel[4] === "dos" ? 2 : Number(travel[4])) *
				(travel[5]?.startsWith("hora") ? 60 : 1);
		if (minutes > 59 || arrival >= 1440)
			return reply("¿Desde qué hora y qué día podrás llegar?");
		text = text.replace(
			travel[0],
			`desde las ${String(Math.floor(arrival / 60)).padStart(2, "0")}:${String(arrival % 60).padStart(2, "0")}`,
		);
	}
	if (/^gracias|^muchas gracias$/.test(text))
		return reply(
			"¡Con gusto! Podemos continuar cuando quieras. Escribe «ayuda» para ver opciones.",
		);
	if (
		/^(?:ayuda|no entendi|que tengo que escribir|que hago|me confundi|como sigo|no entiendo)(?: .*)?$/.test(
			text,
		)
	) {
		return reply(
			draft
				? "Elige códigos de la lista, por ejemplo «A3» o «A3 y A4». También puedes pedir «dos juntas» o escribir «volver»."
				: list.length
					? "Responde con el número de la función, su horario o «volver» para cambiar los filtros."
					: question?.kind === "quantity"
						? "Indica «una» o «dos» entradas."
						: "Prueba «dos entradas para Avengers mañana», «acción», «cartelera» o «mi reserva».",
		);
	}
	if (/^espera\b/.test(text))
		return reply(
			"De acuerdo. Mantengo la selección. No se ha apartado ninguna butaca todavía.",
		);
	if (
		/^(?:cuanto cuesta (?:una |la )?entrada|precios?|cuanto cuestan las entradas)$/.test(
			text,
		)
	) {
		const prices = [...new Set(shows.map((s) => s.unitPriceMinor))];
		return reply(
			prices.length === 1
				? "Cada entrada cuesta S/ " +
						((prices[0] ?? 0) / 100).toFixed(2).replace(".", ",") +
						". Escribe «cartelera» para elegir."
				: "Elige una función para consultar su precio.",
		);
	}
	if (/^(?:como (?:puedo )?pagar|aceptan tarjeta|metodos de pago)$/.test(text))
		return reply(
			"La demo usa Mercado Pago con tarjeta ficticia. Elige tu función y tus butacas antes de pagar.",
		);
	if (
		/\b(?:cuando salga de trabajar|al salir del trabajo)\b/.test(text) &&
		!/\b(?:recomien|recomend|sugier)\w*/.test(text) &&
		!/\d/.test(text)
	)
		return reply("¿A partir de qué hora puedes llegar al cine?");
	if (/^(?:volver|regresar)$/.test(text) || (!draft && text === "atras")) {
		delete session.question;
		if (!draft && list.length)
			session.filters = session.filters.quantity
				? { quantity: session.filters.quantity }
				: {};
		return {
			text: "actualizar",
			shows: session.allowed
				? shows.filter((s) => session.allowed?.includes(s.title))
				: shows,
			reset: true,
		};
	}
	if (
		clearSearch.test(text) ||
		(changeFilm.test(text) && !text.includes("manana"))
	) {
		delete session.allowed;
		delete session.alternatives;
		if (clearSearch.test(text)) delete session.age;
		else if (session.age !== undefined) {
			const age = session.age;
			session.allowed = films.filter((f) => age >= f.age).map((f) => f.title);
			shows = shows.filter((s) => session.allowed?.includes(s.title));
		}
		if (
			(text === "cartelera" && (draft || question)) ||
			text === "empezar de nuevo" ||
			changeFilm.test(text)
		) {
			session.filters =
				changeFilm.test(text) &&
				text !== "empezar de nuevo" &&
				session.filters.quantity
					? { quantity: session.filters.quantity }
					: {};
			delete session.question;
			return { text: "cartelera", shows, reset: true };
		}
		return { text, shows };
	}
	if (
		focus &&
		/^(?:mejor )?(?:la otra|otra)$/.test(text) &&
		session.alternatives?.includes(focus.id)
	) {
		const other = shows.find(
			(s) => s.id !== focus.id && session.alternatives?.includes(s.id),
		);
		if (!other)
			return reply(
				"La otra función ya no figura disponible. Escribe «cartelera».",
			);
		session.filters = session.filters.quantity
			? { quantity: session.filters.quantity }
			: {};
		delete session.question;
		return {
			text: `horarios ${plain(other.title)} ${other.day} a las ${other.time}`,
			shows: [other],
			reset: true,
		};
	}
	if (positive.test(text) && list.length === 1) text = "si";
	if (/^(?:mejor )?(?:la otra|otra)$/.test(text) && list.length === 2)
		return reply("¿Cuál prefieres? Elige 1 o 2 para evitar confusiones.");
	if (/^la ultima$/.test(text) && list.length) text = String(list.length);
	const requestedTime =
		/^(?:la |el horario )?de las? (\d\d?)(?::(\d\d))?$/.exec(text);
	if (requestedTime && list.length) {
		const hour = Number(requestedTime[1]);
		const matching = list.filter(
			(s) =>
				Number(s.time.slice(3)) === Number(requestedTime[2] ?? 0) &&
				(Number(s.time.slice(0, 2)) === hour ||
					(hour < 12 && Number(s.time.slice(0, 2)) === hour + 12)),
		);
		if (matching.length === 1)
			text = String(list.indexOf(matching[0] as Show) + 1);
		else
			return reply(
				"¿A qué función te refieres? Elige el número de la lista para confirmar.",
			);
	}
	if (
		/^(?:que peliculas (?:tienen|hay)|quiero (?:comprar|reservar) (?:entradas|boletos)|que (?:puedo|podemos) ver|muestrame las peliculas|peliculas disponibles)$/.test(
			text,
		)
	)
		text = "cartelera";
	if (/^(?:si|no|[1-9]\d?|la primera|la segunda|actualizar)$/.test(text))
		return {
			text,
			shows: session.allowed
				? shows.filter((s) => session.allowed?.includes(s.title))
				: shows,
		};
	if (focus && /a que hora termina|cuando termina/.test(text))
		return reply(finishTime(focus));
	const { text: positiveText, omitted } = excludeTitles(text, shows);
	text = positiveText;
	const titles = identify(text, shows);
	if (titles.length > 1)
		return reply(`¿Cuál prefieres, ${titles.join(" o ")}?`);
	const title = titles[0];
	const info = films.find(
		(f) => f.title === (title ?? focus?.title ?? session.filters.title),
	);
	if (
		/\b(?:cuanto dura|de que trata|sinopsis|duracion|clasificacion|en que idioma|que genero|ficha)\b/.test(
			text,
		)
	) {
		return reply(
			info
				? "*" +
						info.title +
						"* · " +
						info.minutes +
						" min · " +
						info.genres.join(", ") +
						" · " +
						info.language +
						". Edad orientativa de la demo " +
						(info.age ? `${info.age}+` : "para todos") +
						".\n" +
						info.synopsis
				: "¿De qué película? Puedes consultar «¿De qué trata Jurassic Park?».",
		);
	}
	const recent =
		/\b(?:ultima funcion|ultimo horario|mas tarde de (?:hoy|manana)|ultima (?:del dia|de hoy|de manana))\b/.test(
			text,
		);
	const early =
		/\b(?:primera (?:funcion|disponible|de hoy|de manana)|primer horario|mas temprano de (?:hoy|manana))\b/.test(
			text,
		);
	text = text.replace(
		/\b(?:la ultima funcion|el ultimo horario|ultima funcion|ultimo horario|primera funcion|primera disponible|primer horario|la ultima de|la primera de|mas tarde de|mas temprano de)\b/g,
		"horarios",
	);
	if (
		focus &&
		/\b(?:una antes|mas temprano|mas tarde|algo despues|una despues|la anterior|me queda muy temprano)\b/.test(
			text,
		)
	) {
		const before = /antes|la anterior|mas temprano/.test(text);
		text =
			plain(focus.title) +
			" " +
			focus.day +
			" " +
			(before ? "antes de" : "despues de") +
			" las " +
			focus.time;
	}
	if (title && !has(text, title)) text += ` ${plain(title)}`;
	const duration = /menos de (una|dos|tres|\d+) (horas?|minutos?)/.exec(text);
	const shortest = /\bmas corta\b/.test(text);
	const most = /\bmas (?:butacas|asientos|plazas) (?:libres|disponibles)/.test(
		text,
	);
	const ages =
		/(?:hij[oa]s?|nin[oa]s?|menores?) (?:de )?(\d{1,2})(?: y (\d{1,2}))? anos/.exec(
			text,
		);
	const age = ages
		? Math.min(Number(ages[1]), Number(ages[2] ?? ages[1]))
		: session.age;
	if (ages && age !== undefined) session.age = age;
	const limit = duration
		? ({ una: 1, dos: 2, tres: 3 }[duration[1] ?? ""] ?? Number(duration[1])) *
			(duration[2]?.startsWith("hora") ? 60 : 1)
		: undefined;
	const genres = [
		"accion",
		"superheroes",
		"aventura",
		"terror",
		"suspenso",
		"drama",
		"comedia",
		"romance",
		"ciencia ficcion",
		"animacion",
		"fantasia",
		"marvel",
		"pixar",
		"disney",
		"familiar",
		"infantil",
		"romantica",
		"dinosaurios",
		"jedi",
		"iron man",
		"espacio",
	].filter((g) => has(text, g));
	const excluded = genres.filter((g) =>
		["que no sea de ", "sin ", "excepto ", "no quiero ", "no de "].some(
			(prefix) => text.includes(prefix + g),
		),
	);
	const attributes = genres.length > 0 || !!duration || shortest || !!ages;
	const themed = attributes || omitted.size > 0;
	const valid = films.filter(
		(f) =>
			(age === undefined || age >= f.age) &&
			(!limit || f.minutes < limit) &&
			genres.every(
				(g) =>
					[...f.genres, ...f.tags].some((w) => plain(w) === g) !==
					excluded.includes(g),
			),
	);
	if (themed || (title && age !== undefined)) {
		const names =
			attributes || age !== undefined
				? valid.map((f) => f.title)
				: (session.allowed ?? [...new Set(shows.map((s) => s.title))]);
		session.allowed = names.filter((t) => !omitted.has(t));
		delete session.alternatives;
		delete session.question;
		if (
			!session.allowed.length ||
			(title && !session.allowed.includes(title))
		) {
			const { title: _, ...rest } = session.filters;
			session.filters = rest;
			return {
				reset: true,
				...reply(
					title
						? "Ese título no coincide con la edad o las preferencias indicadas. Escribe «cartelera» para reiniciar los filtros."
						: "No encontré películas con esas características. Prueba «acción», «romance» o «cartelera».",
				),
			};
		}
	} else if (title) delete session.allowed;
	let offered = session.allowed
		? shows.filter((s) => session.allowed?.includes(s.title))
		: shows;
	if (themed || recent || early || most) {
		if (!title)
			text = text.replace(
				/\b(peliculas?|quiero ver|para ver|ver la|ver el)\b/g,
				" ",
			);
		text = plain(`${text} horarios`);
		if (themed && !title) {
			const { title: _, ...rest } = session.filters;
			session.filters = rest;
		}
		if (recent || early || shortest || most) {
			const parsed = preferences(
				text,
				session.filters,
				shows.map((s) => s.title),
				now,
			);
			const result = searchShows(offered, parsed.filters, now);
			if (
				result.kind === "results" &&
				result.shows.length &&
				!parsed.doubts.length
			) {
				const candidates = result.shows;
				if (shortest || most) {
					const score = (s: Show) =>
						most
							? -s.freeSeats.length
							: (films.find((f) => f.title === s.title)?.minutes ?? Infinity);
					const best = Math.min(...candidates.map(score));
					offered = candidates.filter((s) => score(s) === best);
				} else {
					const pick = recent ? candidates.at(-1) : candidates[0];
					offered = candidates.filter(
						(s) => s.day === pick?.day && s.time === pick.time,
					);
				}
			}
		}
	}
	const note = ages
		? "Edades orientativas de la demo. Verifica la clasificación antes de asistir."
		: shortest
			? "La opción más corta dura " +
				Math.min(
					...offered.map(
						(s) => films.find((f) => f.title === s.title)?.minutes ?? Infinity,
					),
				) +
				" min."
			: most && offered.length
				? "Hasta " +
					Math.max(...offered.map((s) => s.freeSeats.length)) +
					" butacas libres."
				: "";
	return {
		text,
		shows: offered,
		note,
		reset: !!(title || themed || recent || early || most),
	};
}
