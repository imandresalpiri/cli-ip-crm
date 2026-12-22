import { describe, expect, it } from 'vitest'

import { webUsaSubastaProbe } from '../../../../test/sql-parity/catalog'
import {
  WEB_USA_SUBASTA_CASES,
  type WebUsaSubastaCase,
} from '../../../../test/sql-parity/web-usa-subasta-probe'
import { usaWebVisibility } from './web-visibility'

/**
 * La regla «USA sale sólo con la subasta abierta» de `web.vehiculos_usa`
 * (migración `20261222120000`), leída como `anon` caso por caso por la sonda
 * `test/sql-parity/web-usa-subasta-probe.ts` (dentro de un `BEGIN … ROLLBACK`;
 * no hace falta una base levantada: ver la cabecera de `test/sql-parity/catalog.ts`).
 *
 * Fuera de una fase de logística, el cierre es `auction_end_at`, si falta
 * `auction_end_utc`, y con sólo `auction_date` el fin de ese día en La Paz; sin
 * ninguna fecha no sale. En una fase de logística vitrina la fecha no cuenta.
 */

const probe = webUsaSubastaProbe()

/** Lo que el sitio ve de cada caso de `WEB_USA_SUBASTA_CASES`. */
const VISIBLE: Record<string, boolean> = {
  futuro: true,
  pasado: false,
  ahora: false,
  soloUtcFuturo: true,
  soloUtcPasado: false,
  atFuturoUtcPasado: true,
  atPasadoUtcFuturo: false,
  atPasadoFechaHoy: false,
  soloFechaHoy: true,
  soloFechaManana: true,
  soloFechaAyer: false,
  sinFechas: false,
  logisticaPasado: true,
  logisticaSinFecha: true,
  logisticaFuturo: true,
  sinFaseFuturo: false,
  noPublicoFuturo: false,
}

const cases = WEB_USA_SUBASTA_CASES.map((c, i) => ({
  ...c,
  observed: probe.cases[i],
}))

describe('web.vehiculos_usa: sale sólo con la subasta abierta (como anon)', () => {
  it('la sonda contestó todos los casos, en orden, y la tabla esperada los cubre', () => {
    expect(probe.cases.map((c) => c.key)).toEqual(
      WEB_USA_SUBASTA_CASES.map((c) => c.key),
    )
    expect(Object.keys(VISIBLE).sort()).toEqual(
      WEB_USA_SUBASTA_CASES.map((c) => c.key).sort(),
    )
  })

  it.each(cases)('$note', ({ key, phase, observed }) => {
    expect(observed?.hasState).toBe(phase !== 'ninguna')
    // Una sola fila cuando sale: las dos ramas de la vista son disjuntas.
    expect(observed?.rowsUsa).toBe(VISIBLE[key] ? 1 : 0)
    expect(observed?.rowsUnion).toBe(observed?.rowsUsa)
  })

  it.each(cases.filter((c) => VISIBLE[c.key]))(
    'fin_subasta_utc = auction_end_at ?? auction_end_utc, y NULL con fecha sola: $note',
    ({ endAtSeconds, endUtcSeconds, dateDays, observed }) => {
      expect(observed?.finSubastaSeconds).toBe(endAtSeconds ?? endUtcSeconds)
      expect(observed?.fechaSubastaDays).toBe(dateDays)
    },
  )
})

/**
 * El mismo caso armado en TypeScript con un «ahora» fijo: 8 jul 2026, 12:00 PM en
 * La Paz. La sonda devuelve desplazamientos desde `now()` (segundos) y desde hoy en
 * La Paz (días); el resultado no depende de la hora del día, porque con fecha sola
 * hoy siempre cierra después de ahora y ayer siempre antes.
 */
const NOW = Date.parse('2026-07-08T16:00:00Z')
const TODAY_LA_PAZ = Date.UTC(2026, 6, 8)

function tsInput(c: WebUsaSubastaCase) {
  const instant = (seconds: number | null) =>
    seconds == null ? null : new Date(NOW + seconds * 1000).toISOString()
  return {
    isPublic: c.isPublic,
    deletedAt: null,
    state:
      c.phase === 'ninguna'
        ? null
        : {
            name: c.phase,
            isPublicListing: true,
            isActive: true,
            isLogisticsPhase: c.phase === 'logistica',
          },
    publicPriceUsd: 8400,
    imageCount: 1,
    showcaseOn: true,
    auction: {
      endAt: instant(c.endAtSeconds),
      endUtc: instant(c.endUtcSeconds),
      date:
        c.dateDays == null
          ? null
          : new Date(TODAY_LA_PAZ + c.dateDays * 86_400_000)
              .toISOString()
              .slice(0, 10),
    },
    now: NOW,
  }
}

describe('usaWebVisibility (TS) = web.vehiculos_usa (SQL)', () => {
  it.each(cases)('$note', (c) => {
    expect(usaWebVisibility(tsInput(c)).visible).toBe(
      (c.observed?.rowsUsa ?? 0) > 0,
    )
  })
})

describe('el índice de la subasta abierta', () => {
  it('es parcial sobre los publicados vivos, con la misma expresión de cierre que la vista', () => {
    expect(probe.index.definition).toContain('idx_vehicles_web_cierre')
    expect(probe.index.definition).toContain(
      "COALESCE(auction_end_at, auction_end_utc, (((auction_date + 1))::timestamp without time zone AT TIME ZONE 'America/La_Paz'::text))",
    )
    expect(probe.index.definition).toContain(
      'WHERE (is_public AND (deleted_at IS NULL))',
    )
  })

  it('la vista lo puede usar (el plan lo nombra con el Seq Scan apagado)', () => {
    expect(probe.index.viewUsesIndex).toBe(true)
  })
})

describe('permisos', () => {
  it('el sitio (anon) y la app leen la vista, como antes', () => {
    expect(probe.acl).toEqual({ anonSelect: true, authenticatedSelect: true })
  })
})
