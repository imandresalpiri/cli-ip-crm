// El contrato que da la base de ejemplo (`base-de-ejemplo.sql`) con la configuración de abajo, en su orden canónico: lo fijan las
// pruebas del proveedor (byte a byte) y lo usan como copia fijada las del consumidor.
//
// El kit corre la consulta de introspección en PGlite; ip no lo tiene (una dependencia la decide la persona), así que aquí se graba:
// `<prueba>.grabado.json` guarda lo que devolvió un Postgres de verdad (17, el de la pila) para cada cambio que prueba ese archivo. La
// clave es el hash de la base de ejemplo, el cambio y la consulta: si uno cambia, la prueba cae pidiendo grabar de nuevo, nunca pasa
// con una respuesta vieja. Se graba en un carril, en una base temporal de su contenedor:
//
//   CONTRATOS_GRABAR=1 pnpm exec vitest run scripts/contratos
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { contenedorDeLaPila } from '../base-local'
import type { ConfigDeContrato, Contrato } from '../esquemas'
import type { Consultar } from '../introspeccion'

export const CONFIG_AGENDA: ConfigDeContrato = {
  esquema: 'agenda_publica',
  objetos: ['turnos', 'reservar', 'turnos_del_dia', 'franja_de'],
}

export const AGENDA_1: Contrato = {
  contrato: 'agenda',
  version: 1,
  tipo: 'base',
  esquema: 'agenda_publica',
  usoDelEsquema: ['anon', 'authenticated'],
  vistas: [
    {
      nombre: 'turnos',
      columnas: [
        { nombre: 'estado', tipo: 'agenda_publica.estado' },
        { nombre: 'id', tipo: 'uuid' },
        { nombre: 'inicio', tipo: 'timestamp with time zone' },
        { nombre: 'nota', tipo: 'text' },
      ],
      permisos: {
        anon: ['select'],
        authenticated: ['select'],
        service_role: [],
      },
    },
  ],
  rpc: [
    {
      nombre: 'franja_de',
      parametros: [{ nombre: 'p_turno', tipo: 'uuid', conDefault: false }],
      retorno: { conjunto: false, tipo: 'agenda_publica.franja' },
      permisos: {
        anon: [],
        authenticated: ['execute'],
        service_role: ['execute'],
      },
    },
    {
      nombre: 'reservar',
      parametros: [
        { nombre: 'p_turno', tipo: 'uuid', conDefault: false },
        { nombre: 'p_nota', tipo: 'text', conDefault: true },
      ],
      retorno: { conjunto: false, tipo: 'uuid' },
      permisos: {
        anon: [],
        authenticated: ['execute'],
        service_role: ['execute'],
      },
    },
    {
      nombre: 'turnos_del_dia',
      parametros: [{ nombre: 'p_dia', tipo: 'date', conDefault: false }],
      retorno: {
        conjunto: true,
        tipo: 'record',
        columnas: [
          { nombre: 'id', tipo: 'uuid' },
          { nombre: 'inicio', tipo: 'timestamp with time zone' },
        ],
      },
      permisos: {
        anon: ['execute'],
        authenticated: ['execute'],
        service_role: ['execute'],
      },
    },
  ],
  tipos: [
    { nombre: 'estado', clase: 'enum', valores: ['libre', 'tomado'] },
    {
      nombre: 'franja',
      clase: 'compuesto',
      campos: [
        { nombre: 'estado', tipo: 'agenda_publica.estado' },
        { nombre: 'inicio', tipo: 'timestamp with time zone' },
      ],
    },
  ],
}

export type BaseDeEjemplo = {
  consultar: Consultar
  /** Corre `sql` (DDL incluido) en una transacción, después `prueba`, y revierte todo. */
  conCambio: <T>(sql: string, prueba: () => Promise<T>) => Promise<T>
  /** Al terminar el archivo de pruebas: con CONTRATOS_GRABAR=1 escribe lo grabado. */
  cerrar: () => void
}

const SQL_DE_LA_BASE = readFileSync(
  join(import.meta.dirname, 'base-de-ejemplo.sql'),
  'utf8',
)

const claveDe = (cambio: string, consulta: string) =>
  createHash('sha256')
    .update(`${SQL_DE_LA_BASE}\n--\n${cambio}\n--\n${consulta}`)
    .digest('hex')
    .slice(0, 16)

const psql = (base: string, sql: string) =>
  execFileSync(
    'docker',
    [
      ...['exec', '-i', contenedorDeLaPila(process.cwd()), 'psql'],
      ...['-U', 'postgres', '-d', base, '-q', '-X', '-At'],
      ...['-v', 'ON_ERROR_STOP=1'],
    ],
    { input: sql, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] },
  )

// Una base temporal con la de ejemplo, en el contenedor del carril. Los roles ya están en la pila: no se crean.
function baseParaGrabar(prueba: string): string {
  if (!existsSync('.env.carril')) {
    throw new Error(
      'CONTRATOS_GRABAR corre sólo en un carril: la base de la principal es de la persona.',
    )
  }
  const base = `contratos_ejemplo_${prueba}`
  psql('postgres', `drop database if exists ${base};`)
  psql('postgres', `create database ${base} template template0;`)
  psql(base, SQL_DE_LA_BASE.replace(/^create role .*$/gm, ''))
  return base
}

/** La base de ejemplo de un archivo de pruebas: lo grabado en `<prueba>.grabado.json`, o la de verdad con CONTRATOS_GRABAR=1. */
export async function baseDeEjemplo(
  prueba: 'proveedor' | 'probar',
): Promise<BaseDeEjemplo> {
  const archivo = join(import.meta.dirname, `${prueba}.grabado.json`)
  const base =
    process.env['CONTRATOS_GRABAR'] === '1' ? baseParaGrabar(prueba) : null
  const grabado = new Map<string, unknown>(
    base
      ? []
      : Object.entries(
          JSON.parse(readFileSync(archivo, 'utf8')) as Record<string, unknown>,
        ),
  )
  let cambio = ''
  return {
    consultar: async (consulta) => {
      const clave = claveDe(cambio, consulta)
      if (base) {
        const salida = psql(base, `begin;\n${cambio};\n${consulta};\nrollback;`)
        grabado.set(clave, JSON.parse(salida))
      }
      if (!grabado.has(clave)) {
        throw new Error(
          `Lo que devuelve la base para este caso no está en ${prueba}.grabado.json (cambió la consulta, la base de ejemplo o la prueba): grábalo en un carril con \`CONTRATOS_GRABAR=1 pnpm exec vitest run scripts/contratos\`.`,
        )
      }
      return structuredClone(grabado.get(clave))
    },
    conCambio: async (sql, correr) => {
      cambio = sql
      try {
        return await correr()
      } finally {
        cambio = ''
      }
    },
    // Al grabar, escribe el archivo (una respuesta por línea, en orden de clave) y borra la base temporal.
    cerrar: () => {
      if (!base) {
        return
      }
      const lineas = [...grabado]
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`)
      writeFileSync(archivo, `{\n${lineas.join(',\n')}\n}\n`)
      psql('postgres', `drop database if exists ${base};`)
    },
  }
}
