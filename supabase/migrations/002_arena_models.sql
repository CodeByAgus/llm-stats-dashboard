-- Crea la tabla de modelos de arenas y habilita lectura pública únicamente.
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

alter table public.arena_models enable row level security;

drop policy if exists "Lectura pública de arena_models" on public.arena_models;
create policy "Lectura pública de arena_models"
  on public.arena_models
  for select
  to anon
  using (true);
