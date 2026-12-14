-- v8.111.0: proveedores a crédito (R.M. Lucas, 60 días). Lo llena sync_importaciones.py.
-- Estado nuevo 'consolidador' (texto libre, sin check): recibida por el consolidador en Miami.
alter table importaciones add column if not exists credito_dias int;
notify pgrst, 'reload schema';
