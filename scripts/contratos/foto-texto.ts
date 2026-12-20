// El texto de la foto del esquema (`contratos/web-base.sql`), armado sin I/O: recibe el volcado de `pg_dump`, los buckets con sus
// políticas y el texto de la migración de datos de referencia, y devuelve el archivo. La misma entrada da siempre el mismo texto.
// Lo que toca la base está en `foto-base.ts`; la regla, en `.claude/rules/contratos.md` › «La foto del esquema».

/** Los buckets que llegan al sitio: cuatro públicos (por la URL que sale en una vista) y el de los documentos del portal. */
export const CUBOS_DE_LA_WEB = [
  'avatars',
  'catalog',
  'office',
  'vehicle-files',
  'web-articles',
]

/** Las tablas que llena `20261007120001_datos_de_referencia.sql`: las únicas de `public` con filas en la foto. */
export const TABLAS_DE_REFERENCIA = [
  'permissions',
  'roles',
  'role_permissions',
  'document_types',
  'quote_depreciation_factors',
  'lead_origins',
  'china_commission_rates',
  'quote_card_template_versions',
  'web_article_categories',
  'web_faqs',
]

export type Cubo = {
  id: string
  name: string
  public: boolean
  file_size_limit: number | null
  allowed_mime_types: string[] | null
}

/** Una política de `storage.objects` como la da `LEER_STORAGE`: el nombre ya va entre comillas si las necesita. */
export type Politica = {
  nombre: string
  restrictiva: boolean
  comando: 'ALL' | 'SELECT' | 'INSERT' | 'UPDATE' | 'DELETE'
  roles: string[]
  using: string | null
  check: string | null
}

export type Storage = { cubos: Cubo[]; politicas: Politica[] }

export type EntradaDeLaFoto = {
  volcado: string
  storage: Storage
  referencia: string
  digest: string
}

/** Un objeto del volcado: lo que `pg_dump` anota en su comentario `-- Name: …; Type: …; Schema: …; Owner: …` y sus sentencias. */
export type Bloque = {
  nombre: string
  tipo: string
  esquema: string
  dueno: string
  cabecera: string
  cuerpo: string
}

export class FotoInvalida extends Error {}

const CABECERA_DE_BLOQUE =
  /^--\n-- Name: (.+); Type: ([A-Z ]+); Schema: ([^;\n]+); Owner: ([^;\n]*)\n--\n/gm

/** Parte el volcado en sus bloques. Lo que va antes del primero (los `SET` de la sesión) se descarta: la foto lleva los suyos. */
export function bloquesDelVolcado(volcado: string): Bloque[] {
  const texto = volcado
    .replace(/^\\(?:un)?restrict .*\n/gm, '')
    .replace(/^--\n-- PostgreSQL database dump complete\n--\n/gm, '')
  const cabeceras = [...texto.matchAll(CABECERA_DE_BLOQUE)]
  if (!cabeceras.length) {
    throw new FotoInvalida(
      'El volcado de pg_dump no trae ningún objeto: no es un volcado de esquema o cambió su formato.',
    )
  }
  return cabeceras.map((c, i) => ({
    nombre: c[1] ?? '',
    tipo: c[2] ?? '',
    esquema: c[3] ?? '',
    dueno: c[4] ?? '',
    cabecera: c[0],
    cuerpo: texto
      .slice(c.index + c[0].length, cabeceras[i + 1]?.index ?? texto.length)
      .trim(),
  }))
}

// Lo que ya trae la pila de Supabase y `postgres` no puede repetir: el schema `public` con sus permisos, y lo de `supabase_admin`.
const loTraeLaPila = (b: Bloque): boolean =>
  b.dueno === 'supabase_admin' ||
  (b.esquema === '-' && /^(?:SCHEMA )?public$/.test(b.nombre))

const POLITICA =
  /^(CREATE POLICY (?:"(?:[^"]|"")+"|\w+) ON \S+(?: AS RESTRICTIVE)?(?: FOR (?:SELECT|INSERT|UPDATE|DELETE))?)( TO | USING | WITH CHECK )/

// `pg_dump` calla el `TO public` de una política para todos: se escribe, como en toda migración del repo.
function conRolExplicito(b: Bloque): string {
  const partes = POLITICA.exec(b.cuerpo)
  if (!partes) {
    throw new FotoInvalida(
      `No entiendo la política «${b.nombre}» del volcado: no puedo saber a qué rol se aplica.`,
    )
  }
  const [, inicio = '', sigue = ''] = partes
  return sigue === ' TO '
    ? b.cuerpo
    : `${inicio} TO public${b.cuerpo.slice(inicio.length)}`
}

/** Las funciones que hacen un pedido HTTP a una dirección escrita en su cuerpo (no leída del vault). */
export function funcionesConUrlFija(bloques: Bloque[]): string[] {
  return bloques
    .filter(
      (b) =>
        b.tipo === 'FUNCTION' &&
        /\bhttp_(?:post|get|delete|request)\b/.test(b.cuerpo) &&
        /'https?:\/\//.test(b.cuerpo),
    )
    .map((b) => b.nombre.replace(/\(.*$/, ''))
}

// Un trigger que llama a una de esas funciones saldría a producción desde la base de un carril de la web: queda apagado, con la
// misma sentencia y en el mismo lugar en que `pg_dump` la escribe (así volcar la foto ya cargada da la misma foto).
function conTriggerApagado(b: Bloque, funciones: string[]): string {
  const llamada =
    /^CREATE (?:CONSTRAINT )?TRIGGER (\S+) [\s\S]* ON (\S+) [\s\S]*EXECUTE FUNCTION (\S+?)\(/.exec(
      b.cuerpo,
    )
  if (!llamada) {
    throw new FotoInvalida(
      `No entiendo el trigger «${b.nombre}» del volcado: no puedo saber a qué función llama.`,
    )
  }
  const [, trigger = '', tabla = '', funcion = ''] = llamada
  if (
    !funciones.includes(funcion.replace(/^public\./, '')) ||
    b.cuerpo.includes(' DISABLE TRIGGER ')
  ) {
    return b.cuerpo
  }
  return `${b.cuerpo}\n\nALTER TABLE ${tabla} DISABLE TRIGGER ${trigger};`
}

// Los `SET default_…` que `pg_dump` intercala entre objetos valen para la sesión: aquí, sólo para la transacción.
const conSetLocal = (cuerpo: string): string =>
  cuerpo.replace(
    /^SET (default_tablespace|default_table_access_method) = /gm,
    'SET LOCAL $1 = ',
  )

/** El esquema de `public` y `web`, listo para una base recién levantada. */
export function esquemaDeLaFoto(volcado: string): string {
  const bloques = bloquesDelVolcado(volcado).filter((b) => !loTraeLaPila(b))
  const funciones = funcionesConUrlFija(bloques)
  return bloques
    .map((b) => {
      if (b.tipo === 'POLICY') {
        return { ...b, cuerpo: conRolExplicito(b) }
      }
      return b.tipo === 'TRIGGER'
        ? { ...b, cuerpo: conTriggerApagado(b, funciones) }
        : b
    })
    .map((b) => `${b.cabecera}\n${conSetLocal(b.cuerpo)}\n`)
    .join('\n')
}

const literal = (texto: string): string => `'${texto.replaceAll("'", "''")}'`

function insertDeCubos(cubos: Cubo[]): string {
  const faltan = CUBOS_DE_LA_WEB.filter((id) => !cubos.some((c) => c.id === id))
  if (faltan.length) {
    throw new FotoInvalida(
      `La base no tiene los buckets que usa el sitio: ${faltan.join(', ')}. Corre \`pnpm db:reset\`.`,
    )
  }
  const filas = cubos
    .filter((c) => CUBOS_DE_LA_WEB.includes(c.id))
    .map((c) =>
      [
        literal(c.id),
        literal(c.name),
        String(c.public),
        c.file_size_limit === null ? 'NULL' : String(c.file_size_limit),
        c.allowed_mime_types === null
          ? 'NULL'
          : literal(`{${c.allowed_mime_types.join(',')}}`),
      ].join(', '),
    )
  return `INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) VALUES\n${filas.map((f) => `  (${f})`).join(',\n')};`
}

/**
 * Si una política de `storage.objects` va en la foto: la que nombra un bucket del sitio o no nombra ninguno (vale para todos). Se busca
 * el literal completo, `'catalog'::text`: `catalog` no es `catalog-files`.
 */
export function politicaDeLaWeb(p: Politica, cubos: Cubo[]): boolean {
  const expresion = `${p.using ?? ''} ${p.check ?? ''}`
  const nombrados = cubos
    .map((c) => c.id)
    .filter((id) => expresion.includes(`${literal(id)}::text`))
  return (
    !nombrados.length || nombrados.some((id) => CUBOS_DE_LA_WEB.includes(id))
  )
}

const textoDePolitica = (p: Politica): string =>
  `${[
    `CREATE POLICY ${p.nombre} ON storage.objects`,
    ...(p.restrictiva ? ['AS RESTRICTIVE'] : []),
    ...(p.comando === 'ALL' ? [] : [`FOR ${p.comando}`]),
    `TO ${p.roles.join(', ')}`,
    ...(p.using === null ? [] : [`USING (${p.using})`]),
    ...(p.check === null ? [] : [`WITH CHECK (${p.check})`]),
  ].join(' ')};`

/** Los buckets del sitio y las políticas que les tocan. */
export function storageDeLaFoto({ cubos, politicas }: Storage): string {
  return [
    insertDeCubos(cubos),
    ...politicas
      .filter((p) => politicaDeLaWeb(p, cubos))
      .map((p) => textoDePolitica(p)),
  ].join('\n\n')
}

/**
 * Los `INSERT` de `20261007120001_datos_de_referencia.sql`, tal cual. Salen del texto y no de la base: allí los `id` y las fechas cambian
 * en cada reset y el seed (la configuración de producción) pisa varias de esas tablas.
 */
export function datosDeReferencia(migracion: string): string {
  const abre = 'SET LOCAL session_replication_role = replica;\n'
  const desde = migracion.indexOf(abre)
  const hasta = migracion.lastIndexOf('\nCOMMIT;')
  if (desde === -1 || hasta < desde) {
    throw new FotoInvalida(
      'No encuentro los INSERT de 20261007120001_datos_de_referencia.sql (van entre el `SET LOCAL session_replication_role` y el COMMIT).',
    )
  }
  const filas = migracion.slice(desde + abre.length, hasta).trim()
  const tablas = [...filas.matchAll(/^INSERT INTO (\S+) /gm)].map((m) => m[1])
  const esperadas = TABLAS_DE_REFERENCIA.map((t) => `public.${t}`)
  if (tablas.join() !== esperadas.join()) {
    throw new FotoInvalida(
      `Los datos de referencia son de otras tablas (${tablas.join(', ')}): revisa que no sean datos de personas y actualiza TABLAS_DE_REFERENCIA.`,
    )
  }
  return filas
}

const DIGEST = /^-- Migraciones: (sha256:[0-9a-f]{64})$/m

/** El digest de las migraciones con que se generó una foto, o `null` si no lo lleva. */
export const digestDeLaFoto = (foto: string): string | null =>
  DIGEST.exec(foto)?.[1] ?? null

const titulo = (texto: string): string => `--\n-- ${texto}\n--\n`

/** La foto entera. */
export function armarFoto(e: EntradaDeLaFoto): string {
  return `-- =============================================================================
-- web-base.sql: la base del CRM para los carriles y el CI de cli-ip-web
-- -----------------------------------------------------------------------------
-- GENERADO por \`pnpm contrato:foto\` (cli-ip-crm) desde una base local recién
-- reseteada. No se edita: si falta algo, se cambia en el CRM y se regenera.
--
-- Migraciones: ${e.digest}
--
-- QUÉ LLEVA. El esquema de \`public\` y \`web\` (RLS, políticas, permisos), los
-- buckets que usa el sitio con sus políticas, y los datos de referencia de
-- 20261007120001. Ninguna fila de personas, usuarios ni secretos.
--
-- QUÉ NO LLEVA. Los triggers sobre auth.users: quien siembra un usuario siembra
-- también su fila de public.profiles. Tampoco cron, vault ni realtime.
--
-- QUÉ TIENE QUE SEMBRAR LA WEB. La fila 1 de public.app_settings y la de
-- public.web_settings (bastan sus valores por defecto): sin una de las dos,
-- web.vehiculos sale vacía y sin error.
--
-- CÓMO SE CARGA. Con el rol postgres, en una base local de Supabase sin nada en
-- \`public\` ni en \`web\`. Es una sola transacción: entra entera o no entra.
-- =============================================================================

BEGIN;

SET LOCAL statement_timeout = 0;
SET LOCAL lock_timeout = 0;
SET LOCAL idle_in_transaction_session_timeout = 0;
SET LOCAL transaction_timeout = 0;
SET LOCAL client_encoding = 'UTF8';
SET LOCAL standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', true);
SET LOCAL check_function_bodies = false;
SET LOCAL xmloption = content;
SET LOCAL client_min_messages = warning;
SET LOCAL row_security = off;

${titulo('Extensiones que no trae la pila')}
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS unaccent WITH SCHEMA public;

${titulo(
  `Privilegios por defecto: Supabase le da todo a estos roles en cada objeto nuevo de
-- public, y un volcado sólo escribe los GRANT, no los REVOKE que lo corrigen. Se
-- quitan antes de crear nada; los del CRM vuelven al final del esquema.`,
)}
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM anon, authenticated, service_role;

${esquemaDeLaFoto(e.volcado)}
${titulo('Storage: los buckets que usa el sitio y sus políticas')}
${storageDeLaFoto(e.storage)}

${titulo('Datos de referencia (20261007120001_datos_de_referencia.sql), sin disparar triggers')}
SET LOCAL session_replication_role = replica;

${datosDeReferencia(e.referencia)}

COMMIT;
`
}

/** Las primeras líneas que cambian entre dos textos, con su número (`−` la esperada, `+` la que salió). Vacío si son iguales. */
export function primerasDiferencias(
  esperado: string,
  real: string,
  maximo = 10,
): string[] {
  if (esperado === real) {
    return []
  }
  const a = esperado.split('\n')
  const b = real.split('\n')
  let i = 0
  while (i < a.length && a[i] === b[i]) {
    i += 1
  }
  const recortar = (linea: string) =>
    linea.length > 200 ? `${linea.slice(0, 200)}…` : linea
  const tramo = (lineas: string[], signo: string) =>
    lineas
      .slice(i, i + maximo)
      .map((l, n) => `${signo} ${String(i + n + 1)}: ${recortar(l)}`)
  return [...tramo(a, '−'), ...tramo(b, '+')]
}
