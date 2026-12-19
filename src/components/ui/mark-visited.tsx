'use client'

import { useEffect } from 'react'
import { markVisited, type VisitedKind } from '@/lib/visited-store'

/**
 * Marca un ítem como visitado al montar. Es para las páginas de detalle, que
 * son Server Components y no pueden tocar `localStorage` por su cuenta.
 *
 * Los listados que abren un drawer marcan en su handler. Esto cubre lo demás:
 * la card que enlaza a la ficha, un link directo, una notificación o un enlace
 * del dashboard.
 */
export function MarkVisited({ kind, id }: { kind: VisitedKind; id: string }) {
  useEffect(() => {
    markVisited(kind, id)
  }, [kind, id])

  return null
}
