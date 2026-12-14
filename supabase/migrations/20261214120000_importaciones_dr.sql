-- v8.112.0: dock receipt del consolidador (Antillean Miami) para cargas de R.M. Lucas.
-- Lucas no se recibe en Odoo en el almacén de Miami: la señal de «llegó al consolidador» es el DR que Antillean manda por correo.
alter table importaciones add column if not exists dr_consolidador text;
alter table importaciones add column if not exists fecha_consolidador date;
notify pgrst, 'reload schema';
