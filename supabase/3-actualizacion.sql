-- Actualización: el portal guarda exactamente lo que dice el Excel y cierra cada día a las 7:00 a. m.
-- Pega este archivo completo en Supabase > SQL Editor y presiona Run. No borra el histórico. Se puede correr más de una vez.

-- Respaldo: si de una lectura a otra desaparece mucho de un día, aquí queda la versión anterior.
create table if not exists dias_versiones (
  id bigint generated always as identity primary key,
  fecha date not null, at timestamptz not null, guardado_at timestamptz not null default now(),
  archivo text, info jsonb, datos jsonb not null
);
alter table dias_versiones enable row level security;
revoke all on dias_versiones from anon, authenticated;
grant select, insert, update, delete on dias_versiones to service_role;

-- Qué bloques del histórico ya existen, para no volver a mandarlos.
create or replace function bloques_guardados(desde date) returns table (fecha date, area text, turno text)
language sql stable set search_path = public as $$ select distinct h.fecha, h.area, h.turno from horas h where h.fecha >= desde $$;

-- Guarda una lectura completa, todo o nada.
--   El día en curso (p.fecha) queda idéntico al Excel: lo que se borra ahí, se borra aquí.
--   Los días cerrados no se tocan: solo se agrega lo que nunca se había guardado.
create or replace function guardar_lectura(p jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare
  f date := (p->>'fecha')::date; leido timestamptz := (p->>'at')::timestamptz; g date := (p->'cierre'->>'fecha')::date;
  actual timestamptz; vivo boolean; previo dias%rowtype;
begin
  select e.at into actual from estado e where id = 1 for update;
  if not found then raise exception 'Falta correr 1-tablas.sql'; end if;
  vivo := actual is null or actual <= leido;
  select * into previo from dias where fecha = f;
  if not vivo and previo.fecha is not null then return jsonb_build_object('cambio', false, 'enVivo', false, 'yaGuardado', true, 'fecha', f); end if;

  if previo.fecha is not null and coalesce((previo.info->>'capturas')::int, 0) * 0.7 > (p->'info'->>'capturas')::int then
    insert into dias_versiones (fecha, at, archivo, info, datos) values (previo.fecha, previo.at, previo.archivo, previo.info, previo.datos);
  end if;
  insert into dias (fecha, at, archivo, info, datos) values (f, leido, p->'info'->>'archivo', p->'info', p->'datos')
    on conflict (fecha) do update set at = excluded.at, archivo = excluded.archivo, info = excluded.info, datos = excluded.datos;

  -- día en curso: igual al Excel (f + 1: entre las 6:00 y las 7:00 ya puede haber datos del diurno nuevo)
  if vivo then
    delete from horas h where h.fecha between f and f + 1 and not exists (
      select 1 from jsonb_to_recordset(p->'horas') as n(fecha date, area text, turno text, persona text, hora text)
      where (n.fecha, n.area, n.turno, n.persona, n.hora) = (h.fecha, h.area, h.turno, h.persona, h.hora));
    delete from expedicion_dia e where e.fecha between f and f + 1 and not exists (select 1 from jsonb_to_recordset(p->'expedicion') as n(fecha date) where n.fecha = e.fecha);
    delete from personal_dia h where h.fecha = f and not exists (select 1 from jsonb_to_recordset(p->'personal') as n(fecha date, turno text, rol text) where (n.fecha, n.turno, n.rol) = (h.fecha, h.turno, h.rol));
    delete from canales_dia c where c.fecha = f and not exists (select 1 from jsonb_to_recordset(p->'canales') as n(canal int) where n.canal = c.canal);
  end if;
  insert into horas as h (fecha, area, turno, persona, hora, real, meta, detalle)
    select n.fecha, n.area, n.turno, n.persona, n.hora, n.real, n.meta, n.detalle from jsonb_to_recordset(p->'horas') as n(fecha date, area text, turno text, persona text, hora text, real numeric, meta numeric, detalle jsonb)
    on conflict (fecha, area, turno, persona, hora) do update set real = excluded.real, meta = excluded.meta, detalle = excluded.detalle
    where vivo and h.fecha >= f and (h.real, h.meta, h.detalle) is distinct from (excluded.real, excluded.meta, excluded.detalle);
  insert into expedicion_dia as e (fecha, filas) select n.fecha, n.filas from jsonb_to_recordset(p->'expedicion') as n(fecha date, filas jsonb)
    on conflict (fecha) do update set filas = excluded.filas where vivo and e.fecha >= f and e.filas is distinct from excluded.filas;
  insert into personal_dia as h (fecha, turno, rol, real, ideal) select n.fecha, n.turno, n.rol, n.real, n.ideal from jsonb_to_recordset(p->'personal') as n(fecha date, turno text, rol text, real numeric, ideal numeric)
    on conflict (fecha, turno, rol) do update set real = excluded.real, ideal = excluded.ideal where vivo and h.fecha >= f and (h.real, h.ideal) is distinct from (excluded.real, excluded.ideal);
  insert into canales_dia as c (fecha, canal, tienda, capacidad, bultos) select f, n.canal, n.tienda, n.capacidad, n.bultos from jsonb_to_recordset(p->'canales') as n(canal int, tienda text, capacidad numeric, bultos numeric)
    on conflict (fecha, canal) do update set tienda = excluded.tienda, capacidad = excluded.capacidad, bultos = excluded.bultos where vivo and (c.tienda, c.capacidad, c.bultos) is distinct from (excluded.tienda, excluded.capacidad, excluded.bultos);

  -- última hora del nocturno, capturada poco después del cierre: completa el día que acaba de cerrar, sin cambiar lo demás
  if g is not null then
    update dias set datos = p->'cierre'->'datos' where fecha = g;
    update expedicion_dia set filas = p->'cierre'->'expedicion' where fecha = g and jsonb_typeof(p->'cierre'->'expedicion') = 'array';
  end if;

  insert into lecturas (at, archivo, origen, diurno, mixto, nocturno, cobertura, ocupacion, repos_criticas, repos_max)
    select leido, p->'info'->>'archivo', p->>'origen', n.* from jsonb_to_record(p->'resumen') as n(diurno numeric, mixto numeric, nocturno numeric, cobertura numeric, ocupacion numeric, repos_criticas int, repos_max numeric)
    on conflict (at) do update set archivo = excluded.archivo, origen = excluded.origen, diurno = excluded.diurno, mixto = excluded.mixto, nocturno = excluded.nocturno, cobertura = excluded.cobertura, ocupacion = excluded.ocupacion, repos_criticas = excluded.repos_criticas, repos_max = excluded.repos_max;

  update estado set version = gen_random_uuid()::text where id = 1;
  if vivo then update estado e set datos = p->'datos', info = p->'info', at = leido, huella = p->>'huella' where id = 1; end if;
  return jsonb_build_object('cambio', true, 'enVivo', vivo, 'fecha', f);
end $$;

revoke execute on function bloques_guardados(date), guardar_lectura(jsonb) from public, anon, authenticated;
grant execute on function bloques_guardados(date), guardar_lectura(jsonb) to service_role;

-- Si ya corriste la lectura automática anterior (cada minuto), la baja a cada 10 minutos y agrega las lecturas del cierre.
do $$
declare orden text;
begin
  if to_regclass('cron.job') is null then return; end if;
  execute 'select command from cron.job where jobname = ''leer-excel''' into orden;
  if orden is null then return; end if;
  perform cron.schedule('leer-excel', '*/10 * * * *', orden);
  perform cron.schedule('leer-cierre', '55-59 12 * * *', orden); -- 6:55 a 6:59 a. m. de Guatemala
end $$;

notify pgrst, 'reload schema';
