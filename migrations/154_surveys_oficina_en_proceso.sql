-- v8.105.1: oficina de campaña «En proceso» en cuanto se abre su levantamiento, sin importar desde dónde se abrió.
-- Antes solo la marcaba la tarjeta «Mis oficinas de hoy» del técnico (marcarEnSitioOficina); si se abría desde
-- Coordinación / «Abrir formulario» / la ficha, la visita quedaba a medias pero la oficina seguía «Programada»
-- (caso UNP Junta Central Electoral, 7-dic: 13 áreas y 479 m² capturados, sin cerrar).
-- Solo oficinas aún sin levantar; las completadas / falta info / validadas no se tocan.

create or replace function surveys.trg_visita_oficina_en_proceso()
returns trigger language plpgsql as $$
begin
  if new.checkout_at is null then
    update surveys.sites s set survey_status = 'in_progress'
     where s.id = new.site_id
       and coalesce(s.survey_status, 'pending') in ('pending', 'coordinated', 'confirmed', 'in_route')
       and exists (select 1 from surveys.projects p where p.id = s.project_id and p.es_campana);
  end if;
  return null;
end $$;

drop trigger if exists visitas_oficina_en_proceso on surveys.visits;
create trigger visitas_oficina_en_proceso after insert on surveys.visits
  for each row execute function surveys.trg_visita_oficina_en_proceso();

-- Las que ya están a medias hoy (con técnico y sin «no pude»; El Seybo, visita de prueba sin áreas ni técnico, queda igual).
update surveys.sites s set survey_status = 'in_progress'
 where coalesce(s.survey_status, 'pending') in ('pending', 'coordinated', 'confirmed', 'in_route')
   and s.asignado_a_id is not null and s.no_pudo_at is null
   and exists (select 1 from surveys.projects p where p.id = s.project_id and p.es_campana)
   and exists (select 1 from surveys.visits v where v.site_id = s.id and v.checkout_at is null and not coalesce(v.is_completed, false));

notify pgrst, 'reload schema';
