// `pnpm contrato:foto:probar`: carga `contratos/web-base.sql` en una base temporal del mismo contenedor (`foto_prueba`), con lo que trae una
// pila de Supabase recién levantada y los privilegios por defecto más abiertos que da, y comprueba que:
//   1. entra entera, con el rol postgres y sin un error;
//   2. volver a sacarle la foto da el mismo texto: nada se perdió ni se abrió al cargarla;
//   3. `public` y `web` tienen los mismos objetos y permisos que en la base del carril, leídos del catálogo (`foto-inventario.ts`);
//   4. `anon` no lee ni escribe ninguna tabla, vista o columna de `public`;
//   5. cumple las versiones del contrato que el CRM provee.
// La base temporal se borra siempre, también si algo falla.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { repoDeEsteWorktree } from '../proyecto/manifiesto.mjs'
import { contenedorDeLaPila } from './base-local'
import {
  ARCHIVO_DE_LA_FOTO,
  baseDelCarril,
  baseDelContenedor,
  correrComando,
  fotoDe,
  type Base,
} from './foto-base'
import {
  FotoInvalida,
  bloquesDelVolcado,
  primerasDiferencias,
} from './foto-texto'
import { INVENTARIO, compararInventarios } from './foto-inventario'
import { contratosQueProvee } from './manifiesto'
import { cargarVersion, probarVersion, versionesAProbar } from './probar'

const BASE_DE_PRUEBA = 'foto_prueba'
const DUENO = 'supabase_admin'
const ROLES = 'postgres, anon, authenticated, service_role'

const BORRAR = `drop database if exists ${BASE_DE_PRUEBA} with (force);`

// Lo que hay en una pila nueva antes de la primera migración. `public` con todo abierto para los objetos nuevos: es lo que la foto tiene
// que saber cerrar, lo traiga o no la imagen de hoy.
const PILA_NUEVA = `
create schema extensions authorization postgres;
grant usage on schema extensions to anon, authenticated, service_role;
create extension pgcrypto with schema extensions;
create extension "uuid-ossp" with schema extensions;
grant usage on schema public to ${ROLES};
${['postgres', DUENO]
  .flatMap((rol) =>
    ['tables', 'sequences', 'functions'].map(
      (que) =>
        `alter default privileges for role ${rol} in schema public grant all on ${que} to ${ROLES};`,
    ),
  )
  .join('\n')}
`

// `auth` y `storage` sin lo que les agregó el CRM (triggers y políticas que llaman a `public`): como los dejan sus servicios.
function esquemasDeLosServicios(carril: Base): string {
  const volcado = carril.pgDump(
    ['--schema-only', '-n', 'auth', '-n', 'storage'],
    DUENO,
  )
  const bloques = bloquesDelVolcado(volcado).filter(
    (b) =>
      b.tipo !== 'POLICY' && !/^CREATE TRIGGER .* public\./m.test(b.cuerpo),
  )
  return [
    "set search_path = '';",
    'set check_function_bodies = false;',
    ...bloques.map((b) => b.cuerpo),
  ].join('\n\n')
}

const PERMISOS_DE_ANON = `
select c.relname || ': ' || string_agg(p.permiso, ', ' order by p.permiso)
from pg_class c
cross join (values ('SELECT'), ('INSERT'), ('UPDATE')) as p(permiso)
where c.relnamespace = 'public'::regnamespace
  and c.relkind in ('r', 'p', 'v', 'm', 'f')
  and has_any_column_privilege('anon', c.oid, p.permiso)
group by c.relname
union all
select c.relname || ': DELETE'
from pg_class c
where c.relnamespace = 'public'::regnamespace
  and c.relkind in ('r', 'p', 'v', 'm', 'f')
  and has_table_privilege('anon', c.oid, 'DELETE')
order by 1;
`

async function problemasDelContrato(
  raiz: string,
  base: Base,
): Promise<string[]> {
  const propio = repoDeEsteWorktree(raiz)
  if (!propio) {
    return []
  }
  const { contratos, problemas } = contratosQueProvee(
    propio.manifiesto,
    propio.repo,
  )
  const caidas = [...problemas]
  for (const c of contratos) {
    for (const version of versionesAProbar(c)) {
      const ruta = join(raiz, `contratos/${c.id}@${String(version)}.json`)
      const v = cargarVersion(
        c,
        version,
        existsSync(ruta) ? readFileSync(ruta, 'utf8') : null,
      )
      caidas.push(
        ...(v.ok ? await probarVersion(v.valor, base.consultar) : v.problemas),
      )
    }
  }
  return caidas
}

// Como la va a cargar la web: con el rol postgres. El error de psql trae la línea de la foto.
function cargar(base: Base, foto: string): void {
  try {
    base.psql(foto)
  } catch (e) {
    const error =
      /^psql:<stdin>:(\d+): ((?:ERROR|FATAL): .*(?:\n(?!psql:).*){0,4})/m.exec(
        (e as { stderr?: string }).stderr ?? '',
      )
    if (!error) {
      throw e
    }
    throw new FotoInvalida(
      `${ARCHIVO_DE_LA_FOTO} no carga en una base limpia (línea ${error[1] ?? '?'}): ${(error[2] ?? '').trim()}`,
    )
  }
}

async function probarFoto(raiz: string): Promise<string> {
  const ruta = join(raiz, ARCHIVO_DE_LA_FOTO)
  if (!existsSync(ruta)) {
    throw new FotoInvalida(
      `No existe ${ARCHIVO_DE_LA_FOTO}: corre \`pnpm contrato:foto\`.`,
    )
  }
  const foto = readFileSync(ruta, 'utf8')
  const carril = baseDelCarril(raiz)
  const prueba = baseDelContenedor(contenedorDeLaPila(raiz), BASE_DE_PRUEBA)
  carril.psql(BORRAR, DUENO)
  try {
    carril.psql(`create database ${BASE_DE_PRUEBA} owner postgres;`, DUENO)
    prueba.psql(PILA_NUEVA, DUENO)
    prueba.psql(esquemasDeLosServicios(carril), DUENO)
    cargar(prueba, foto)

    const abierto = prueba.psql(PERMISOS_DE_ANON, DUENO).trim()
    if (abierto) {
      throw new FotoInvalida(
        `Con ${ARCHIVO_DE_LA_FOTO} cargada, anon puede leer o escribir en public:\n${abierto}`,
      )
    }
    const diferencias = primerasDiferencias(foto, fotoDe(prueba))
    if (diferencias.length) {
      throw new FotoInvalida(
        [
          `${ARCHIVO_DE_LA_FOTO} cargada en una base limpia no da la misma foto (− el archivo, + lo que quedó en la base):`,
          ...diferencias,
        ].join('\n'),
      )
    }
    const { falta, sobra } = compararInventarios(
      carril.psql(INVENTARIO, DUENO),
      prueba.psql(INVENTARIO, DUENO),
    )
    if (falta.length || sobra.length) {
      throw new FotoInvalida(
        [
          `La base que deja ${ARCHIVO_DE_LA_FOTO} no es la del carril (− falta ${String(falta.length)}, + sobra ${String(sobra.length)}):`,
          ...falta.slice(0, 20).map((l) => `− ${l}`),
          ...sobra.slice(0, 20).map((l) => `+ ${l}`),
        ].join('\n'),
      )
    }
    const caidas = await problemasDelContrato(raiz, prueba)
    if (caidas.length) {
      throw new FotoInvalida(
        [
          `La base que deja ${ARCHIVO_DE_LA_FOTO} no cumple el contrato:`,
          ...caidas,
        ].join('\n'),
      )
    }
  } finally {
    carril.psql(BORRAR, DUENO)
  }
  return `✓ ${ARCHIVO_DE_LA_FOTO} carga en una base limpia, da la misma foto y los mismos objetos y permisos que el carril, deja a anon sin leer ni escribir en public y cumple el contrato`
}

void correrComando('foto:probar', probarFoto).then((codigo) => {
  process.exitCode = codigo
})
