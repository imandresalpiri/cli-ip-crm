import { boliviaMidnightISO } from '@/lib/dates'

/**
 * ¿El remate de este vehículo ya pasó? `now` se pasa por parámetro para que
 * la función sea pura (y testeable sin timers falsos).
 *
 * Sin fecha devuelve `false` a propósito: "no sabemos cuándo remata" no es lo
 * mismo que "ya remató", y avisar de un vencimiento que no consta sería peor
 * que callarse. Misma regla que el `auctionLive` inline de
 * `vehicle-list/vehicle-card.tsx`, invertida.
 */
export function isAuctionOver(
  auctionEndAt: string | null | undefined,
  now: number,
): boolean {
  if (auctionEndAt == null) {
    return false
  }
  const end = new Date(auctionEndAt).getTime()
  if (Number.isNaN(end)) {
    return false
  }
  return end <= now
}

const DAY_MS = 86_400_000

/** Hasta cuándo un vehículo de USA sale en el sitio público (ver `usaWebAuctionCutoff`). */
export type UsaWebAuctionCutoff =
  | { kind: 'instant'; iso: string; ms: number }
  | { kind: 'day'; date: string; ms: number }

/**
 * Hasta cuándo sale en la web un vehículo de USA fuera de una fase de logística.
 * Espeja el `COALESCE` de `web.vehiculos_usa` (20261222120000):
 *
 * ```sql
 * COALESCE(auction_end_at, auction_end_utc,
 *          ((auction_date + 1)::timestamp AT TIME ZONE 'America/La_Paz')) > now()
 * ```
 *
 * `auction_end_at` manda; `auction_end_utc` es el respaldo de datos viejos. Con
 * sólo la fecha cuenta hasta el fin de ese día en Bolivia: su medianoche más 24
 * horas, exacto porque Bolivia no tiene horario de verano. Sin ninguna fecha (o
 * con una que no se puede leer) devuelve `null`, y la vista no lo muestra.
 */
export function usaWebAuctionCutoff({
  endAt,
  endUtc,
  date,
}: {
  endAt: string | null
  endUtc: string | null
  date: string | null
}): UsaWebAuctionCutoff | null {
  const iso = endAt ?? endUtc
  if (iso != null) {
    const ms = new Date(iso).getTime()
    return Number.isNaN(ms) ? null : { kind: 'instant', iso, ms }
  }
  if (date == null) {
    return null
  }
  const midnight = boliviaMidnightISO(date)
  return midnight == null
    ? null
    : { kind: 'day', date, ms: Date.parse(midnight) + DAY_MS }
}

// No hay un `isSold()` al lado a propósito, y no es un olvido: **hubo uno** y
// se borró (2026-09-02). Leía `vehicles.sale_status`, una columna que solo se
// llena a mano — apibara no devuelve el desenlace de la subasta, así que en un
// vehículo importado el valor es siempre `'UNKNOWN'` y el predicado era
// permanentemente falso. Un helper así no informa: aparenta una señal que la
// fila no tiene. Qué evidencia haría falta para volver a tener uno honesto:
// ver el bloque de campos sin mapear en `vehicle-auction/parse.ts`. Mientras
// tanto `auction_end_at` (y por lo tanto `isAuctionOver`) es la única señal de
// subasta que un scrape sí provee.
