delete from public.games where id = 'serpentina';

insert into public.games (id, title, short, long, cat, cover, color, sort_order)
values (
  'culebra',
  'CULEBRA',
  'Come fruta, crece y no te muerdas la cola.',
  'Guía a la culebra por la rejilla y devora la fruta que aparece. Cada bocado la alarga una celda, y cada cinco frutas sube el nivel y acelera el paso. Un choque contra la pared o contra tu cuerpo y se acabó.',
  'ARCADE',
  'cover-culebra',
  'green',
  3
);
