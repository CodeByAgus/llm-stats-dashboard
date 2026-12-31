-- Permite lectura pública mediante la clave anon; no habilita escrituras.
drop policy if exists "Lectura pública de llm_models" on public.llm_models;
create policy "Lectura pública de llm_models"
  on public.llm_models
  for select
  to anon
  using (true);

drop policy if exists "Lectura pública de dataset_meta" on public.dataset_meta;
create policy "Lectura pública de dataset_meta"
  on public.dataset_meta
  for select
  to anon
  using (true);
