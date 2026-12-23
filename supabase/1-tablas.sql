-- Pega este archivo completo en Supabase > SQL Editor y presiona Run. Se puede correr más de una vez.

-- Quién puede entrar. rol: 'lector' solo ve; 'editor' también sube el Excel y conecta OneDrive.
create table if not exists usuarios (
  correo text primary key check (correo = lower(correo)),
  rol text not null default 'lector' check (rol in ('lector', 'editor'))
);

-- Lo que se ve "en vivo" (una sola fila).
create table if not exists estado (
  id int primary key check (id = 1),
  version text,              -- cambia cada vez que hay algo nuevo que mostrar
  datos jsonb,
  info jsonb,                -- archivo, hora, avisos, límite de reposiciones
  at timestamptz,            -- hora de los datos
  huella text,
  intento_at timestamptz,    -- última vez que se intentó leer el Excel en línea
  revisado_at timestamptz,   -- última lectura correcta
  fuente_version text,
  error text
);
insert into estado (id) values (1) on conflict do nothing;

-- Histórico: el tablero completo de cada día de operación (cierra a las 7:00 a. m.).
create table if not exists dias (
  fecha date primary key,
  at timestamptz not null,
  archivo text,
  info jsonb,
  datos jsonb not null
);

-- Histórico: cada cambio del Excel deja un punto (gráfica "Evolución entre cargas").
create table if not exists lecturas (
  at timestamptz primary key,
  archivo text, origen text,
  diurno numeric, mixto numeric, nocturno numeric,
  cobertura numeric, ocupacion numeric, repos_criticas int, repos_max numeric
);

-- Histórico: expedición por pareja, como la muestra el portal.
create table if not exists expedicion_dia (
  fecha date primary key,
  filas jsonb not null
);

-- Histórico: una fila por hora, lista para reportes, comparaciones y Power BI.
create table if not exists horas (
  fecha date not null,
  area text not null check (area in ('turno', 'picking', 'montacargas', 'expedicion', 'reposiciones')),
  turno text not null default '',
  persona text not null default '',
  hora text not null,
  real numeric not null,
  meta numeric,
  detalle jsonb,
  primary key (fecha, area, turno, persona, hora)
);

create table if not exists personal_dia (
  fecha date not null, turno text not null, rol text not null,
  real numeric not null, ideal numeric,
  primary key (fecha, turno, rol)
);

create table if not exists canales_dia (
  fecha date not null, canal int not null,
  tienda text, capacidad numeric, bultos numeric,
  primary key (fecha, canal)
);

-- Conexión con Microsoft 365 (va cifrada).
create table if not exists conexion (
  id int primary key check (id = 1),
  token text not null,
  cuenta text,
  at timestamptz not null default now()
);

-- Quién hizo qué: entradas al portal, Excel subidos, conexiones.
create table if not exists actividad (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  correo text not null, accion text not null, detalle jsonb
);

-- Nadie lee estas tablas directamente desde internet: solo el servidor del portal, con la clave secreta.
alter table usuarios enable row level security;
alter table estado enable row level security;
alter table dias enable row level security;
alter table lecturas enable row level security;
alter table expedicion_dia enable row level security;
alter table horas enable row level security;
alter table personal_dia enable row level security;
alter table canales_dia enable row level security;
alter table conexion enable row level security;
alter table actividad enable row level security;
revoke all on usuarios, estado, dias, lecturas, expedicion_dia, horas, personal_dia, canales_dia, conexion, actividad from anon, authenticated;
grant select, insert, update, delete on usuarios, estado, dias, lecturas, expedicion_dia, horas, personal_dia, canales_dia, conexion, actividad to service_role;

-- Reparte el turno de lectura: solo una petición a la vez lee el Excel. No devuelve filas si alguien acaba de leer.
create or replace function tomar_turno(espera_ms int) returns table (version_anterior text)
language sql set search_path = public as $$
  update estado set intento_at = now()
  where id = 1 and (intento_at is null or intento_at < now() - espera_ms * interval '1 millisecond')
  returning fuente_version;
$$;
revoke execute on function tomar_turno(int) from public, anon, authenticated;
grant execute on function tomar_turno(int) to service_role;
