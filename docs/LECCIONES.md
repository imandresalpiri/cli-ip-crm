# Lecciones

Una trampa por línea: la regla que la evita, sin la historia. Si es un defecto del flujo o del kit, termina en `(kit)`.

- `gh pr edit` falla en este repo: el cuerpo de un PR se edita con `gh api -X PATCH repos/imandresalpiri/cli-ip-crm/pulls/<n>`.
- El runner del CI no trae la locale `es_ES.UTF-8` que pide `ci.yml`: la genera `.github/acciones/preparar`; no quitar ese paso.
- `pnpm verify:leaks` necesita el seed demo: sobre el seed normal falla por falta de filas, no por una regresión.
- El orquestador corre desde la carpeta principal y necesita su `node_modules` (`scripts/proyecto/manifiesto.mjs` lee `yaml`): sin
  él, `PROYECTO` queda vacío y no arranca.
- Una sesión no aplica migraciones ni lee producción: una migración la pide la spec y el PR lleva el SQL, la consulta de comprobación
  y la vuelta atrás para la persona.
- Las capturas de un PR van en la rama `capturas/<ID>` con datos sembrados por los e2e: el repo es público.
- El hook de comandos peligrosos lee el cuerpo de un heredoc como comandos: un texto que nombre la CLI de Supabase se escribe con
  Write o Edit (kit)
- Una comprobación hecha a ojo sobre miles de comentarios no sirve: que sólo cambiaron comentarios se demuestra comparando los
  tokens del árbol sintáctico contra la base.
- PhotoSwipe ignora Escape mientras abre: un e2e espera `.pswp` con `opacity: 1` antes de pulsarlo.
- En Chromium headless `Input.synthesizeScrollGesture` no mueve un scroll horizontal: deslizar con `Input.dispatchTouchEvent`.
- Un volcado (`pg_dump`) escribe los `GRANT`, no los `REVOKE` de lo que dan los privilegios por defecto: cargado en un proyecto de
  Supabase deja a `anon` con todo en `public`. Se quitan los privilegios por defecto antes de crear nada.
- Filas creadas en un mismo `INSERT` comparten `created_at`: todo orden paginado desempata por `id`, o repite y salta filas.
- El cuerpo de un PR no pasa de 65.536 caracteres en GitHub: el SQL largo de una migración (la vuelta atrás) va en el primer
  comentario del PR y el cuerpo lo dice (kit)
- `e2e-dirigidos.mjs --rango` sólo mira lo commiteado: con el árbol sucio dice «ninguno»; commitear antes de preguntarle (kit)
- Con «completo», correr también los specs que nombran la ruta tocada (`grep -l '/vehiculos/' e2e/*.spec.ts`), no sólo los de la
  feature: otras features pasan por esa página (kit)
