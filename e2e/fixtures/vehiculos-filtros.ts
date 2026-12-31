import { execFileSync } from 'node:child_process'
import { CONTENEDOR_DB } from './stack'

/**
 * Fixtures del panel de filtros de `/vehiculos` (e2e/vehiculos-filtros.spec.ts). Archivo propio —no `db.ts`— con su
 * `psql` por el contenedor de la base local. Todo lo que crea lleva el prefijo `E2E FILTROS` y se borra por él.
 */
function psql(sql: string): string {
  return execFileSync(
    'docker',
    [
      'exec',
      '-i',
      CONTENEDOR_DB,
      'psql',
      '-U',
      'postgres',
      '-d',
      'postgres',
      '-v',
      'ON_ERROR_STOP=1',
      '-qAt',
    ],
    { input: sql, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] },
  ).trim()
}

const sqlText = (s: string) => `'${s.replace(/'/g, "''")}'`
const OWNER_ID_SQL = `(select id from profiles where email = 'owner@importadora.bo')`

const FILTROS_PREFIX = 'E2E FILTROS'

export interface VehiculosFiltrosFixture {
  /** Lo que va en el buscador para ver sólo lo sembrado. */
  q: string
  /** Sin compra inmediata, valor de mercado 15.000. */
  soloMercado: string
  /** Compra inmediata 30.000, valor de mercado 15.000. */
  compraCara: string
  /** Compra inmediata 12.000, valor de mercado 90.000. */
  compraEnRango: string
  /** Sin ninguno de los dos. */
  sinPrecio: string
  titulos: [string, string]
}

export function cleanupVehiculosFiltros(): void {
  psql(`
    delete from vehicles where name like '${FILTROS_PREFIX}%';
    delete from catalog_vehicles where description like '${FILTROS_PREFIX}%';
    delete from catalog_categories where name like '${FILTROS_PREFIX}%';
  `)
}

export function seedVehiculosFiltros(): VehiculosFiltrosFixture {
  cleanupVehiculosFiltros()
  const ts = Date.now()
  const q = `${FILTROS_PREFIX} ${ts}`
  const titulos: [string, string] = ['E2E-FIL-ALFA', 'E2E-FIL-BETA']
  const usa = (
    label: string,
    buyNow: number | null,
    retail: number | null,
    titulo: string,
  ): string => {
    const name = `${q} ${label}`
    psql(`
      insert into vehicles (lot, name, buy_now_price, estimated_retail_value, title_code, created_by)
      values (${sqlText(`E2E-FIL-${ts}-${label}`)}, ${sqlText(name)}, ${buyNow ?? 'null'}, ${retail ?? 'null'},
              ${sqlText(titulo)}, ${OWNER_ID_SQL})`)
    return name
  }
  const fixture: VehiculosFiltrosFixture = {
    q,
    soloMercado: usa('solo mercado', null, 15000, titulos[0]),
    compraCara: usa('compra cara', 30000, 15000, titulos[1]),
    compraEnRango: usa('compra en rango', 12000, 90000, titulos[0]),
    sinPrecio: usa('sin precio', null, null, titulos[1]),
    titulos,
  }
  // Una ficha China, para que su panel tenga el grupo «Marca».
  const categoryId = psql(`
    insert into catalog_categories (name, created_by, is_active)
    values ('${FILTROS_PREFIX} categoría ${ts}', ${OWNER_ID_SQL}, true) returning id`)
  psql(`
    insert into catalog_vehicles (category_id, description, brand, model, created_by, is_public)
    values ('${categoryId}', '${FILTROS_PREFIX} china ${ts}', '${FILTROS_PREFIX} marca', 'X', ${OWNER_ID_SQL}, false)`)
  return fixture
}
