'use client'

import { CardMenu } from '@/components/ui/vehicle-card/card-menu'
import { buildCardMenuEntries } from '@/components/ui/vehicle-card/menu-entries'
import {
  usePublishToggle,
  type WebVisibility,
} from '@/components/ui/publish-to-web'
import { setCatalogVehiclePublishing } from '@/features/catalogo/actions/publish-actions'
import { chinaQuoteHref } from '@/features/catalogo/lib/quote-links'
import { useVehicleEditor } from '@/features/catalogo/components/vehicle-detail/editor-context'
import { useTrashConfirm } from '@/features/vehiculos/components/trash/use-trash-confirm'
import type { CatalogVehicleCard } from '@/features/cotizaciones/types'

/**
 * El ☰ de la tarjeta de China. Va dentro de `ChinaEditorProvider`: Editar abre el mismo editor de la ficha (el modal del
 * catálogo, con sus fotos) sobre el listado. La lista de China se pide desde el browser, así que cada cambio avisa con
 * `onChanged` para volver a pedirla.
 */
export function ChinaCardMenu({
  vehicle,
  href,
  returnTo,
  quoteReady,
  canManage,
  canPublish,
  webVisibility,
  onChanged,
}: {
  vehicle: CatalogVehicleCard
  href: string
  returnTo: string
  quoteReady: boolean
  canManage: boolean
  canPublish: boolean
  webVisibility: WebVisibility
  onChanged: () => void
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
          href: chinaQuoteHref(vehicle, returnTo),
        },
      ],
    },
    canEdit: canManage && editor != null,
    canTrash: canManage,
    canPublish,
    published: webVisibility.published,
    archive: null,
  })

  function publish(next: boolean) {
    void setPublished({
      next,
      visibility: webVisibility,
      save: (patch) => setCatalogVehiclePublishing(vehicle.id, patch),
      onDone: onChanged,
    })
  }

  return (
    <>
      <CardMenu
        name={vehicle.description}
        entries={entries}
        handlers={{
          edit: () => editor?.open(),
          publish: () => publish(true),
          unpublish: () => publish(false),
          trash: () =>
            void requestTrash([{ origin: 'china', id: vehicle.id }]).then(
              (ok) => {
                if (ok) {
                  onChanged()
                }
              },
            ),
        }}
      />
      {trashDialog}
      {publishDialog}
    </>
  )
}
