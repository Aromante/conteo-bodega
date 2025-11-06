Operaciones — Queries y Comandos (Supabase + Worker)
===================================================

Este archivo concentra los SQL y comandos que tú ejecutas para dejar todo listo y validar el flujo del dashboard de conteo.

Supabase — SQL (ejecutar en el SQL Editor)
-----------------------------------------

1) Extensión de hashing (si no está)
```sql
create extension if not exists pgcrypto;
```

2) Índices recomendados
```sql
create index if not exists idx_inventory_snapshot_loc_prod
  on public.inventory_snapshot(location_id, product_id);

create index if not exists idx_inventory_count_lines_count_prod
  on public.inventory_count_lines(count_id, product_id);
```

3) Vista para catálogo + existencias (WH/Existencias id=8)
```sql
create or replace view public.v_inventory_product_with_stock as
select
  p.product_id,
  p.product_name,
  p.default_code,
  p.barcode,
  p.category_id,
  p.category_name,
  p.uom_id,
  p.uom_name,
  coalesce(s.qty_on_hand, 0)::numeric as system_qty
from public.inventory_products p
left join public.inventory_snapshot s
  on s.product_id = p.product_id
 and s.location_id = 8
where coalesce(p.active, true) is true;
```

4) RPC consolidada del dashboard (opcional, para consumir todo desde una sola llamada)
```sql
create or replace function public.inventory_dashboard(p_count_id uuid)
returns table (
  product_id int,
  product_name text,
  default_code text,
  barcode text,
  category_id int,
  category_name text,
  uom_id int,
  uom_name text,
  system_qty numeric,
  counted_qty numeric,
  diff_qty numeric
)
language sql
stable
as $$
  select
    v.product_id, v.product_name, v.default_code, v.barcode,
    v.category_id, v.category_name, v.uom_id, v.uom_name,
    v.system_qty,
    l.counted_qty,
    (coalesce(l.counted_qty, 0) - v.system_qty) as diff_qty
  from public.v_inventory_product_with_stock v
  left join public.inventory_count_lines l
    on l.count_id = p_count_id and l.product_id = v.product_id
  order by v.category_name nulls last, v.product_name;
$$;
```

6) (Alternativa) Importar view+RPC desde migración incluida
- Archivo: `supabase/migrations/20251104_inventory_dashboard_view.sql`
- Contiene la vista `v_inventory_product_with_stock` y la función `inventory_dashboard(p_count_id uuid)` con `diff_qty` = null cuando no hay `counted_qty`.

5) Ajuste de contraseña (si la tabla estaba vacía)
```sql
-- Crea registro singleton si no existe
insert into public.inventory_settings (supervisor_pass_hash)
select null
where not exists (select 1 from public.inventory_settings);

-- Establece la contraseña (reemplaza TU_PASSWORD)
update public.inventory_settings
set supervisor_pass_hash = 'sha256:' || encode(digest('TU_PASSWORD','sha256'),'hex');

-- Verifica
select id, supervisor_pass_hash, created_at
from public.inventory_settings;
```

Worker — Deploy, sincronización y prueba
---------------------------------------

Actualizar/Deploy del Worker (desde `conteo-bodega/worker`)
```bash
npm i
npx wrangler deploy --env=production
```

Variables (wrangler.toml)
- `CORS_ORIGIN`: lista separada por comas de dominios permitidos (en dev está "*").
- `REFRESH_MAX_AGE_MIN`: minutos máximos de antigüedad para refrescar catálogo/snapshot automáticamente (default 15).
- `APPLY_DRIFT_TOLERANCE`: tolerancia en unidades para drift entre `system_qty` guardado y snapshot actual (default 0).
- `APPLY_REQUIRE_NO_DRIFT`: si `1`, bloquea `apply` cuando existan drifts > tolerancia.

PowerShell (Windows)
```powershell
# Refrescar catálogo (Odoo → inventory_products)
Invoke-RestMethod -Method Post -ContentType "application/json" `
  -Uri "https://conteo-inventario.wispy-unit-fc23.workers.dev/api/inventory/catalog/refresh"

# Refrescar snapshot (Odoo → inventory_snapshot)
Invoke-RestMethod -Method Post -ContentType "application/json" `
  -Uri "https://conteo-inventario.wispy-unit-fc23.workers.dev/api/inventory/snapshot/refresh"

# Crear conteo (location 8)
$c = Invoke-RestMethod -Method Post -ContentType "application/json" `
  -Uri "https://conteo-inventario.wispy-unit-fc23.workers.dev/api/inventory/counts?preload=true" `
  -Body '{"location_id":8}'
$c

# Cargar líneas (ejemplo: cambia product_id y cantidades)
Invoke-RestMethod -Method Patch -ContentType "application/json" `
  -Uri "https://conteo-inventario.wispy-unit-fc23.workers.dev/api/inventory/counts/$($c.id)/lines" `
  -Body '{"lines":[{"product_id":123,"counted_qty":10},{"product_id":456,"counted_qty":0}]}'

# Marcar captura finalizada
Invoke-RestMethod -Method Post -ContentType "application/json" `
  -Uri "https://conteo-inventario.wispy-unit-fc23.workers.dev/api/inventory/counts/$($c.id)/submit" `
  -Body '{}'

# Aplicar en Odoo (si configuraste password en inventory_settings, añade x-supervisor-pass)
Invoke-RestMethod -Method Post -ContentType "application/json" `
  -Headers @{ 'x-supervisor-pass' = 'TU_PASSWORD' } `
  -Uri "https://conteo-inventario.wispy-unit-fc23.workers.dev/api/inventory/counts/$($c.id)/apply" `
  -Body '{"apply_title":"<YYMMDD> - Conteo inventario bodega"}'

# Ver catálogo y productos (sanidad)
Invoke-RestMethod -Method Get -Uri "https://conteo-inventario.wispy-unit-fc23.workers.dev/api/inventory/catalog"
Invoke-RestMethod -Method Get -Uri "https://conteo-inventario.wispy-unit-fc23.workers.dev/api/inventory/products"

# Vista consolidada del conteo (RPC)
Invoke-RestMethod -Method Get -Uri "https://conteo-inventario.wispy-unit-fc23.workers.dev/api/inventory/counts/$($c.id)/dashboard"
```

curl (alternativa)
```bash
# Refrescar catálogo y snapshot
curl -X POST https://conteo-inventario.wispy-unit-fc23.workers.dev/api/inventory/catalog/refresh
curl -X POST https://conteo-inventario.wispy-unit-fc23.workers.dev/api/inventory/snapshot/refresh

# Crear conteo
COUNT_ID=$(curl -s -X POST "https://conteo-inventario.wispy-unit-fc23.workers.dev/api/inventory/counts" \
  -H 'content-type: application/json' -d '{"location_id":8}' | jq -r .id)

# Cargar líneas de ejemplo
curl -s -X PATCH "https://conteo-inventario.wispy-unit-fc23.workers.dev/api/inventory/counts/$COUNT_ID/lines" \
  -H 'content-type: application/json' -d '{"lines":[{"product_id":123,"counted_qty":10}]}'

# Captura finalizada
curl -s -X POST "https://conteo-inventario.wispy-unit-fc23.workers.dev/api/inventory/counts/$COUNT_ID/submit" \
  -H 'content-type: application/json' -d '{}'

# Aplicar (añade header si protegiste con pass)
curl -s -X POST "https://conteo-inventario.wispy-unit-fc23.workers.dev/api/inventory/counts/$COUNT_ID/apply" \
  -H 'content-type: application/json' \
  -H 'x-supervisor-pass: TU_PASSWORD' \
  -d '{"apply_title":"<YYMMDD> - Conteo inventario bodega"}'
```

Notas
-----
- Los endpoints `/catalog/refresh` y `/snapshot/refresh` también corren cada hora por cron.
- Si protegiste la aplicación con contraseña, `x-supervisor-pass` es obligatorio en `/apply`.
- Si usas la RPC `inventory_dashboard`, consume todo desde una sola consulta para el frontend.
