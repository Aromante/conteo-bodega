Plantilla de Mapeo — Odoo ↔ Supabase
====================================

Completa esta tabla con los IDs y referencias necesarias. Puedes copiar/pegar desde Odoo o archivos técnicos.

- Ubicación de bodega
  - Nombre: WH/Existencias
  - `location_id`: 8
  - `external_id`: stock.stock_location_stock

- Categorías de producto a incluir (insumos de bodega)
  - Para cada categoría: `name`, `id` (int), `external_id` (si aplica), comentarios.

| name            | id (int) | external_id                    | notas                         |
|-----------------|----------|--------------------------------|-------------------------------|
| Etiquetas       |     8    |                                | Ruta completa: Gastos / Gastos de operación / Costo de producción / Materia Prima / Etiquetas                              |
| Esencias        |     7    |                                |                               |
| Embotellado     |     6    |                                |                               |
| Embalaje        |     5    |                                |                               |
| Fluidos         |     9    |                                |                               |
| R2S             |     2    |                                |   Esta categoría no es de insumos, es el producto final, es la única categoría que no es de insumos que se cuenta también en bodega|

- Unidades de medida (opcional, si requiere mapeo explícito)
  - Para cada UoM: `name`, `id` (int), `category`. En vez de mapear esto, prefiero que lean a través de la api con odoo el product.product de cada registro de producto que entra en las categorías definidas previamente, y que desde ahí saque el dashboard la unidad de medida default de cada producto. 

| uom_name | uom_id | category        | notas |
|----------|--------|-----------------|-------|
| Unidad   |        | Unit            |       |
| mL       |        | Weight/Volume   |       |

- Observaciones
  - Si algún producto requiere tratamiento especial (p.ej., PT con lote en v2), anotarlo aquí.

