-- v8.113.0: órdenes de cambio — notas y archivos adjuntos (aplicada en prod 14-dic-2026 vía execute_sql)
alter table ordenes_cambio add column if not exists notas text,
  add column if not exists adjuntos jsonb not null default '[]'::jsonb;
notify pgrst, 'reload schema';
