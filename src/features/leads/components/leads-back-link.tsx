'use client'

import { useSyncExternalStore } from 'react'
import { BackLink } from '@/components/ui/back-link'
import { peekListHref } from '@/features/leads/lib/list-scroll-restore'

// Se lee al montar la ficha; nada la cambia mientras está en pantalla.
const subscribe = () => () => {}

/**
 * «← Leads» de la ficha. Si se salió del listado, vuelve a su URL exacta (con
 * los filtros), aunque la ficha haya sumado entradas al historial. Si se llegó
 * por otro lado, es un `BackLink` común.
 */
export function LeadsBackLink() {
  const listHref = useSyncExternalStore(subscribe, peekListHref, () => null)

  return (
    <BackLink
      href={listHref ?? '/leads'}
      label="Leads"
      direct={listHref != null}
    />
  )
}
