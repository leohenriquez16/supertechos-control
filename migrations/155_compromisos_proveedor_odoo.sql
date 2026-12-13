-- v8.110.0: Flujo de Caja — proveedor de Odoo en los compromisos fijos.
-- Si el compromiso llega con factura (Mapfre, Claro, Ma T Prima…), el flujo lo
-- omite cuando esa factura ya está pendiente en la CxP de Odoo (no contarlo doble).
ALTER TABLE cont_compromisos_fijos ADD COLUMN IF NOT EXISTS proveedor_odoo text;
NOTIFY pgrst, 'reload schema';
