'use client'

import { useState } from 'react'
import { Car, Images } from 'lucide-react'
import { PhotoSwipeViewer } from '@/components/ui/photo-swipe-viewer'

/**
 * Columna 1 de un detalle: la foto principal y, debajo, las demás. Cualquier foto abre el visor en ella. «Cambiar fotos» sale
 * sólo si la página pasa `onManage` (quien puede editar); lo que abre lo decide ella. Sin fotos, el recuadro vacío.
 */
export function DetailPhotos({
  images,
  name,
  onManage,
}: {
  images: string[]
  name: string
  onManage?: (() => void) | undefined
}) {
  const [viewing, setViewing] = useState<number | null>(null)
  const [main, ...others] = images

  return (
    <div className="space-y-2">
      <div className="card relative overflow-hidden">
        {main ? (
          <button
            type="button"
            onClick={() => setViewing(0)}
            aria-label={`Ver la foto de ${name}`}
            className="block w-full cursor-zoom-in"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={main}
              alt={name}
              className="aspect-[4/3] w-full bg-(--color-surface-2) object-cover"
            />
          </button>
        ) : (
          <div className="flex aspect-[4/3] w-full items-center justify-center bg-(--color-surface-2) text-(--color-ink-faint)">
            <Car size={40} aria-hidden />
            <span className="sr-only">Sin fotos</span>
          </div>
        )}
        {onManage && (
          <button
            type="button"
            onClick={onManage}
            className="btn btn-copper btn-sm absolute right-2 top-2 shadow"
          >
            <Images size={13} /> Cambiar fotos
          </button>
        )}
      </div>

      {others.length > 0 && (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(4.5rem,1fr))] gap-2">
          {others.map((src, i) => (
            <li key={src}>
              <button
                type="button"
                onClick={() => setViewing(i + 1)}
                aria-label={`Ver la foto ${i + 2}`}
                className="block w-full cursor-zoom-in overflow-hidden rounded-lg border border-(--color-line) hover:opacity-90"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={src}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="aspect-[4/3] w-full object-cover"
                />
              </button>
            </li>
          ))}
        </ul>
      )}

      {viewing !== null && (
        <PhotoSwipeViewer
          images={images}
          index={viewing}
          onClose={() => setViewing(null)}
        />
      )}
    </div>
  )
}
