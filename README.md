Conteo de Inventario — Bodega (v1)
==================================

Objetivo
- Interfaz tipo "Inventario físico" de Odoo para capturar, validar y aplicar conteos de inventario en la bodega de producción.
- Flujo en dos pasos: 1) Captura finalizada (operador) 2) Inventario ajustado (supervisor, con contraseña temporal en v1).

Alcance (v1)
- Listado de insumos (categorías de bodega) con: Producto, Categoría, UoM, En sistema, Contado (editable), Diferencia.
- Agrupar por categoría; buscar/filtrar; navegación por teclado (Tab/Enter) para captura rápida.
- Botón "Captura finalizada" (no impacta Odoo) y botón "Aplicar" (protegido por contraseña; impacta Odoo).
- Historial de conteos: fecha, estatus, líneas con (previo, contado, diferencia).
- Sin lotes/series en v1 (documentado para v2, sólo PT tendrá lote más adelante).
- Refresco de snapshot "En sistema": 1 vez por hora vía cron + botón de refresco manual.

Novedades (MVP implementado)
- UI modernizada con TailwindCSS (agrupación por categoría y tabla responsive).
- Precarga de productos por categoría vía catálogo local en Supabase (`inventory_products`).
- Sincronización desde Odoo v18 en el Worker `conteo-inventario`:
  - Catálogo de productos: `POST /api/inventory/catalog/refresh` (upsert en `inventory_products`).
  - Snapshot de existencias: `POST /api/inventory/snapshot/refresh` (upsert en `inventory_snapshot`).
  - Cron cada hora ejecuta ambos refrescos.

Arquitectura
- Frontend: Vite + React + TS (este directorio).
- Backend: Cloudflare Worker `conteo-inventario` (rutas `/api/inventory/*`), JSON‑RPC a Odoo 18 (`stock.quant` y `product.product`), Service Role a Supabase.
- Supabase: Tablas `inventory_snapshot`, `inventory_counts`, `inventory_count_lines`, `inventory_count_logs`, `inventory_settings`.
  - Nuevo: `inventory_products` (catálogo que incluye productos con 0 existencias para precargar la UI).

Conexiones
- Odoo 18.0 (odoo.sh): ajustes desde `stock.quant` en ubicación `WH/Existencias` (id=8, external_id=stock.stock_location_stock).
- Supabase: persistencia y snapshot; auth opcional futura. En v1, el botón "Aplicar" requiere contraseña (guardada en `inventory_settings`).

Desarrollo local
1) Frontend
   - `npm i`
   - `npm run dev` (http://127.0.0.1:8089 por defecto; ver vite.config.ts)
   - Variables: ver `.env.example` y `.env.example.pages`.
2) Worker
   - Ver `worker/README.md` (Wrangler); define secrets y `CORS_ORIGIN`.
3) Supabase
   - Ejecuta SQL de `supabase/migrations/*.sql` (incluye `inventory_products`).

Despliegue
- Pages (frontend): root `conteo-bodega/`, build `npm ci && npm run build`, output `dist`, variables `VITE_API_BASE`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`.
- Worker: `wrangler publish` con secrets de Odoo y Supabase. Cron cada hora para snapshot.

Documentación
- `SPEC.md`: diseño funcional y técnico.
- `API.md`: contrato de API del Worker.
- `ODOO-MAPPING.md`: plantilla para que compartas IDs/externals de categorías y cualquier mapeo requerido.
- `supabase/migrations/*.sql`: esquema de tablas.
 - `PROGRESS.md`: bitácora de avances y pendientes.
