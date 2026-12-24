'use client'

import { useState } from 'react'
import { CardMenu } from '@/components/ui/vehicle-card/card-menu'
import { buildCardMenuEntries } from '@/components/ui/vehicle-card/menu-entries'
import {
  usePublishToggle,
  type WebVisibility,
} from '@/components/ui/publish-to-web'
import { setVehiclePublishing } from '@/features/vehiculos/actions/publish-actions'
import { useTrashConfirm } from '@/features/vehiculos/components/trash/use-trash-confirm'
import { EditVehicleModal } from '@/features/vehiculos/components/vehicle-detail/edit-vehicle-modal'
import { newQuoteHref } from './lib/list-helpers'
import type { Vehicle } from '@/types/database'

/**
 * El ☰ de la tarjeta de USA: las mismas acciones que el de la ficha, sin entrar a ella. Editar abre el mismo editor sobre el
 * listado; «Enviar a papelera» pide su confirmación en vivo (`useTrashConfirm`); habilitar o quitar de la web es la decisión del
 * panel Vitrina. Las actions revalidan: la tarjeta se actualiza sola y el listado conserva filtros, página y desplazamiento.
 */
export function UsaCardMenu({
  vehicle,
  href,
  returnTo,
  quoteReady,
  canEdit,
  canPublish,
  webVisibility,
}: {
  vehicle: Vehicle
  href: string
  returnTo: string
  quoteReady: boolean
  /** Dueño, admin o quien dio de alta el vehículo (lo mismo para Editar y la papelera: la RLS de `vehicles` es esa). */
  canEdit: boolean
  canPublish: boolean
  webVisibility: WebVisibility | null | undefined
}) {
  const [editing, setEditing] = useState(false)
  const { requestTrash, dialog: trashDialog } = useTrashConfirm()
  const { setPublished, dialog: publishDialog } = usePublishToggle()

  const entries = buildCardMenuEntries({
    fichaHref: href,
    quote: {
      ready: quoteReady,
      options: [
        {
          key: 'quote',
          label: 'Cotizar',
          href: newQuoteHref(vehicle, returnTo),
        },
      ],
    },
    canEdit,
    canTrash: canEdit,
    canPublish,
    published: webVisibility ? webVisibility.published : null,
    archive: null,
  })

  function publish(next: boolean) {
    if (webVisibility) {
      void setPublished({
        next,
        visibility: webVisibility,
        save: (patch) => setVehiclePublishing(vehicle.id, patch),
      })
    }
  }

  return (
    <>
      <CardMenu
        name={vehicle.name}
        entries={entries}
        handlers={{
          edit: () => setEditing(true),
          publish: () => publish(true),
          unpublish: () => publish(false),
          trash: () => void requestTrash([{ origin: 'usa', id: vehicle.id }]),
        }}
      />
      <EditVehicleModal
        open={editing}
        onClose={() => setEditing(false)}
        vehicle={vehicle}
      />
      {trashDialog}
      {publishDialog}
    </>
  )
}
