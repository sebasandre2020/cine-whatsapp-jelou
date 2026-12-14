import type { Show } from "./catalog.ts";
import { demoCatalog } from "./fixture.ts";

// Edades orientativas y versiones de audio de esta demo, en años y en español.
// Las fichas de las salas y la migración se contrastan en test/films.test.ts.
export const films = [
	{
		title: "Avengers Endgame",
		aliases: [
			"avengers",
			"avenger s endgame",
			"avengers: endgame",
			"avengers end game",
			"avenger endgame",
			"avengers endgam",
			"avengers endgme",
			"endgame",
			"end game",
			"vengadores",
			"los vengadores",
			"vengadores endgame",
			"vengadores final del juego",
		],
		genres: ["acción", "aventura", "ciencia ficción", "superhéroes"],
		minutes: 181,
		age: 13,
		language: "Doblada al español",
		synopsis:
			"Tras la victoria de Thanos, los Vengadores se reúnen para intentar recuperar a quienes perdieron.",
		tags: [
			"marvel",
			"superhéroes",
			"épica",
			"viajes en el tiempo",
			"equipo",
			"iron man",
			"thanos",
		],
	},
	{
		title: "Star Wars",
		aliases: [
			"starwars",
			"star war",
			"star warts",
			"stars wars",
			"la guerra de las galaxias",
			"guerra de las galaxias",
			"una nueva esperanza",
			"episodio iv",
			"star wars episodio iv",
			"star wars una nueva esperanza",
		],
		genres: ["acción", "aventura", "ciencia ficción", "fantasía"],
		minutes: 121,
		age: 7,
		language: "Subtitulada en español",
		synopsis:
			"En el episodio IV, Luke deja su planeta y se une a la rebelión para rescatar a la princesa Leia.",
		tags: [
			"espacio",
			"galaxias",
			"aventura espacial",
			"viaje",
			"rebelión",
			"jedi",
		],
	},
	{
		title: "Jurassic Park",
		aliases: [
			"jurasic park",
			"jurassic parc",
			"jurassik park",
			"jurassic",
			"parque jurásico",
			"parque jurasico",
			"parque jurassico",
		],
		genres: ["acción", "aventura", "ciencia ficción", "suspenso"],
		minutes: 127,
		age: 13,
		language: "Doblada al español",
		synopsis:
			"En una isla, un parque con dinosaurios vivos pierde sus sistemas de seguridad durante la visita de un grupo de científicos.",
		tags: [
			"dinosaurios",
			"isla",
			"naturaleza",
			"tensión",
			"suspense",
			"supervivencia",
		],
	},
	{
		title: "Titanic",
		aliases: ["titanik", "titanick", "titánic", "el titanic"],
		genres: ["romance", "drama"],
		minutes: 196,
		age: 13,
		language: "Subtitulada en español",
		synopsis:
			"Jack y Rose se enamoran a bordo del Titanic. El viaje cambia para siempre cuando el barco choca con un iceberg.",
		tags: [
			"romántica",
			"amor",
			"pareja",
			"histórica",
			"emotiva",
			"tragedia",
			"barco",
		],
	},
	{
		title: "Toy Story",
		aliases: [
			"toystory",
			"toy stori",
			"toy story 1",
			"toy storie",
			"historia de juguetes",
			"juguetes",
		],
		genres: ["animación", "comedia", "familia", "aventura"],
		minutes: 85,
		age: 0,
		language: "Doblada al español",
		synopsis:
			"Woody y Buzz compiten por ser el juguete favorito de Andy hasta que, lejos de casa, descubren que necesitan colaborar.",
		tags: [
			"pixar",
			"disney",
			"familiar",
			"infantil",
			"niños",
			"amistad",
			"juguetes",
			"divertida",
			"ligera",
		],
	},
];

function show(
	id: string,
	title: string,
	day: string,
	time: string,
	room: string,
): Show {
	return {
		id,
		title,
		day,
		time,
		room,
		currency: "PEN",
		unitPriceMinor: 2000,
		freeSeats: ["A1", "A2", "A3", "A4", "B1", "B2", "B3", "B4"],
	};
}

// Distribución física para validar los datos de una reserva. El inventario
// determina las plazas realmente disponibles en cada consulta.
export function filmShows(): Show[] {
	return [
		show("F6", "Avengers Endgame", "2026-12-18", "20:30", "Sala 2"),
		show("F7", "Star Wars", "2026-12-18", "18:00", "Sala 3"),
		show("F8", "Jurassic Park", "2026-12-18", "20:45", "Sala 3"),
		show("F9", "Titanic", "2026-12-18", "19:30", "Sala 4"),
		show("F10", "Toy Story", "2026-12-18", "17:45", "Sala 2"),
		show("F11", "Avengers Endgame", "2026-12-19", "18:30", "Sala 2"),
		show("F12", "Star Wars", "2026-12-19", "20:30", "Sala 3"),
		show("F13", "Jurassic Park", "2026-12-19", "17:30", "Sala 3"),
		show("F14", "Titanic", "2026-12-19", "19:00", "Sala 4"),
		show("F15", "Toy Story", "2026-12-19", "15:30", "Sala 2"),
	];
}

export function movieShow(id: string): Show | undefined {
	return [...demoCatalog(), ...filmShows()].find((s) => s.id === id);
}
