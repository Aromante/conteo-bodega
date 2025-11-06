Especificación — Conteo de Inventario (v1)
=========================================

Contexto
- Odoo v18.0 en odoo.sh. Ajustes desde `stock.quant` en `WH/Existencias` (id=8, external_id=stock.stock_location_stock).
- Sin lotes/series en v1. UoM: usar la unidad predeterminada del producto y mostrar su nombre en UI.
- Roles: operador (captura, submit) y supervisor (aplica). En v1, "Aplicar" requiere contraseña (guardada en Supabase `inventory_settings`).

Flujo
1) Operador crea conteo → se lista inventario (insumos por categorías de bodega) con snapshot "En sistema".
2) Edita columna "Contado" (navegación Tab/Enter), UI calcula `Diferencia = Contado - EnSistema`.
3) Marca "Captura finalizada" (status `capture_done`). No impacta Odoo.
4) Supervisor ingresa contraseña, pulsa "Aplicar" → Worker:
   - Refresca snapshot puntual para sanity‑check (opcional, warn si cambia mucho).
   - Aplica ajuste en Odoo via JSON‑RPC `stock.quant` (ver detalles abajo).
   - Marca `applied` y guarda referencia en logs.

Modelo de datos (Supabase)
- inventory_settings
  - id (uuid pk), supervisor_pass_hash (text), refresh_cron_enabled (bool), refresh_interval_minutes (int), created_at

- inventory_snapshot
  - product_id (int), product_name (text), default_code (text), barcode (text), category_id (int), category_name (text)
  - uom_id (int), uom_name (text), location_id (int), qty_on_hand (numeric), updated_at (timestamptz)
  - pk: (product_id, location_id)

- inventory_counts
  - id (uuid pk), status (text: in_progress|capture_done|applied)
  - location_id (int), location_name (text)
  - category_filter (jsonb null), note (text), apply_title (text)
  - created_by (text), approved_by (text), applied_by (text)
  - created_at, updated_at, odoo_context (jsonb), odoo_result (jsonb)

- inventory_count_lines
  - id (uuid pk), count_id (uuid fk), product_id (int), product_name (text)
  - default_code (text), barcode (text), category_id (int), category_name (text)
  - uom_id (int), uom_name (text)
  - system_qty (numeric), counted_qty (numeric), diff_qty (numeric generated always as (counted_qty - system_qty))
  - unique (count_id, product_id)

- inventory_count_logs
  - id (uuid pk), count_id (uuid fk), kind (text), detail (jsonb), created_at

- inventory_products (nuevo)
  - `product_id` (pk), `product_name`, `default_code`, `barcode`, `category_id`, `category_name`, `uom_id`, `uom_name`, `active`, `last_seen_at`, `updated_at`.
  - Fuente: Odoo `product.product` filtrado por `INCLUDE_CATEGORY_IDS` (mapeado en `ODOO-MAPPING.md`).

Sincronización (catálogo + snapshot)
- Catálogo: el Worker llama a Odoo `product.product` y upserta en `inventory_products` (incluye productos con 0 existencias) — se usa para precargar la UI por categoría.
- Snapshot: el Worker llama a `stock.quant` y resume cantidad por `product_id` en `inventory_snapshot`.
- Cron: cada hora ejecuta ambos refrescos; la UI puede forzar con endpoints `/catalog/refresh` y `/snapshot/refresh`.

API del Worker (contrato)
- GET  `/api/inventory/products`  params: `q?`, `category_ids?` (csv), `limit?`, `offset?`
  - Devuelve join de `inventory_snapshot` + metadatos de producto para UI.
- POST `/api/inventory/counts`
  - body: { location_id: int (8), category_ids?: int[], preload?: boolean, note?: string }
  - crea cabecera y opcionalmente precarga líneas con `system_qty` desde snapshot actual.
- GET  `/api/inventory/counts/:id`
- PATCH `/api/inventory/counts/:id/lines`
  - body: { lines: { product_id: int, counted_qty: number }[] }
- POST `/api/inventory/counts/:id/submit`
  - body: { note?: string }
  - cambia status → `capture_done`.
- POST `/api/inventory/counts/:id/apply`
  - headers: `x-supervisor-pass: <plaintext>` (v1)
  - body: { apply_title: string }  (ej. `251103 - Conteo inventario bodega`)
  - Relee snapshot puntual (opc), aplica en Odoo y marca `applied`.
- POST `/api/inventory/snapshot/refresh`
  - Forza refresco de `inventory_snapshot` desde Odoo. Protegido por pass o allowlist.

Odoo (JSON‑RPC) — stock.quant
- Ubicación: `WH/Existencias` (id=8). Se ajusta por `product_id` + `location_id=8`.
- Estrategia:
  - Para cada línea con diferencia: establecer `inventory_quantity` en el quant correcto (producto+ubicación) y llamar `action_apply_inventory` para persistir. En v18, la API puede involucrar contexto específico; validar en implementación.
  - Título de ajuste (`apply_title`): agregar en contexto/nota a movimientos creados. Si no aplica directo, registrar en `inventory_count_logs` y en la referencia de Odoo (p.ej., en `stock.move` `reference`).
  - Idempotencia: registrar `odoo_result` y no reintentar si `applied`.

Teclado y UX
- Celda editable: Enter confirma y baja; Shift+Enter sube; Tab/Shift+Tab navega entre columnas/filas.
- Guardado incremental (debounce) y bulk patch al soltar.
- Agrupar por categoría (expand/collapse); buscador de texto y filtro por categoría.

V2 (no incluido v1)
- Lotes (para producto terminado), escáner de código de barras, exportar Excel/PDF desde historial, auth por roles en Supabase.
