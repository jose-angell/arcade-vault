delete from public.games where id = 'bloque-buster';

insert into public.games (id, title, short, long, cat, cover, color, sort_order)
values (
  'rompemuros',
  'ROMPEMUROS',
  'Rebota la pelota y pulveriza cinco muros de neón.',
  'Desliza la paleta y devuelve la pelota contra muros de bloques de colores. Cada uno de los cinco niveles dibuja un patrón distinto y acelera la pelota un 10 %. Tienes tres vidas para derribarlos todos.',
  'ARCADE',
  'cover-rompemuros',
  'cyan',
  1
);
