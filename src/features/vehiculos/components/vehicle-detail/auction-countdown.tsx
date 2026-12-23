'use client'

import { useEffect, useState } from 'react'
import { auctionClosing } from '@/features/vehiculos/lib/auction-countdown'

/**
 * El cierre de la subasta, en vivo: «Cierra en 2 d 4 h 12 min» con la fecha en hora de Bolivia debajo; al cerrar, «Subasta
 * cerrada» con su fecha; sin dato, «Sin fecha de cierre».
 *
 * Sólo este componente se vuelve a dibujar: tiene su propio reloj, que se agenda para el próximo cambio de texto (cada
 * minuto, o el instante del cierre) y no por segundo. `initialNow` viene del servidor para que el primer dibujo del navegador
 * coincida con el HTML; el reloj real entra al montar.
 */
export function AuctionCountdown({
  endAt,
  endUtc,
  date,
  initialNow,
}: {
  endAt: string | null
  endUtc: string | null
  date: string | null
  initialNow: number
}) {
  const [now, setNow] = useState(initialNow)
  const closing = auctionClosing({ endAt, endUtc, date }, now)
  const nextTick = closing.kind === 'open' ? closing.nextTickMs : null

  useEffect(() => {
    if (nextTick == null) {
      return
    }
    // `setTimeout` no acepta más de ~24 días; un cierre más lejano simplemente se vuelve a agendar.
    const t = setTimeout(
      () => setNow(Date.now()),
      Math.min(Math.max(nextTick, 50), 60_000),
    )
    return () => clearTimeout(t)
  }, [nextTick, now])

  // Al montar se pasa de la hora del servidor a la del navegador (pueden diferir por la caché o por el reloj del equipo).
  useEffect(() => {
    const t = setTimeout(() => setNow(Date.now()), 0)
    return () => clearTimeout(t)
  }, [])

  if (closing.kind === 'none') {
    return (
      <p className="text-sm text-(--color-ink-faint)">Sin fecha de cierre</p>
    )
  }
  if (closing.kind === 'closed') {
    return (
      <div data-testid="auction-closing" data-state="closed">
        <p className="text-sm font-semibold text-(--color-rust-ink)">
          Subasta cerrada
        </p>
        <p className="text-xs text-(--color-ink-faint)">{closing.dateLine}</p>
      </div>
    )
  }
  return (
    <div data-testid="auction-closing" data-state="open">
      <p className="tabular text-sm font-semibold">Cierra en {closing.label}</p>
      <p className="text-xs text-(--color-ink-faint)">{closing.dateLine}</p>
    </div>
  )
}
