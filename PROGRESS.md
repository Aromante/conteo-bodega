Conteo de Inventario — Progreso
===============================

2025-11-04 — MVP con catálogo y Tailwind
- UI: reestilizada con Tailwind; agrupación por categoría; búsqueda local; captura de “Contado”; cálculo de diferencia.
- Precarga: catálogo `inventory_products` para listar todos los productos por categoría (incluye existencias 0).
- Worker `conteo-inventario`:
  - `/catalog/refresh` (Odoo → `inventory_products`) y `/catalog` (listar catálogo).
  - `/snapshot/refresh` (Odoo → `inventory_snapshot`) y `/products` (listar snapshot).
  - Cron horario ejecuta ambos refrescos.
- Conteo: `POST /counts`, `PATCH /counts/:id/lines`, `POST /counts/:id/submit`.
- Aplicación en Odoo: `POST /counts/:id/apply` (con título y pass opcional `sha256:` en settings).

Pendientes (prioridad alta)
- Historial UI: consumir `v_inventory_count_summary` y vista detalle de líneas. [COMPLETADO]
- CORS: endurecer `CORS_ORIGIN` al dominio Pages/Shell y validar en código.
- Drift-check: (configurable) hoy habilitado con tolerancia=0 y `APPLY_REQUIRE_NO_DRIFT=0`; decidir si activar bloqueo estricto.

Pendientes (v2 / siguientes)
- Escáner de código de barras en captura.
- Exportar Excel/PDF desde historial.
- Lotes (solo PT) y conteo por lote cuando se active.
- Auth por roles en Supabase en vez de contraseña.

Notas operativas
- Odoo: `ODOO_URL=https://aromantemx.odoo.com`, `ODOO_DB=aromante-aromante-master-20090002`, ubicación WH/Existencias (id=8).
- Categorías incluidas en sync: `8,7,6,5,9,2` (ver `ODOO-MAPPING.md`).

2025-11-05 — Estado y checklist
--------------------------------

Hecho hoy (y verificado)
- Frontend: “Refrescar ahora” (POST `/catalog/refresh` + `/snapshot/refresh`) y recarga de datos.
- Frontend: “Aplicar en Odoo” (modal con título + contraseña opcional) → POST `/counts/:id/apply`.
- Backend: `GET /counts/:id/dashboard` (RPC consolidada) y `POST /counts?preload=true` (preload server-side).
- Regla “solo contado”: UI no calcula dif si `counted_qty` es vacío y backend no ajusta sin contar.

Restante del checklist
- Validar “Aplicar” end-to-end con un conteo real (Odoo debe reflejar ajustes; revisar `inventory_count_logs`).
- Endurecer CORS (`CORS_ORIGIN` en wrangler.toml) al dominio Pages/Shell y redeploy.
- Definir si activar `APPLY_REQUIRE_NO_DRIFT=1` (bloqueo estricto cuando snapshot difiera de `system_qty` guardado).

2025-11-05 — Implementación de Historial
- Worker: GET `/api/inventory/counts` devuelve resumen desde la vista `v_inventory_count_summary` (ordenado por `created_at.desc`, con `limit/offset`).
- Frontend: `/history` muestra la tabla de conteos (id, status, fecha, total_abs_diff, lines) y un modal de detalle por conteo (GET `/counts/:id/dashboard`).
- Sin cambios en estética general; se usan estilos Tailwind consistentes con la vista principal.
