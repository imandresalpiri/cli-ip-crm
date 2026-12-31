import { execFileSync } from 'node:child_process'
import { CONTENEDOR_DB } from './stack'

/**
 * La cotización del e2e del VIN con el Modo Live (`vehiculo-vin-en-live.spec.ts`). Archivo propio, con su `psql` por el
 * contenedor de la base local.
 */
const TITLE = 'E2E VIN en Live'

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

/** Una cotización USA preliminar del dueño sobre un vehículo que ya existe. Se limpia antes que el vehículo. */
export function seedVinLiveQuote(vehicleId: string): string {
  return psql(`
    insert into quotes (created_by, import_source, kind, status, title, vehicle_id,
                        computed_total_usd, computed_total_usd_blue, computed_total_bob, blue_dollar, official_dollar)
    values ((select id from profiles where email = 'owner@importadora.bo'), 'usa', 'preliminary', 'active',
            '${TITLE}', '${vehicleId}', 21000, 21000, 258300, 12.3, 6.97)
    returning id`)
}

export function cleanupVinLiveQuote(): void {
  psql(`
    delete from audit_logs where target_id in (select id from quotes where title = '${TITLE}');
    delete from quotes where title = '${TITLE}';
  `)
}
