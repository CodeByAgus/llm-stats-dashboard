-- Esquema completo para el pipeline (idempotente).
-- Tablas de datos + metadata + constraints para upsert + RLS de lectura pública.

create table if not exists public.llm_models (
  model_id text primary key,
  type text not null default 'llm',
  model text,
  provider text,
  score double precision,
  usd_input_1m double precision,
  usd_output_1m double precision,
  mu double precision,
  sigma double precision,
  matches integer,
  rank integer,
  reasoning double precision,
  coding double precision,
  agent double precision,
  math double precision,
  vision double precision,
  context_window integer,
  is_open_source boolean,
  release_date text,
  updated_at timestamptz
);

-- Si la tabla ya existía con otro esquema, asegura columnas usadas por el pipeline.
alter table public.llm_models add column if not exists model_id text;
alter table public.llm_models add column if not exists type text;
alter table public.llm_models add column if not exists model text;
alter table public.llm_models add column if not exists provider text;
alter table public.llm_models add column if not exists score double precision;
alter table public.llm_models add column if not exists usd_input_1m double precision;
alter table public.llm_models add column if not exists usd_output_1m double precision;
alter table public.llm_models add column if not exists mu double precision;
alter table public.llm_models add column if not exists sigma double precision;
alter table public.llm_models add column if not exists matches integer;
alter table public.llm_models add column if not exists rank integer;
alter table public.llm_models add column if not exists reasoning double precision;
alter table public.llm_models add column if not exists coding double precision;
alter table public.llm_models add column if not exists agent double precision;
alter table public.llm_models add column if not exists math double precision;
alter table public.llm_models add column if not exists vision double precision;
alter table public.llm_models add column if not exists context_window integer;
alter table public.llm_models add column if not exists is_open_source boolean;
alter table public.llm_models add column if not exists release_date text;
alter table public.llm_models add column if not exists updated_at timestamptz;

-- Requisito para upsert(on_conflict=model_id) si la tabla preexistía sin PK.
create unique index if not exists llm_models_model_id_uidx on public.llm_models (model_id);

create table if not exists public.dataset_meta (
  key text primary key,
  value text,
  updated_at timestamptz default now()
);

alter table public.dataset_meta add column if not exists value text;
alter table public.dataset_meta add column if not exists updated_at timestamptz default now();

-- arena_models fue creada en 002; asegura constraint para upsert y columnas esperadas.
create table if not exists public.arena_models (
  type text,
  arena text,
  arena_label text,
  model text,
  provider text,
  model_id text,
  rank integer,
  score double precision,
  mu double precision,
  sigma double precision,
  matches integer,
  wins integer,
  win_rate double precision,
  price_usd double precision,
  price_unit text,
  price_source text,
  release_date text,
  is_open_source boolean,
  updated_at timestamptz
);

create unique index if not exists arena_models_type_arena_model_id_uidx
  on public.arena_models (type, arena, model_id);

alter table public.llm_models enable row level security;
alter table public.dataset_meta enable row level security;
alter table public.arena_models enable row level security;

drop policy if exists "Lectura pública de llm_models" on public.llm_models;
create policy "Lectura pública de llm_models"
  on public.llm_models for select to anon using (true);

drop policy if exists "Lectura pública de dataset_meta" on public.dataset_meta;
create policy "Lectura pública de dataset_meta"
  on public.dataset_meta for select to anon using (true);

drop policy if exists "Lectura pública de arena_models" on public.arena_models;
create policy "Lectura pública de arena_models"
  on public.arena_models for select to anon using (true);
