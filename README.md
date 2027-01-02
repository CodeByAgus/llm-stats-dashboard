# llm-stats-dashboard

Tablero que compara modelos de inteligencia artificial en un solo lugar. Muestra un ranking de modelos de lenguaje con su puntuación, precio, tamaño de memoria y capacidades, y también modelos de imagen, video y voz.

## Cómo funciona el pipeline

1. **GitHub Actions** ejecuta `Scripts/fetch_llmstats.py` (`.github/workflows/update-data.yml`, manual o diario).
2. El script descarga el dataset desde `llm-stats.com` / API pública de ZeroEval, genera archivos locales en `data/` y **sube los datos a Supabase** (`llm_models`, `arena_models`, `dataset_meta`).
3. La web en `web/` lee directamente de Supabase (REST con clave publishable) y se despliega en GitHub Pages (`.github/workflows/pages.yml`).

## Configuración necesaria (una sola vez)

### Supabase
1. Ejecuta la migración `supabase/migrations/003_pipeline_schema.sql` en el SQL Editor de tu proyecto Supabase (crea tablas, constraints de upsert y políticas de lectura pública).
2. En GitHub > Settings > Secrets and variables > Actions, crea estos secretos:
   - `SUPABASE_URL`: URL del proyecto (ej. `https://<project-ref>.supabase.co`)
   - `SUPABASE_SERVICE_ROLE_KEY`: service role key (solo en GitHub Secrets; **nunca** en frontend).

### Web
- `web/config.js` ya usa la URL y la clave *publishable/anon* (solo lectura). No uses la service role en el frontend.

## Ejecución manual

- Local (solo genera `data/` si no hay secretos de Supabase):
  ```bash
  pip install -r requirements.txt
  python Scripts/fetch_llmstats.py
  ```
- Local con carga a Supabase:
  ```bash
  export SUPABASE_URL="https://<project-ref>.supabase.co"
  export SUPABASE_SERVICE_ROLE_KEY="<service-role-key>"
  python Scripts/fetch_llmstats.py
  ```
- GitHub Actions: pestaña **Actions** > **Actualizar dataset** > **Run workflow**.
