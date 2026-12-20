// Lo que la foto del esquema lee de la base de ESTE carril (o de la pila del CI), por el `psql` y el `pg_dump` de su contenedor. Nunca la
// base de la persona (la principal): `exigirCarril` sale antes de tocar Docker. El texto se arma en `foto-texto.ts`.
import { execFileSync, spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  MIGRATIONS_DIR,
  migrationFiles,
  migrationsDigest,
} from '../../test/sql-parity/catalog'
import { contenedorDeLaPila, explicarFalloDeLaPila } from './base-local'
import { FotoInvalida, armarFoto, type Storage } from './foto-texto'
import type { Consultar } from './introspeccion'

export const ARCHIVO_DE_LA_FOTO = 'contratos/web-base.sql'
const REFERENCIA = '20261007120001_datos_de_referencia.sql'

// El volcado pesa unos 2,5 MB y crece con cada migración.
const MAXIMO = 256 * 1024 * 1024

/** Por qué este árbol no puede correr el comando, o `null` si es un carril o el CI. Las cuatro comprobaciones son de `carril.sh`. */
export function faltaCarril(raiz: string, comando: string): string | null {
  if (process.env.GITHUB_ACTIONS === 'true') {
    return null
  }
  const r = spawnSync(
    'bash',
    ['-c', 'source scripts/lib/carril.sh && exigir_carril "$1"', '_', comando],
    { cwd: raiz, encoding: 'utf8' },
  )
  return r.status === 0
    ? null
    : `${comando} corre sólo en un carril o en el CI.\n${r.stderr}`
}

export type Base = {
  /** Corre SQL con `psql` y devuelve su salida; falla con el primer error. */
  psql: (sql: string, rol?: string) => string
  pgDump: (argumentos: string[], rol?: string) => string
  consultar: Consultar
}

/** Una base del contenedor de la pila: `postgres` es la del carril; `foto_prueba`, la temporal de `contrato:foto:probar`. */
export function baseDelContenedor(contenedor: string, nombre: string): Base {
  const correr = (programa: string[], input = '') =>
    execFileSync('docker', ['exec', '-i', contenedor, ...programa], {
      input,
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
      maxBuffer: MAXIMO,
    })
  // `-f -`: así un error dice la línea del texto que recibió.
  const opciones = ['-q', '-X', '-At', '-v', 'ON_ERROR_STOP=1', '-f', '-']
  const psql = (sql: string, rol = 'postgres') =>
    correr(['psql', '-U', rol, '-d', nombre, ...opciones], sql)
  return {
    psql,
    pgDump: (argumentos, rol = 'postgres') =>
      correr(['pg_dump', '-U', rol, '-d', nombre, ...argumentos]),
    consultar: (sql) =>
      Promise.resolve().then(() => JSON.parse(psql(`${sql};\n`)) as unknown),
  }
}

/** La base del carril, o un error que dice cómo levantarla. */
export function baseDelCarril(raiz: string): Base {
  return baseDelContenedor(contenedorDeLaPila(raiz), 'postgres')
}

// Con el `search_path` vacío, las expresiones salen con el esquema de cada función: la foto se carga así.
const LEER_STORAGE = `
set search_path = '';
select pg_catalog.jsonb_build_object(
  'cubos', (
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'id', b.id, 'name', b.name, 'public', b.public,
      'file_size_limit', b.file_size_limit, 'allowed_mime_types', b.allowed_mime_types
    ) order by b.id collate "C")
    from storage.buckets b
  ),
  'politicas', (
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'nombre', pg_catalog.quote_ident(p.polname),
      'restrictiva', not p.polpermissive,
      'comando', case p.polcmd when 'r' then 'SELECT' when 'a' then 'INSERT' when 'w' then 'UPDATE' when 'd' then 'DELETE' else 'ALL' end,
      'roles', (
        select pg_catalog.jsonb_agg(
          case when r.oid = 0 then 'public' else pg_catalog.pg_get_userbyid(r.oid)::text end
          order by r.orden
        )
        from pg_catalog.unnest(p.polroles) with ordinality r(oid, orden)
      ),
      'using', pg_catalog.pg_get_expr(p.polqual, p.polrelid),
      'check', pg_catalog.pg_get_expr(p.polwithcheck, p.polrelid)
    ) order by p.polname collate "C")
    from pg_catalog.pg_policy p
    where p.polrelid = 'storage.objects'::pg_catalog.regclass
  )
);
`

/** La foto de lo que hay en esta base. `contrato:foto:probar` la usa también sobre la foto ya cargada: tiene que dar lo mismo. */
export function fotoDe(base: Base): string {
  return armarFoto({
    volcado: base.pgDump(['--schema-only', '-n', 'public', '-n', 'web']),
    storage: JSON.parse(base.psql(LEER_STORAGE)) as Storage,
    referencia: readFileSync(join(MIGRATIONS_DIR, REFERENCIA), 'utf8'),
    digest: migrationsDigest(),
  })
}

/**
 * Falla si la base no tiene justo las migraciones del disco: la foto llevaría el digest nuevo con el esquema viejo, y ninguna prueba sin
 * base se daría cuenta.
 */
export function exigirBaseAlDia(base: Base): void {
  const aplicadas = base
    .psql(
      'select version from supabase_migrations.schema_migrations order by version;',
    )
    .split('\n')
    .filter(Boolean)
  const enDisco = migrationFiles().map((f) => f.replace(/_.*$/, ''))
  const distintas = [
    ...enDisco.filter((v) => !aplicadas.includes(v)),
    ...aplicadas.filter((v) => !enDisco.includes(v)),
  ]
  if (distintas.length) {
    throw new FotoInvalida(
      `La base no tiene las mismas migraciones que supabase/migrations (${distintas.join(', ')}): corre \`pnpm db:reset\` y vuelve a generar la foto.`,
    )
  }
}

/** Corre la tarea de un comando y devuelve su código de salida, con el fallo explicado en stderr. */
export async function correrComando(
  comando: 'foto' | 'foto:probar',
  tarea: (raiz: string) => Promise<string>,
): Promise<number> {
  const raiz = process.cwd()
  const falta = faltaCarril(raiz, `contrato:${comando}`)
  if (falta) {
    process.stderr.write(`${falta}\n`)
    return 64
  }
  try {
    process.stdout.write(`${await tarea(raiz)}\n`)
    return 0
  } catch (e) {
    const texto =
      e instanceof FotoInvalida
        ? e.message
        : explicarFalloDeLaPila(e, contenedorDeLaPila(raiz), comando)
    process.stderr.write(`${texto}\n`)
    return 1
  }
}
