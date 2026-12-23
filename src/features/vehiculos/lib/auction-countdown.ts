import {
  auctionBoliviaTime,
  BOLIVIA_TZ,
  formatAuctionInstant,
} from '@/lib/dates'
import { usaWebAuctionCutoff } from '@/features/vehiculos/lib/auction-state'

const MINUTE_MS = 60_000
const HOUR_MIN = 60
const DAY_MIN = 1440

/**
 * Qué decir del cierre de la subasta de un vehículo de USA. `dateLine` va debajo: el instante en hora de Bolivia (o sólo
 * el día, si es lo único que se sabe). `nextTickMs` es cuánto falta para que `label` cambie, para que quien lo dibuja
 * agende un solo temporizador en vez de uno por segundo.
 */
export type AuctionClosing =
  | { kind: 'none' }
  | {
      kind: 'open'
      label: string
      dateLine: string
      nextTickMs: number
    }
  | { kind: 'closed'; dateLine: string }

/** «2 d 4 h 12 min», «4 h 12 min», «12 min» o «menos de 1 min». Los ceros de adelante no se dicen. */
export function formatRemaining(ms: number): string {
  if (ms < MINUTE_MS) {
    return 'menos de 1 min'
  }
  const totalMin = Math.floor(ms / MINUTE_MS)
  const days = Math.floor(totalMin / DAY_MIN)
  const hours = Math.floor((totalMin % DAY_MIN) / HOUR_MIN)
  const min = totalMin % HOUR_MIN
  if (days > 0) {
    return `${days} d ${hours} h ${min} min`
  }
  if (hours > 0) {
    return `${hours} h ${min} min`
  }
  return `${min} min`
}

/**
 * El cierre con la misma regla que la vitrina (`usaWebAuctionCutoff`: `auction_end_at`, luego `auction_end_utc`, luego el fin
 * del día de `auction_date` en Bolivia), para que la ficha y el sitio no digan cosas distintas. Puro: `now` llega de afuera.
 */
export function auctionClosing(
  auction: {
    endAt: string | null
    endUtc: string | null
    date: string | null
  },
  now: number,
): AuctionClosing {
  const cutoff = usaWebAuctionCutoff(auction)
  if (cutoff == null) {
    return { kind: 'none' }
  }
  const dateLine =
    cutoff.kind === 'instant'
      ? `${auctionBoliviaTime(cutoff.iso, 'long') ?? formatAuctionInstant(cutoff.iso, BOLIVIA_TZ)} (Bolivia)`
      : formatAuctionInstant(cutoff.date, BOLIVIA_TZ)
  const remaining = cutoff.ms - now
  if (remaining <= 0) {
    return { kind: 'closed', dateLine }
  }
  return {
    kind: 'open',
    label: formatRemaining(remaining),
    dateLine,
    // Bajo el minuto el texto no cambia hasta el cierre; de ahí en adelante cambia al cruzar cada minuto entero.
    nextTickMs: remaining < MINUTE_MS ? remaining : (remaining % MINUTE_MS) + 1,
  }
}
