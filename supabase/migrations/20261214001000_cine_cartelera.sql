-- Tras las dos migraciones de la demo. Las edades y el idioma de cada sesión
-- corresponden a este ejemplo. Las cinco funciones originales siguen intactas.
-- La sentencia completa es atómica. Un ID o un título incompatible aborta el alta.
DO $cartelera$
DECLARE
  film record;
  screening record;
BEGIN
  IF to_regclass('cine_demo.films') IS NULL THEN
    CREATE TABLE cine_demo.films (
      title text PRIMARY KEY,
      aliases text[] NOT NULL,
      genres text[] NOT NULL,
      minutes integer NOT NULL CHECK (minutes > 0),
      age integer NOT NULL CHECK (age >= 0),
      language text NOT NULL,
      synopsis text NOT NULL,
      tags text[] NOT NULL
    );
    ALTER TABLE cine_demo.films ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON cine_demo.films FROM PUBLIC, anon, authenticated, service_role, cine_runtime;
    GRANT SELECT ON cine_demo.films TO cine_runtime;
    CREATE POLICY leer_peliculas ON cine_demo.films FOR SELECT TO cine_runtime USING (true);
  ELSIF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_policies WHERE schemaname='cine_demo'
      AND tablename='films' AND policyname='leer_peliculas'
  ) THEN
    RAISE EXCEPTION 'Ya existe una tabla de películas ajena a esta migración';
  END IF;

  FOR film IN
    SELECT * FROM (VALUES
      ('Avengers Endgame',
       ARRAY['avengers', 'avenger s endgame', 'avengers: endgame', 'avengers end game', 'avenger endgame', 'avengers endgam', 'avengers endgme', 'endgame', 'end game', 'vengadores', 'los vengadores', 'vengadores endgame', 'vengadores final del juego'],
       ARRAY['acción', 'aventura', 'ciencia ficción', 'superhéroes'], 181, 13, 'Doblada al español',
       'Tras la victoria de Thanos, los Vengadores se reúnen para intentar recuperar a quienes perdieron.',
       ARRAY['marvel', 'superhéroes', 'épica', 'viajes en el tiempo', 'equipo', 'iron man', 'thanos']),
      ('Star Wars',
       ARRAY['starwars', 'star war', 'star warts', 'stars wars', 'la guerra de las galaxias', 'guerra de las galaxias', 'una nueva esperanza', 'episodio iv', 'star wars episodio iv', 'star wars una nueva esperanza'],
       ARRAY['acción', 'aventura', 'ciencia ficción', 'fantasía'], 121, 7, 'Subtitulada en español',
       'En el episodio IV, Luke deja su planeta y se une a la rebelión para rescatar a la princesa Leia.',
       ARRAY['espacio', 'galaxias', 'aventura espacial', 'viaje', 'rebelión', 'jedi']),
      ('Jurassic Park',
       ARRAY['jurasic park', 'jurassic parc', 'jurassik park', 'jurassic', 'parque jurásico', 'parque jurasico', 'parque jurassico'],
       ARRAY['acción', 'aventura', 'ciencia ficción', 'suspenso'], 127, 13, 'Doblada al español',
       'En una isla, un parque con dinosaurios vivos pierde sus sistemas de seguridad durante la visita de un grupo de científicos.',
       ARRAY['dinosaurios', 'isla', 'naturaleza', 'tensión', 'suspense', 'supervivencia']),
      ('Titanic',
       ARRAY['titanik', 'titanick', 'titánic', 'el titanic'],
       ARRAY['romance', 'drama'], 196, 13, 'Subtitulada en español',
       'Jack y Rose se enamoran a bordo del Titanic. El viaje cambia para siempre cuando el barco choca con un iceberg.',
       ARRAY['romántica', 'amor', 'pareja', 'histórica', 'emotiva', 'tragedia', 'barco']),
      ('Toy Story',
       ARRAY['toystory', 'toy stori', 'toy story 1', 'toy storie', 'historia de juguetes', 'juguetes'],
       ARRAY['animación', 'comedia', 'familia', 'aventura'], 85, 0, 'Doblada al español',
       'Woody y Buzz compiten por ser el juguete favorito de Andy hasta que, lejos de casa, descubren que necesitan colaborar.',
       ARRAY['pixar', 'disney', 'familiar', 'infantil', 'niños', 'amistad', 'juguetes', 'divertida', 'ligera'])
    ) AS f(title, aliases, genres, minutes, age, language, synopsis, tags)
  LOOP
    INSERT INTO cine_demo.films (title, aliases, genres, minutes, age, language, synopsis, tags)
      VALUES (film.title, film.aliases, film.genres, film.minutes, film.age, film.language, film.synopsis, film.tags)
      ON CONFLICT (title) DO NOTHING;
    IF NOT EXISTS (SELECT FROM cine_demo.films f WHERE f.title=film.title AND to_jsonb(f)=to_jsonb(film)) THEN
      RAISE EXCEPTION 'Ficha incompatible para %', film.title;
    END IF;
  END LOOP;

  FOR screening IN
    SELECT * FROM (VALUES
      ('F6', 'Avengers Endgame', timestamptz '2026-12-18 20:30-05', 'Sala 2', 2000, 'PEN'),
      ('F7', 'Star Wars', timestamptz '2026-12-18 18:00-05', 'Sala 3', 2000, 'PEN'),
      ('F8', 'Jurassic Park', timestamptz '2026-12-18 20:45-05', 'Sala 3', 2000, 'PEN'),
      ('F9', 'Titanic', timestamptz '2026-12-18 19:30-05', 'Sala 4', 2000, 'PEN'),
      ('F10', 'Toy Story', timestamptz '2026-12-18 17:45-05', 'Sala 2', 2000, 'PEN'),
      ('F11', 'Avengers Endgame', timestamptz '2026-12-19 18:30-05', 'Sala 2', 2000, 'PEN'),
      ('F12', 'Star Wars', timestamptz '2026-12-19 20:30-05', 'Sala 3', 2000, 'PEN'),
      ('F13', 'Jurassic Park', timestamptz '2026-12-19 17:30-05', 'Sala 3', 2000, 'PEN'),
      ('F14', 'Titanic', timestamptz '2026-12-19 19:00-05', 'Sala 4', 2000, 'PEN'),
      ('F15', 'Toy Story', timestamptz '2026-12-19 15:30-05', 'Sala 2', 2000, 'PEN')
    ) AS s(id, title, starts_at, room, unit_price, currency)
  LOOP
    INSERT INTO cine_demo.shows (id, title, starts_at, room, unit_price, currency)
      VALUES (screening.id, screening.title, screening.starts_at, screening.room, screening.unit_price, screening.currency)
      ON CONFLICT (id) DO NOTHING;
    IF NOT EXISTS (SELECT FROM cine_demo.shows s WHERE s.id=screening.id AND to_jsonb(s)=to_jsonb(screening)) THEN
      RAISE EXCEPTION 'Función incompatible para %', screening.id;
    END IF;
    INSERT INTO cine_demo.seats (show_id, code)
      SELECT screening.id, unnest(ARRAY['A1','A2','A3','A4','B1','B2','B3','B4'])
      ON CONFLICT (show_id,code) DO NOTHING;
  END LOOP;
END;
$cartelera$;
