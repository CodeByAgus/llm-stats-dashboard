-- Reemplaza los datos dentro de una transacción y limita la ejecución al secreto de servidor.
create or replace function public.reemplazar_dataset(
  p_modelos_llm jsonb,
  p_modelos_arena jsonb,
  p_metadata jsonb
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
  columnas_llm text;
  columnas_arena text;
  columnas_meta text;
  tipo_valor_meta text;
begin
  if jsonb_typeof(p_modelos_llm) is distinct from 'array' then
    raise exception 'p_modelos_llm debe ser una lista';
  end if;
  if jsonb_array_length(p_modelos_llm) = 0 then
    raise exception 'p_modelos_llm debe ser una lista no vacía';
  end if;
  if jsonb_typeof(p_modelos_arena) is distinct from 'array' then
    raise exception 'p_modelos_arena debe ser una lista';
  end if;
  if jsonb_typeof(p_metadata) is distinct from 'object' then
    raise exception 'p_metadata debe ser un objeto';
  end if;

  select string_agg(format('%I', columna.column_name), ', ' order by columna.ordinal_position)
    into columnas_llm
    from information_schema.columns as columna
   where columna.table_schema = 'public'
     and columna.table_name = 'llm_models'
     and columna.is_generated = 'NEVER'
     and columna.is_identity = 'NO'
     and exists (
       select 1
         from jsonb_array_elements(p_modelos_llm) as fila(datos)
        where fila.datos ? columna.column_name
     );

  if columnas_llm is null then
    raise exception 'No hay columnas compatibles entre el dataset y public.llm_models';
  end if;

  delete from public.llm_models;
  execute format(
    'insert into public.llm_models (%1$s) select %1$s from jsonb_populate_recordset(null::public.llm_models, $1)',
    columnas_llm
  ) using p_modelos_llm;

  delete from public.arena_models;
  if jsonb_array_length(p_modelos_arena) > 0 then
    select string_agg(format('%I', columna.column_name), ', ' order by columna.ordinal_position)
      into columnas_arena
      from information_schema.columns as columna
     where columna.table_schema = 'public'
       and columna.table_name = 'arena_models'
       and columna.is_generated = 'NEVER'
       and columna.is_identity = 'NO'
       and exists (
         select 1
           from jsonb_array_elements(p_modelos_arena) as fila(datos)
          where fila.datos ? columna.column_name
       );

    if columnas_arena is null then
      raise exception 'No hay columnas compatibles entre el dataset y public.arena_models';
    end if;

    execute format(
      'insert into public.arena_models (%1$s) select %1$s from jsonb_populate_recordset(null::public.arena_models, $1)',
      columnas_arena
    ) using p_modelos_arena;
  end if;

  if exists (
    select 1
      from information_schema.columns
     where table_schema = 'public'
       and table_name = 'dataset_meta'
       and column_name = 'key'
  ) and exists (
    select 1
      from information_schema.columns
     where table_schema = 'public'
       and table_name = 'dataset_meta'
       and column_name = 'value'
  ) then
    select data_type
      into tipo_valor_meta
      from information_schema.columns
     where table_schema = 'public'
       and table_name = 'dataset_meta'
       and column_name = 'value';

    if not exists (
      select 1
        from information_schema.columns
       where table_schema = 'public'
         and table_name = 'dataset_meta'
         and is_nullable = 'NO'
         and column_default is null
         and is_identity = 'NO'
         and is_generated = 'NEVER'
         and column_name not in ('key', 'value')
    ) then
      delete from public.dataset_meta;
      if tipo_valor_meta = 'jsonb' then
        execute
          'insert into public.dataset_meta ("key", "value") select key, value from jsonb_each($1)'
          using p_metadata;
      elsif tipo_valor_meta = 'json' then
        execute
          'insert into public.dataset_meta ("key", "value") select key, value::json from jsonb_each($1)'
          using p_metadata;
      else
        execute
          'insert into public.dataset_meta ("key", "value") select key, value from jsonb_each_text($1)'
          using p_metadata;
      end if;
    end if;
  else
    select string_agg(format('%I', columna.column_name), ', ' order by columna.ordinal_position)
      into columnas_meta
      from information_schema.columns as columna
     where columna.table_schema = 'public'
       and columna.table_name = 'dataset_meta'
       and columna.is_generated = 'NEVER'
       and columna.is_identity = 'NO'
       and columna.column_name in (select jsonb_object_keys(p_metadata));

    if columnas_meta is not null and not exists (
      select 1
        from information_schema.columns as columna
       where columna.table_schema = 'public'
         and columna.table_name = 'dataset_meta'
         and columna.is_nullable = 'NO'
         and columna.column_default is null
         and columna.is_identity = 'NO'
         and columna.is_generated = 'NEVER'
         and not (p_metadata ? columna.column_name)
    ) then
      delete from public.dataset_meta;
      execute format(
        'insert into public.dataset_meta (%1$s) select %1$s from jsonb_populate_record(null::public.dataset_meta, $1)',
        columnas_meta
      ) using p_metadata;
    end if;
  end if;
end;
$function$;

revoke all on function public.reemplazar_dataset(jsonb, jsonb, jsonb) from public;
revoke all on function public.reemplazar_dataset(jsonb, jsonb, jsonb) from anon, authenticated;
grant execute on function public.reemplazar_dataset(jsonb, jsonb, jsonb) to service_role;

notify pgrst, 'reload schema';
