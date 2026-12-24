'use client'

import { CardMenu } from '@/components/ui/vehicle-card/card-menu'
import { buildCardMenuEntries } from '@/components/ui/vehicle-card/menu-entries'
import {
  usePublishToggle,
  type WebVisibility,
} from '@/components/ui/publish-to-web'
import { setOfficeVehiclePublishing } from '@/features/catalogo/actions/publish-actions'
import { officeQuoteHref } from '@/features/catalogo/lib/quote-links'
import { useVehicleEditor } from '@/features/catalogo/components/vehicle-detail/editor-context'
import { useTrashConfirm } from '@/features/vehiculos/components/trash/use-trash-confirm'
import type { OfficeVehicleCard } from '@/features/catalogo/types'

/**
 * El ☰ de la tarjeta de Oficina. Va dentro de `OfficeEditorProvider`: Editar pide la ficha completa al abrir (no baja los
 * campos internos de todo el listado) y abre el mismo editor de la ficha. Las actions revalidan: el listado se actualiza solo.
 */
export function OfficeCardMenu({
  vehicle,
  href,
  returnTo,
  quoteReady,
  canManage,
  canPublish,
  webVisibility,
}: {
  vehicle: OfficeVehicleCard
  href: string
  returnTo: string
  quoteReady: boolean
  canManage: boolean
  canPublish: boolean
  webVisibility: WebVisibility
}) {
  const editor = useVehicleEditor()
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
          href: officeQuoteHref(vehicle, returnTo),
        },
      ],
    },
    canEdit: canManage && editor != null,
    canTrash: canManage,
    canPublish,
    published: webVisibility.published,
    archive: null,
  })

  return (
    <>
      <CardMenu
        name={vehicle.title}
        entries={entries}
        handlers={{
          edit: () => editor?.open(),
          publish: () =>
            void setPublished({
              next: true,
              visibility: webVisibility,
              save: (patch) => setOfficeVehiclePublishing(vehicle.id, patch),
            }),
          unpublish: () =>
            void setPublished({
              next: false,
              visibility: webVisibility,
              save: (patch) => setOfficeVehiclePublishing(vehicle.id, patch),
            }),
          trash: () =>
            void requestTrash([{ origin: 'oficina', id: vehicle.id }]),
        }}
      />
      {trashDialog}
      {publishDialog}
    </>
  )
}
