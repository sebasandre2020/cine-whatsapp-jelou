-- Aplicar una vez en una sola transacción tras 20261213210000_cine_demo.sql.
-- PostgreSQL comprueba la asignación y el plazo antes de iniciar o aprobar el pago.
ALTER TABLE cine_demo.reservations
  ADD COLUMN demo_payment text
    CHECK (demo_payment IN ('pending', 'confirmed', 'rejected', 'expired')),
  ADD CONSTRAINT pago_o_cierre CHECK (demo_payment IS NULL OR closed IS NULL);

GRANT UPDATE (demo_payment) ON cine_demo.reservations TO cine_runtime;
ALTER POLICY apartar ON cine_demo.reservations
  WITH CHECK (closed IS NULL AND demo_payment IS NULL AND owner ~ '^[a-f0-9]{64}$');
ALTER POLICY cerrar ON cine_demo.reservations
  USING (closed IS NULL AND (demo_payment IS NULL OR demo_payment = 'pending'))
  WITH CHECK (closed IS NOT NULL OR demo_payment IS NOT NULL);

-- RLS limita las filas. El disparador compara la versión anterior con la nueva.
CREATE FUNCTION cine_demo.validar_pago_demo() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  locked_seats bigint;
BEGIN
  IF OLD.closed IS NULL AND NEW.closed IS NULL
     AND ((OLD.demo_payment IS NULL AND NEW.demo_payment = 'pending')
       OR (OLD.demo_payment = 'pending' AND NEW.demo_payment = 'confirmed')) THEN
    PERFORM 1 FROM cine_demo.seats AS s
      WHERE s.show_id = OLD.show_id AND s.code = ANY(OLD.seats)
        AND s.reservation_id = OLD.id
      ORDER BY s.code FOR UPDATE OF s;
    GET DIAGNOSTICS locked_seats = ROW_COUNT;
    IF locked_seats = cardinality(OLD.seats) AND clock_timestamp() < OLD.expires_at THEN
      RETURN NEW;
    END IF;
  ELSIF OLD.closed IS NULL AND OLD.demo_payment IS NULL
        AND NEW.closed IN ('cancelled', 'changed') AND NEW.demo_payment IS NULL THEN
    RETURN NEW;
  ELSIF OLD.demo_payment = 'pending' AND NEW.closed IS NULL
        AND NEW.demo_payment IN ('rejected', 'expired') THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Transición de pago ficticio inválida' USING ERRCODE = '23514';
END;
$$;
REVOKE ALL ON FUNCTION cine_demo.validar_pago_demo()
  FROM PUBLIC, anon, authenticated, service_role, cine_runtime;
CREATE TRIGGER validar_pago_demo
  BEFORE UPDATE OF closed, demo_payment ON cine_demo.reservations
  FOR EACH ROW EXECUTE FUNCTION cine_demo.validar_pago_demo();
