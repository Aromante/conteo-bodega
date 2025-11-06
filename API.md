API — conteo-inventario
======================

Base: `/api/inventory`

Auth y seguridad (v1)
- CORS: limitar a dominios del Shell/Pages.
- "Aplicar": encabezado `x-supervisor-pass` con contraseña en texto plano; el Worker valida contra `inventory_settings.supervisor_pass_hash` (bcrypt/argon2 recomendado). Para pruebas iniciales, se puede permitir hash nulo = deshabilitado.

Rutas
- GET `/products`
  - Query: `q?` (texto), `category_ids?` (csv ints), `limit?` (por defecto 200), `offset?`.
  - Respuesta: { items: [ { product_id, product_name, default_code, barcode, category_id, category_name, uom_id, uom_name, location_id, qty_on_hand } ], total }

- GET `/catalog`
  - Query: `q?` (texto), `category_ids?` (csv ints), `limit?`, `offset?`
  - Fuente: `inventory_products` (catálogo), útil para precargar UI incluso sin existencias actuales.
  - Respuesta: { items: [ { product_id, product_name, default_code, barcode, category_id, category_name, uom_id, uom_name, active } ], total }

- POST `/catalog/refresh`
  - Refresca catálogo desde Odoo `product.product` filtrando por `INCLUDE_CATEGORY_IDS`.
  - Respuesta: { ok: true, refreshed: number }

- POST `/counts`
  - Body: { location_id: int, category_ids?: int[], preload?: boolean, note?: string }
  - Si `preload=true`, precarga líneas (una por producto activo del catálogo) con `system_qty` desde snapshot y `counted_qty=null`.
  - Respuesta: { id, status, created_at }

- GET `/counts/:id`
  - Respuesta: { id, status, location_id, note, apply_title, created_at, updated_at, lines: [ { product_id, product_name, uom_name, system_qty, counted_qty, diff_qty } ] }

- GET `/counts`
  - Lista el resumen de conteos desde la vista `v_inventory_count_summary`.
  - Query: `limit?` (default 100, máx 500), `offset?`, `order?` (orden por defecto `created_at.desc`).
  - Respuesta: { items: [ { id, status, created_at, updated_at, location_id, location_name, total_abs_diff, lines } ], total }

- PATCH `/counts/:id/lines`
  - Body: { lines: [ { product_id: int, counted_qty: number } ] }
  - Respuesta: { updated: number }

- POST `/counts/:id/submit`
  - Body: { note?: string }
  - Respuesta: { ok: true, status: 'capture_done' }

- POST `/counts/:id/apply`
  - Headers: `x-supervisor-pass`
  - Body: { apply_title: string }
  - Respuesta: { ok: true, status: 'applied', odoo: { applied_lines: number, details: any } }
  - Regla: solo ajusta productos con `counted_qty` definido (no null/vacío) y distinto a `system_qty`.

- POST `/snapshot/refresh`
  - Body: { location_id?: int } (default 8)
  - Respuesta: { ok: true, refreshed: number }

- GET `/counts/:id/dashboard`
  - Devuelve la vista consolidada (RPC `inventory_dashboard`) con: sku, nombre, categoría, UoM, `system_qty`, `counted_qty`, `diff_qty`.
  - `diff_qty` es null si `counted_qty` es null.

Notas de sincronización
- El cron del Worker (cada hora) ejecuta `/catalog/refresh` y `/snapshot/refresh`.
- Para coherencia justo antes de conteo/aplicación, el flujo puede forzar refresh manual (frontend o automáticamente en `/counts`/`/apply`).

Errores
- 400: input inválido.
- 401/403: pass inválido o falta permiso.
- 409: conteo ya aplicado / conflicto de versionado.
- 500: error interno (detalles en logs).
