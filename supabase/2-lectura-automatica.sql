-- Lee el Excel cada minuto aunque nadie tenga el portal abierto. Córrelo DESPUÉS de conectar OneDrive.
-- Antes de presionar Run cambia los dos valores marcados con <<< >>>.
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule('leer-excel', '* * * * *', $$
  select net.http_post(
    url := '<<<https://TU-PORTAL.vercel.app>>>/api/leer',
    headers := '{"Content-Type": "application/json", "Authorization": "Bearer <<<CRON_SECRETO>>>"}'::jsonb,
    body := '{}'::jsonb,
    timeout_milliseconds := 55000
  );
$$);

-- Limpia cada noche el registro interno de tareas para que no llene la base.
select cron.schedule('limpiar-registro', '0 8 * * *', $$ delete from cron.job_run_details where end_time < now() - interval '3 days' $$);

-- Para detener la lectura automática:  select cron.unschedule('leer-excel');
