insert into public.games (id, title, short, long, cat, cover, color, sort_order)
values (
  'cruce-temerario',
  'CRUCE TEMERARIO',
  'Cruza vía, carretera y río sin acabar hecho papilla.',
  'Guía a un erizo noctámbulo desde la acera hasta las cuatro madrigueras del seto. Esquiva el tren, los tractores y las motos, y salta de tronco en tronco sin caer al agua ni quedarte en unos barriles que se hunden. Cada seto completo acelera la noche.',
  'ARCADE',
  'cover-cruce-temerario',
  'yellow',
  (select coalesce(max(sort_order), -1) + 1 from public.games)
);
