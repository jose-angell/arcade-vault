insert into public.games (id, title, short, long, cat, cover, color, sort_order)
values (
  'racimo-neon',
  'RACIMO NEÓN',
  'Junta tres esferas del mismo color antes de que baje el techo.',
  'Apunta el cañón, rebota en las paredes y engancha esferas de neón al racimo que cuelga del techo. Junta tres o más del mismo color para hacerlas estallar y deja caer todo lo que se quede sin apoyo. Cada pocos disparos el techo baja una fila: si una esfera cruza la línea roja, se acabó.',
  'PUZZLE',
  'cover-racimo-neon',
  'cyan',
  (select coalesce(max(sort_order), -1) + 1 from public.games)
);
