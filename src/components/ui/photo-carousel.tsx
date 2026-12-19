'use client'

import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { cn } from '@/lib/utils'
import { PhotoSwipeViewer } from './photo-swipe-viewer'

/** Cuántos puntos se dibujan como máximo: con más fotos, la tira acompaña a la que se ve. */
const MAX_DOTS = 5

const ARROW_CLASS =
  'pointer-events-none absolute top-1/2 z-20 flex size-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-black/55 text-white opacity-0 outline-none transition-opacity group-hover/carousel:pointer-events-auto group-hover/carousel:opacity-100 group-has-focus-visible/carousel:pointer-events-auto group-has-focus-visible/carousel:opacity-100 focus-visible:ring-2 focus-visible:ring-(--color-copper)'

/**
 * Las fotos de una tarjeta de listado: se pasan sin abrir la ficha y la que se ve se abre en grande.
 *
 * Va dentro de una tarjeta cuyo `CardLink` la cubre entera: las fotos y sus controles quedan por encima
 * (`z-10`/`z-20`) y son los únicos que no abren la ficha; sin fotos no hay nada encima y el hueco la abre.
 * Los rótulos (`children`) van con `z-20`, y con `pointer-events-none` si no tienen `title`.
 *
 * Pasar es un scroll horizontal con `snap`: el dedo lo mueve el navegador, sin frenar el desplazamiento
 * vertical de la página. Al montar se pide sólo la primera foto (`loading="lazy"`); las vecinas, recién
 * cuando la persona interactúa con ESTA tarjeta (mueve el mouse encima, le da el foco o desliza).
 */
export function PhotoCarousel({
  images,
  alt,
  fallback,
  className,
  children,
}: {
  images: string[]
  alt: string
  /** El ícono de una tarjeta sin fotos y de una foto que no carga. */
  fallback: React.ReactNode
  /** La proporción del recuadro. */
  className?: string | undefined
  /** Los rótulos sobre la foto. */
  children?: React.ReactNode
}) {
  const total = images.length
  const [index, setIndex] = useState(0)
  const current = Math.min(index, Math.max(0, total - 1))
  const [requested, setRequested] = useState<ReadonlySet<number>>(
    () => new Set([0]),
  )
  const [failed, setFailed] = useState<ReadonlySet<string>>(() => new Set())
  const [viewerAt, setViewerAt] = useState<number | null>(null)
  const scroller = useRef<HTMLDivElement>(null)
  /** La foto a la que va un desplazamiento pedido por un botón: mientras llega, el scroll no la pisa. */
  const heading = useRef<number | null>(null)
  /** Con el teclado, el foco sigue a la foto que se ve. */
  const refocus = useRef(false)

  useEffect(() => {
    if (refocus.current) {
      refocus.current = false
      const slide = scroller.current?.children[current]
      if (slide instanceof HTMLElement) {
        slide.focus({ preventScroll: true })
      }
    }
  }, [current])

  const wrap = (i: number) => (i + total) % total

  /** Pide la foto `i` y sus dos vecinas. */
  function request(i: number) {
    if (total < 2) {
      return
    }
    const wanted = [wrap(i - 1), wrap(i), wrap(i + 1)]
    setRequested((prev) =>
      wanted.every((n) => prev.has(n)) ? prev : new Set([...prev, ...wanted]),
    )
  }

  function goTo(next: number) {
    const i = wrap(next)
    if (i === current) {
      return
    }
    request(i)
    heading.current = i
    setIndex(i)
    const el = scroller.current
    el?.scrollTo?.({
      left: i * el.clientWidth,
      behavior: Math.abs(i - current) === 1 ? 'smooth' : 'instant',
    })
  }

  function handleScroll(e: React.UIEvent<HTMLDivElement>) {
    const el = e.currentTarget
    if (el.clientWidth === 0) {
      return
    }
    const position = el.scrollLeft / el.clientWidth
    if (heading.current !== null) {
      if (Math.abs(position - heading.current) < 0.02) {
        heading.current = null
      }
      return
    }
    const i = Math.min(total - 1, Math.max(0, Math.round(position)))
    request(i)
    setIndex(i)
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (total < 2 || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) {
      return
    }
    e.preventDefault()
    refocus.current = scroller.current?.contains(e.target as Node) ?? false
    goTo(current + (e.key === 'ArrowRight' ? 1 : -1))
  }

  function fail(src: string) {
    setFailed((prev) => (prev.has(src) ? prev : new Set([...prev, src])))
  }

  const firstDot = Math.max(0, Math.min(current - 2, total - MAX_DOTS))

  return (
    <div
      className={cn(
        // `min-h-0`: manda la proporción del recuadro; sin él una foto más alta estira la tarjeta al cargar.
        'group/carousel relative min-h-0 w-full bg-(--color-surface-2)',
        className,
      )}
      onPointerMove={(e) => {
        // Sólo el mouse o el lápiz: en el celular la señal es el deslizamiento, no el dedo que baja la página.
        if (e.pointerType !== 'touch') {
          request(current)
        }
      }}
      onFocus={() => request(current)}
      onKeyDown={handleKeyDown}
    >
      {total === 0 ? (
        <span className="flex h-full w-full items-center justify-center text-(--color-ink-faint)">
          {fallback}
        </span>
      ) : (
        <div
          ref={scroller}
          onScroll={handleScroll}
          // Un dedo o la rueda mandan sobre el desplazamiento que venía en curso.
          onPointerDown={() => (heading.current = null)}
          onWheel={() => (heading.current = null)}
          className="relative z-10 flex h-full w-full snap-x snap-mandatory overflow-x-auto overflow-y-hidden overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {images.map((src, i) => (
            <button
              key={`${i}-${src}`}
              type="button"
              tabIndex={i === current ? 0 : -1}
              aria-hidden={i !== current}
              aria-label={
                total === 1
                  ? `Ampliar la foto de ${alt}`
                  : `Ampliar la foto ${i + 1} de ${total} de ${alt}`
              }
              onClick={() => setViewerAt(i)}
              className="relative flex h-full w-full shrink-0 cursor-zoom-in snap-start snap-always items-center justify-center text-(--color-ink-faint) outline-none focus-visible:after:absolute focus-visible:after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-(--color-copper) focus-visible:after:ring-inset"
            >
              {requested.has(i) &&
                (failed.has(src) ? (
                  fallback
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={src}
                    alt={alt}
                    loading={i === 0 ? 'lazy' : undefined}
                    decoding="async"
                    draggable={false}
                    // Una foto pintada por el servidor puede fallar antes de que React escuche `onError`.
                    ref={(img) => {
                      if (img?.complete && img.naturalWidth === 0) {
                        fail(src)
                      }
                    }}
                    onError={() => fail(src)}
                    className="h-full w-full object-cover"
                  />
                ))}
            </button>
          ))}
        </div>
      )}

      {total > 1 && (
        <>
          <button
            type="button"
            aria-label="Foto anterior"
            onClick={() => goTo(current - 1)}
            className={cn(ARROW_CLASS, 'left-2')}
          >
            <ChevronLeft size={18} />
          </button>
          <button
            type="button"
            aria-label="Foto siguiente"
            onClick={() => goTo(current + 1)}
            className={cn(ARROW_CLASS, 'right-2')}
          >
            <ChevronRight size={18} />
          </button>
          <div className="absolute bottom-1.5 left-1/2 z-20 flex -translate-x-1/2 rounded-full bg-black/45 px-1">
            {images.slice(firstDot, firstDot + MAX_DOTS).map((src, n) => {
              const i = firstDot + n
              return (
                <button
                  key={`${i}-${src}`}
                  type="button"
                  // Fuera del orden del teclado: ahí mandan las flechas.
                  tabIndex={-1}
                  aria-label={`Ver la foto ${i + 1} de ${total}`}
                  aria-current={i === current}
                  onClick={() => goTo(i)}
                  className="flex h-5 w-3 cursor-pointer items-center justify-center"
                >
                  <span
                    className={cn(
                      'size-1.5 rounded-full',
                      i === current ? 'bg-white' : 'bg-white/45',
                    )}
                  />
                </button>
              )
            })}
          </div>
        </>
      )}

      {children}

      {viewerAt !== null && (
        <PhotoSwipeViewer
          images={images}
          index={viewerAt}
          onClose={() => setViewerAt(null)}
        />
      )}
    </div>
  )
}
