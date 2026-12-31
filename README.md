# llm-stats-dashboard
Es un tablero que compara modelos de inteligencia artificial en un solo lugar. Muestra un ranking de modelos de lenguaje con su puntuación, precio, tamaño de memoria y capacidades, y también modelos de imagen, video y voz.

## Actualización automática

El flujo `.github/workflows/refresh.yml` descarga el dataset, ejecuta las pruebas y reemplaza los datos de Supabase de forma transaccional. Se ejecuta los días 1 y 15 de cada mes, o manualmente desde **Actions → Actualizar dataset de Supabase → Run workflow**.

Antes de ejecutarlo:

1. En Supabase, abre **SQL Editor** y ejecuta, en orden, `supabase/migrations/001_public_read.sql`, `002_arena_models.sql` y `003_replace_dataset.sql`.
2. En GitHub, abre **Settings → Secrets and variables → Actions** y crea el secreto `SUPABASE_SECRET_KEY` con una clave secreta de servidor nueva. No la pongas en `web/` ni en el repositorio.
3. En **Settings → Pages**, selecciona **GitHub Actions** como fuente. El flujo `pages.yml` publica `web/` cuando se actualiza `main`.

La web usa la clave pública `publishable/anon` de `web/config.js`; las lecturas públicas dependen de las políticas RLS de la primera migración. La clave secreta de Actions se usa únicamente para cargar el dataset.
