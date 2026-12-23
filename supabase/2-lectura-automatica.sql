-- Lee el Excel aunque nadie tenga el portal abierto: cada 10 minutos, y cada minuto de 6:55 a 6:59 a. m.
-- para que el día quede cerrado con lo último. Si lo corres otra vez, reemplaza a la anterior.
-- ANTES de presionar Run: pega tu CRON_SECRETO (está en tu archivo .env y en Vercel) entre las comillas de la línea "clave".
create extension if not exists pg_cron;
create extension if not exists pg_net;

do $$
declare
  clave  text := 'PEGA_AQUI_TU_CRON_SECRETO';
  portal text := 'https://portal-operacion360.vercel.app';
  orden  text;
begin
  if length(trim(clave)) < 32 then raise exception 'Falta pegar tu CRON_SECRETO en la línea que dice clave'; end if;
  orden := format('select net.http_post(url := %L, headers := %L::jsonb, body := ''{}''::jsonb, timeout_milliseconds := 55000)',
    portal || '/api/leer', jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || trim(clave))::text);
  perform cron.schedule('leer-excel', '*/10 * * * *', orden);
  perform cron.schedule('leer-cierre', '55-59 12 * * *', orden);  -- Supabase usa hora UTC: 12:55 = 6:55 a. m. en Guatemala
  perform cron.schedule('limpiar-registro', '0 8 * * *', 'delete from cron.job_run_details where end_time < now() - interval ''3 days''');
end $$;

-- Debe mostrar 3 tareas.
select jobname, schedule, active from cron.job order by jobname;

-- Para detenerla:  select cron.unschedule('leer-excel'); select cron.unschedule('leer-cierre');
