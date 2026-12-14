-- Inventario de cine para un proyecto Supabase de demostración nuevo.
-- Aplicar una sola vez en una transacción. Un nombre ocupado debe abortar el alta.
CREATE SCHEMA cine_demo;
CREATE ROLE cine_runtime NOLOGIN;
REVOKE ALL ON SCHEMA cine_demo FROM PUBLIC, anon, authenticated, service_role;

CREATE TABLE cine_demo.shows (
  id text PRIMARY KEY,
  title text NOT NULL,
  starts_at timestamptz NOT NULL,
  room text NOT NULL,
  unit_price integer NOT NULL CHECK (unit_price BETWEEN 1 AND 1073741823),
  currency text NOT NULL CHECK (currency = 'PEN')
);
ALTER TABLE cine_demo.shows ENABLE ROW LEVEL SECURITY;

CREATE TABLE cine_demo.reservations (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  reference uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  owner text NOT NULL,
  show_id text NOT NULL REFERENCES cine_demo.shows,
  seats text[] NOT NULL CHECK (cardinality(seats) BETWEEN 1 AND 2),
  amount integer NOT NULL CHECK (amount > 0),
  currency text NOT NULL CHECK (currency = 'PEN'),
  expires_at timestamptz NOT NULL,
  closed text CHECK (closed IN ('cancelled','changed')),
  UNIQUE (id, show_id)
);
ALTER TABLE cine_demo.reservations ENABLE ROW LEVEL SECURITY;

CREATE TABLE cine_demo.seats (
  show_id text NOT NULL REFERENCES cine_demo.shows,
  code text NOT NULL,
  reservation_id bigint,
  PRIMARY KEY (show_id, code),
  FOREIGN KEY (reservation_id, show_id) REFERENCES cine_demo.reservations (id, show_id)
);
ALTER TABLE cine_demo.seats ENABLE ROW LEVEL SECURITY;

CREATE TABLE cine_demo.hold_requests (
  owner text NOT NULL,
  request_key text NOT NULL,
  selection text NOT NULL,
  outcome text NOT NULL CHECK (outcome IN ('reservation','invalid','conflict','already_held')),
  reference uuid UNIQUE REFERENCES cine_demo.reservations(reference),
  PRIMARY KEY (owner, request_key),
  CHECK ((outcome = 'reservation') = (reference IS NOT NULL))
);
ALTER TABLE cine_demo.hold_requests ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON ALL TABLES IN SCHEMA cine_demo FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA cine_demo FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE ON SCHEMA cine_demo TO cine_runtime;
GRANT SELECT ON ALL TABLES IN SCHEMA cine_demo TO cine_runtime;
GRANT INSERT (owner, show_id, seats, amount, currency, expires_at)
  ON cine_demo.reservations TO cine_runtime;
GRANT INSERT (owner, request_key, selection, outcome, reference)
  ON cine_demo.hold_requests TO cine_runtime;
GRANT UPDATE (closed) ON cine_demo.reservations TO cine_runtime;
GRANT UPDATE (reservation_id) ON cine_demo.seats TO cine_runtime;

-- El servicio necesita contabilizar también los apartados de los demás titulares.
CREATE POLICY leer_cartelera ON cine_demo.shows FOR SELECT TO cine_runtime USING (true);
CREATE POLICY leer_butacas ON cine_demo.seats FOR SELECT TO cine_runtime USING (true);
CREATE POLICY leer_apartados ON cine_demo.reservations FOR SELECT TO cine_runtime USING (true);
CREATE POLICY leer_solicitudes ON cine_demo.hold_requests FOR SELECT TO cine_runtime USING (true);
CREATE POLICY apartar ON cine_demo.reservations FOR INSERT TO cine_runtime
  WITH CHECK (closed IS NULL AND owner ~ '^[a-f0-9]{64}$');
CREATE POLICY registrar_solicitud ON cine_demo.hold_requests FOR INSERT TO cine_runtime
  WITH CHECK (owner ~ '^[a-f0-9]{64}$');
CREATE POLICY cerrar ON cine_demo.reservations FOR UPDATE TO cine_runtime
  USING (closed IS NULL) WITH CHECK (closed IN ('cancelled','changed'));
CREATE POLICY asignar ON cine_demo.seats FOR UPDATE TO cine_runtime
  USING (true) WITH CHECK (reservation_id IS NOT NULL);

-- Datos ficticios de la especificación. Horario de Lima e importes en céntimos.
INSERT INTO cine_demo.shows (id, title, starts_at, room, unit_price, currency) VALUES
  ('F1', 'La última ola', '2026-12-18 18:00-05', 'Sala 1', 2000, 'PEN'),
  ('F2', 'La última señal', '2026-12-18 20:30-05', 'Sala 1', 2000, 'PEN'),
  ('F3', 'La última señal', '2026-12-19 15:30-05', 'Sala 1', 2000, 'PEN'),
  ('F4', 'La última señal', '2026-12-19 18:00-05', 'Sala 1', 2000, 'PEN'),
  ('F5', 'La última ola', '2026-12-19 20:30-05', 'Sala 1', 2000, 'PEN');

INSERT INTO cine_demo.seats (show_id, code)
SELECT id, unnest(ARRAY['A1','A2','A3','A4','B1','B2','B3','B4']) FROM cine_demo.shows;
