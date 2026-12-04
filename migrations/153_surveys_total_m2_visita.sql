-- v8.104.0: total de m² de la visita (surveys.visits.total_measured_m2) calculado en la base.
-- Antes nada lo escribía: con paint-v2 quedaba en 0 aunque el formulario tuviera los m² de cada área.
-- Por área: net_area_m2 si viene (impermeabilización); si no, la suma de data.superficies[].area_m2 (pintura).
-- Las áreas marcadas data._no_pinta = true no cuentan. Idempotente.

CREATE OR REPLACE FUNCTION surveys.calc_total_m2_visita(p_visit uuid) RETURNS numeric
LANGUAGE sql STABLE AS $$
  SELECT COALESCE(SUM(
    CASE WHEN COALESCE(a.net_area_m2, 0) > 0 THEN a.net_area_m2
    ELSE COALESCE((
      SELECT SUM((s->>'area_m2')::numeric)
      FROM jsonb_array_elements(CASE WHEN jsonb_typeof(a.data->'superficies') = 'array' THEN a.data->'superficies' ELSE '[]'::jsonb END) s
      WHERE (s->>'area_m2') ~ '^[0-9]+(\.[0-9]+)?$'
    ), 0) END
  ), 0)
  FROM surveys.areas a
  WHERE a.visit_id = p_visit AND COALESCE(a.data->>'_no_pinta', 'false') <> 'true';
$$;

CREATE OR REPLACE FUNCTION surveys.trg_areas_total_m2() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE v uuid;
BEGIN
  FOR v IN SELECT DISTINCT x FROM unnest(ARRAY[
      CASE WHEN TG_OP <> 'INSERT' THEN OLD.visit_id END,
      CASE WHEN TG_OP <> 'DELETE' THEN NEW.visit_id END]) x WHERE x IS NOT NULL LOOP
    UPDATE surveys.visits SET total_measured_m2 = surveys.calc_total_m2_visita(v)
     WHERE id = v AND total_measured_m2 IS DISTINCT FROM surveys.calc_total_m2_visita(v);
  END LOOP;
  RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS areas_total_m2 ON surveys.areas;
CREATE TRIGGER areas_total_m2 AFTER INSERT OR UPDATE OR DELETE ON surveys.areas
  FOR EACH ROW EXECUTE FUNCTION surveys.trg_areas_total_m2();

-- Relleno: visitas que quedaron en 0 teniendo m² en sus áreas.
UPDATE surveys.visits v SET total_measured_m2 = surveys.calc_total_m2_visita(v.id)
 WHERE COALESCE(v.total_measured_m2, 0) = 0 AND surveys.calc_total_m2_visita(v.id) > 0;

NOTIFY pgrst, 'reload schema';
