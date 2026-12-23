'use client'

import { DetailPhotos } from '@/components/detail-page'
import { useVehicleEditor } from './editor-context'

/** Columna 1 de China, Oficina y dealer: las fotos de la ficha, con «Cambiar fotos» sólo para quien puede editar. */
export function CatalogPhotos({
  images,
  name,
}: {
  images: string[]
  name: string
}) {
  const editor = useVehicleEditor()
  return (
    <DetailPhotos
      images={images}
      name={name}
      onManage={editor ? editor.open : undefined}
    />
  )
}
