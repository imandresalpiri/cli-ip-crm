import { OriginTag } from '@/components/ui/origin-tag'
import { VisitedBadge } from '@/components/ui/visited'
import { cn } from '@/lib/utils'
import type { ImportSource } from '@/types/database'

/**
 * Lo que va sobre la foto de una tarjeta de vehículo, igual en los cuatro orígenes: el origen arriba a la izquierda, legible
 * sobre cualquier foto, y el chip «Visto» abajo a la izquierda. Ninguno capta el clic (la foto de abajo abre el visor) ni
 * tapa los puntos del carrusel: con varias fotos los puntos van abajo y el chip sube.
 */
export function PhotoOrigin({ source }: { source: ImportSource }) {
  return (
    <span className="pointer-events-none absolute left-2 top-2 z-20">
      <OriginTag source={source} onImage />
    </span>
  )
}

export function PhotoVisited({
  at,
  last,
  photoCount,
}: {
  at: number | null
  last?: boolean | undefined
  photoCount: number
}) {
  if (at == null) {
    return null
  }
  return (
    <span
      className={cn(
        'pointer-events-none absolute left-2 z-20',
        photoCount > 1 ? 'bottom-7' : 'bottom-2',
      )}
    >
      <VisitedBadge at={at} last={last} onImage />
    </span>
  )
}
