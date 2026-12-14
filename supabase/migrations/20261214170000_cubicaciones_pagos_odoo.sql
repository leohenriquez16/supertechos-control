-- v8.115.0: pagos de Odoo amarrados a cada cubicación (aplicada en prod 14-dic-2026 vía execute_sql)
alter table cubicaciones add column if not exists pagos_odoo jsonb not null default '[]'::jsonb;
notify pgrst, 'reload schema';
