---
paths:
  - 'contratos/**'
  - '.proyecto/contratos/**'
  - '.proyecto/proyecto.yaml'
  - 'scripts/contratos/**'
---

# Contratos entre repos

ip es el **proveedor** del contrato `web`: su consumidor es `cli-ip-web`, el sitio público. ip no consume ninguno. La regla viene del
kit; lo propio de ip es [la foto del esquema](#la-foto-del-esquema) y cómo corren los guiones ([Comandos y CI](#comandos-y-ci)).

Un contrato de base es lo que un repo (el proveedor) promete a otros (los consumidores) sobre un esquema de su base: las vistas con
sus columnas y tipos, las RPC con los nombres, tipos y defaults de sus parámetros y su retorno, los tipos propios que usan (enum,
compuesto, dominio) y los permisos efectivos de `anon`, `authenticated` y `service_role`. Ninguna CI mira la base de otro repo ni una
en la nube: el proveedor prueba su base local contra sus versiones; el consumidor, su código contra su copia fijada. Hoy sólo
`tipo: base`; `http` y `archivo` dan «todavía no soportado».

## Quién escribe cada archivo

| Archivo                                                         | Repo       | Quién                                              |
| --------------------------------------------------------------- | ---------- | -------------------------------------------------- |
| `.proyecto/proyecto.yaml` › `contratos[]` (`vigentes` incluido) | los dos    | el proyecto: una tarea «sincronizar manifiesto»    |
| `provee: [<id>@<n>]` y `consume: [<id>@<n>]` de su repo         | cada uno   | quien cambia el contrato; una versión por contrato |
| `contratos/<id>.config.json` (`{ "esquema", "objetos" }`)       | proveedor  | a mano: las vistas y funciones que expone          |
| `contratos/<id>@<n>.json`                                       | proveedor  | `pnpm contrato:generar` (la versión de `provee`)   |
| `contratos/web-base.sql`                                        | proveedor  | `pnpm contrato:foto`                               |
| `.proyecto/contratos/<id>@<n>.json`                             | consumidor | la copia, tal cual sale de main del proveedor      |
| `src/shared/types/contratos/<id>.ts`                            | consumidor | `pnpm contrato:tipos`                              |

## Reglas

- **Una versión publicada no cambia nunca**: lo nuevo es `<id>@<n+1>`. La guarda `scripts/guardas/contratos-publicados.test.ts`
  compara contra main (también las copias fijadas) y `contrato:generar` se niega a reescribir una versión publicada.
- **Nunca dos repos en una sesión.** Un cambio de contrato son dos o tres tareas, una por repo, en el orden de abajo.
- El esquema es propio del contrato, nunca `public` (el consumidor no distinguiría sus RPC de las del proveedor), y va en
  `[api] schemas` de `supabase/config.toml` (y en la nube) para que PostgREST lo exponga: `generar` y `probar` lo exigen.
- `objetos` lista lo que el sitio usa y nada más (sale de buscar `.from(` y `.rpc(` en su `src/`): vistas y funciones, no tablas.
- Una función tiene una sola firma (un `create or replace` con otros argumentos deja dos: `drop function` primero) y todos sus
  parámetros con nombre (PostgREST llama por nombre).
- Los tipos que usan los objetos son del mismo esquema y entran solos; uno de otro esquema (`public.x`, `extensions.citext`) se
  castea o se mueve al esquema.
- Los permisos son los efectivos (incluyen PUBLIC): una función sin `revoke execute … from public` sale con `execute` para `anon`.
  La migración del proveedor escribe sus `revoke` y `grant` explícitos.

## El orden de un cambio

1. **Agregar en el proveedor:** la migración (lo nuevo junto a lo viejo), la configuración si suma objetos, `provee: <id>@<n+1>` y
   `vigentes` con las dos, `pnpm db:reset`, `pnpm contrato:generar` y `pnpm contrato:probar`.
2. **Adoptar en el consumidor:** copiar `<id>@<n+1>` de main del proveedor, cambiar `consume`, borrar la copia `<n>`,
   `pnpm contrato:tipos`, adaptar `infra/` y `pnpm contrato:usar`.
3. **Quitar lo viejo cuando nadie usa `<n>`:** sacarla de `vigentes` (tarea «sincronizar manifiesto») y borrar en el proveedor el
   objeto viejo (otra migración) y `contratos/<id>@<n>.json`.

Traer la copia (sin comando propio):

```bash
GH_TOKEN=$(gh auth token --user <dueña>) gh api repos/<github>/contents/contratos/<id>@<n>.json --jq .content \
  | base64 -d > .proyecto/contratos/<id>@<n>.json
```

## Qué rompe una versión (`contrato:probar`)

Tener más está bien en objetos, columnas y campos; no en permisos ni en valores de enum (un valor nuevo rompe al que lee).

| Cambio en la base frente a la versión                                           | Resultado |
| ------------------------------------------------------------------------------- | --------- |
| Columna o campo de más; vista o RPC nueva                                       | Pasa      |
| Columna o campo que falta o cambió de tipo; vista, RPC o tipo que falta         | Cae       |
| Parámetro renombrado, que cambió de tipo o perdió su default; nuevo sin default | Cae       |
| Parámetro que ganó default, o nuevo con default (el orden no importa)           | Pasa      |
| Retorno: `conjunto` o tipo distinto, o una columna que falta                    | Cae       |
| Permisos por rol distintos (de más o de menos), incluido el uso del esquema     | Cae       |
| Valores de un enum distintos                                                    | Cae       |

## La foto del esquema

`contratos/web-base.sql` es la base con la que `cli-ip-web` levanta sus carriles y su CI, sin tocar la de la persona ni producción. El
repo es público y la foto también. Su cabecera dice qué lleva, qué no, cómo se carga y qué tiene que sembrar la web.

- **Lleva** el esquema de `public` y `web` (RLS, políticas, permisos), los buckets del sitio con sus políticas (`CUBOS_DE_LA_WEB`) y los
  datos de referencia de `20261007120001` (`TABLAS_DE_REFERENCIA`); las dos listas, en `scripts/contratos/foto-texto.ts`. **Nunca** filas
  de personas, usuarios ni secretos; tampoco cron, vault, realtime ni los triggers de `auth.users`.
- **No se edita ni se mezcla a mano.** Toda migración la deja vieja (lleva el digest de `supabase/migrations/`, que compara
  `foto-texto.test.ts`): `pnpm db:reset` y `pnpm contrato:foto`. Ante un conflicto al traer `main`, se regenera.
- **Los privilegios por defecto se quitan antes de crear nada**: Supabase da todo a `anon` en cada objeto nuevo de `public` y un volcado
  no escribe los `REVOKE`.
- **Un trigger cuya función llama a una dirección fija queda apagado** (hoy `my_notifications`, el push de producción): en un carril de
  la web haría un POST real. Una función nueva con una dirección escrita lo hereda sola; las que la leen del vault quedan igual.
- `pnpm contrato:foto:probar` la carga en una base temporal (`foto_prueba`) con los privilegios abiertos de fábrica, y exige la misma
  foto, los mismos objetos y permisos que la base del carril (leídos del catálogo, `foto-inventario.ts`: así se ve lo que un filtro del
  generador se comiera), a `anon` sin leer ni escribir en `public`, y el contrato cumplido.

## El consumidor

Lo que sigue corre en `cli-ip-web`. `pnpm contrato:usar` revisa que `src/**/infra/**` sólo llame lo que está en su copia fijada, y
`pnpm contrato:tipos` escribe los tipos de esa copia.

- Límites: `contrato:usar` no revisa las columnas de un `.select('…')` ni reconoce un cliente creado con `db: { schema: 'web' }`: pide
  `supabase.schema('web')` encadenado y con literales.
- `contrato:probar` no compara el typmod (`numeric(10,2)` es `numeric`), la nulabilidad, los `check` de un dominio, `security definer`
  o `security_invoker`, ni los permisos por columna.

## Comandos y CI

`pnpm contrato:generar [<id>]`, `pnpm contrato:probar`, `pnpm contrato:foto` y `pnpm contrato:foto:probar` leen la base local (después
de `pnpm db:reset`) con candado; si la pila está apagada dicen cómo levantarla. Los dos de la foto corren sólo en un carril o en el CI.
Corren con `node_modules/.bin/jiti` (ip no tiene `tsx`) y validan con `scripts/contratos/forma.ts` (ni `zod`). Las pruebas leen
respuestas grabadas de la base (`scripts/contratos/fixtures/*.grabado.json`), no una base en memoria.

En el CI, el job `contrato` corre si cambia `supabase/`, `contratos/`, el manifiesto o sus guiones: levanta la pila (sin `db:reset`: la
pila nueva ya trae las migraciones), prueba las versiones, exige la foto sin diff y la carga en limpio. El Nivel 1 compara las versiones
publicadas contra `main`. Lo vigila `scripts/guardas/workflows-contratos.test.ts`.
