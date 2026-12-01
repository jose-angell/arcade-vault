-- SPEC 07: CAÍDA LIBRE sustituye al mock `caida` (0 puntuaciones) y hereda su sort_order.
-- El delete va antes del insert por el unique de sort_order.
delete from public.games where id = 'caida';

insert into public.games (id, title, short, long, cat, cover, color, sort_order)
values (
  'caida-libre',
  'CAÍDA LIBRE',
  'Encaja las piezas antes de que el techo te aplaste.',
  'Piezas geométricas descienden desde la oscuridad, y entre ellas una tuerca hueca. Rótalas, encástralas y limpia líneas para sobrevivir. La velocidad aumenta sin piedad cada 10 líneas.',
  'PUZZLE',
  'cover-caida-libre',
  'magenta',
  2
);
