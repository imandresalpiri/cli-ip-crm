'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useUrlState } from '@/hooks/use-url-state'
import { cn } from '@/lib/utils'
import { DetailSectionsContext } from './detail-sections-context'
import { DetailSectionStrip } from './detail-section-strip'
import { LazyMount } from './lazy-mount'
import type { DetailSectionItem } from './types'

/** Cuánto tiempo, tras un clic o una carga con `?vtab=`, se re-alinea la sección si el contenido de arriba crece. */
const PIN_MS = 1500
const URL_SYNC_MS = 400
/** Tras un clic en un enlace, la URL no se reescribe: la reescritura pisaría la navegación que apenas empieza. */
const LEAVING_MS = 3000

const sectionDomId = (key: string) => `detail-section-${key}`

/**
 * Las columnas de los lados en tres columnas: pegadas bajo lo fijo de arriba (con el mismo respiro que separa la cabecera de
 * la grilla) y, si son más altas que lo que queda de ventana, con su propio scroll vertical en vez de cortarse. El margen
 * negativo con su relleno deja ver la sombra de las tarjetas, que el scroll recortaría. El alto máximo descuenta también el
 * relleno de abajo de la página (4 rem): una columna fija no baja del fondo de la grilla, y sin ese descuento, al llegar a la
 * última sección, la de la derecha subiría por debajo de la cabecera.
 */
const SIDE_COLUMN =
  '@4xl:sticky @4xl:top-[calc(var(--detail-stack)+1rem)] @4xl:-mx-1 @4xl:max-h-[calc(100dvh-var(--detail-stack)-5rem)] @4xl:overflow-y-auto @4xl:px-1 @4xl:pb-1 @4xl:[scrollbar-width:thin]'

/**
 * El casco de un detalle de vehículo, con huecos que llena cada página:
 *
 * ```
 * cabecera (fija en pantallas altas)
 * avisos
 * ┌ media ┬ sections (tira fija + secciones una bajo otra) ┬ summary ┐
 * │       │                                                │ aside   │
 * └───────┴────────────────────────────────────────────────┴─────────┘
 * ```
 *
 * El número de columnas lo da el ANCHO DEL CASCO, no el de la ventana (container queries): con el menú del CRM abierto hay
 * menos sitio que con él cerrado. Tres columnas desde 56 rem; dos (secciones a la izquierda, media + summary + aside a la
 * derecha) desde 42 rem; una por debajo, en el orden `media → summary → sections → aside`. En tres columnas, media y la
 * columna de la derecha quedan fijas al bajar (con scroll propio si no caben); la tira se pega justo bajo la cabecera.
 *
 * La sección que se está viendo se marca en la tira al bajar; un clic lleva a ella y guarda su clave en `urlParam`, de modo
 * que un enlace con `?vtab=vitrina` abre en esa sección. No importa features: todo lo que se dibuja llega por los huecos.
 */
export function DetailShell({
  header,
  notices,
  media,
  summary,
  aside,
  sections,
  ariaLabel,
  urlParam,
}: {
  header: React.ReactNode
  notices?: React.ReactNode
  /** Columna 1: la foto principal y las demás. */
  media: React.ReactNode
  /** Columna 3, arriba: lo que se necesita de un vistazo (precio y cierre). */
  summary: React.ReactNode
  /** Columna 3, abajo: pagos, vinculados y enlaces. En una sola columna va después de las secciones. Un origen sin nada que poner no lo pasa. */
  aside?: React.ReactNode
  sections: DetailSectionItem[]
  ariaLabel: string
  /** Param de la URL donde se guarda la sección (`vtab`). */
  urlParam: string
}) {
  const rootRef = useRef<HTMLDivElement>(null)
  const headerRef = useRef<HTMLDivElement>(null)
  const stripRef = useRef<HTMLElement>(null)
  const stripBoxRef = useRef<HTMLDivElement>(null)
  const pinRef = useRef<{ key: string; until: number } | null>(null)
  const leavingUntil = useRef(0)

  const firstKey = sections[0]?.key
  const keys = useMemo(() => sections.map((s) => s.key), [sections])
  const [urlKey, setUrlKey] = useUrlState(urlParam)
  const [seen, setSeen] = useState<string | null>(null)
  const active =
    seen ?? (urlKey != null && keys.includes(urlKey) ? urlKey : firstKey)

  const alignTo = useCallback((key: string) => {
    document
      .getElementById(sectionDomId(key))
      ?.scrollIntoView({ block: 'start', behavior: 'instant' })
  }, [])

  const goTo = useCallback(
    (key: string) => {
      setSeen(key)
      setUrlKey(key === firstKey ? null : key)
      pinRef.current = { key, until: performance.now() + PIN_MS }
      alignTo(key)
    },
    [alignTo, firstKey, setUrlKey],
  )

  const api = useMemo(
    () => ({ goTo, has: (key: string) => keys.includes(key) }),
    [goTo, keys],
  )

  // Las alturas de la cabecera fija y de la tira deciden dónde se pegan la tira y las columnas, y dónde queda el título de una
  // sección al saltar a ella; se escriben en variables CSS sin volver a dibujar nada.
  useEffect(() => {
    const header = headerRef.current
    const strip = stripBoxRef.current
    const root = rootRef.current
    if (!header || !strip || !root) {
      return
    }
    const write = () => {
      root.style.setProperty('--detail-header-h', `${header.offsetHeight}px`)
      root.style.setProperty('--detail-strip-h', `${strip.offsetHeight}px`)
    }
    write()
    const ro = new ResizeObserver(write)
    ro.observe(header)
    ro.observe(strip)
    return () => ro.disconnect()
  }, [])

  // Un enlace con la sección en la URL abre ahí. Las secciones con datos propios crecen al cargar: se re-alinea un rato.
  const initialKey = useRef(urlKey)
  useEffect(() => {
    const key = initialKey.current
    if (key != null && key !== firstKey && keys.includes(key)) {
      pinRef.current = { key, until: performance.now() + PIN_MS }
      alignTo(key)
    }
  }, [alignTo, firstKey, keys])

  useEffect(() => {
    const root = rootRef.current
    if (!root) {
      return
    }
    const pinned = () => {
      const pin = pinRef.current
      if (pin && performance.now() > pin.until) {
        pinRef.current = null
      }
      return pinRef.current
    }
    const release = () => {
      pinRef.current = null
    }

    // Al crecer el contenido (una lista que termina de cargar) la sección fijada se corre: se vuelve a alinear.
    const ro = new ResizeObserver(() => {
      const pin = pinned()
      if (pin) {
        alignTo(pin.key)
      }
    })
    ro.observe(root)

    let frame = 0
    const compute = () => {
      frame = 0
      if (pinned()) {
        return
      }
      const strip = stripRef.current
      if (!strip) {
        return
      }
      // Se «está viendo» la sección que cruzó el tercio de arriba de lo que queda visible bajo la tira.
      const stripBottom = strip.getBoundingClientRect().bottom
      const line = stripBottom + (window.innerHeight - stripBottom) * 0.3
      let current = keys[0]
      for (const key of keys) {
        const el = document.getElementById(sectionDomId(key))
        if (el && el.getBoundingClientRect().top <= line) {
          current = key
        }
      }
      // La última sección, si entra entera, se está viendo aunque su borde de arriba no haya llegado a la tira.
      const lastKey = keys[keys.length - 1]
      const last = lastKey
        ? document.getElementById(sectionDomId(lastKey))
        : null
      if (last) {
        const r = last.getBoundingClientRect()
        if (r.top > line && r.bottom <= window.innerHeight) {
          current = lastKey
        }
      }
      if (current != null) {
        setSeen((prev) => (prev === current ? prev : (current ?? null)))
      }
    }
    const onScroll = () => {
      if (!frame) {
        frame = requestAnimationFrame(compute)
      }
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    for (const ev of ['wheel', 'touchstart', 'keydown'] as const) {
      window.addEventListener(ev, release, { passive: true })
    }
    return () => {
      ro.disconnect()
      if (frame) {
        cancelAnimationFrame(frame)
      }
      window.removeEventListener('scroll', onScroll)
      for (const ev of ['wheel', 'touchstart', 'keydown'] as const) {
        window.removeEventListener(ev, release)
      }
    }
  }, [alignTo, keys])

  // La URL sigue a la sección que se está viendo (volver a la ficha, o recargar, la reabre ahí).
  const urlRef = useRef(urlKey)
  useEffect(() => {
    urlRef.current = urlKey
  }, [urlKey])
  useEffect(() => {
    if (seen == null || pinRef.current) {
      return
    }
    const wanted = seen === firstKey ? null : seen
    if (wanted === urlRef.current) {
      return
    }
    // Con retraso, y no si entre tanto se tocó un enlace: reescribir la URL en plena navegación la deja en la ficha.
    const timer = setTimeout(() => {
      if (performance.now() < leavingUntil.current) {
        return
      }
      setUrlKey(wanted)
    }, URL_SYNC_MS)
    return () => clearTimeout(timer)
  }, [seen, firstKey, setUrlKey])

  // Un clic en un enlace (también los de un panel lateral, que se dibuja fuera de la ficha) marca que se está saliendo.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const target = e.target
      if (target instanceof Element && target.closest('a[href]')) {
        leavingUntil.current = performance.now() + LEAVING_MS
      }
    }
    document.addEventListener('click', onClick, { capture: true })
    return () =>
      document.removeEventListener('click', onClick, { capture: true })
  }, [])

  return (
    <DetailSectionsContext.Provider value={api}>
      {/* `--detail-stack`: dónde termina lo que queda fijo arriba (la barra del CRM y, en pantallas altas, la cabecera). */}
      <div
        ref={rootRef}
        className="@container space-y-4 [--detail-stack:4rem] lg:[--detail-stack:calc(5rem+var(--detail-header-h))]"
        style={
          {
            '--detail-header-h': '0px',
            '--detail-strip-h': '0px',
          } as React.CSSProperties
        }
      >
        {/* Fija sólo en pantallas altas: en un teléfono una cabecera de tres líneas fija se come la pantalla. La franja de
            arriba (`before:`, con el fondo de la página y detrás de la tarjeta) tapa lo que sube entre la barra del CRM y la
            cabecera, también tras sus esquinas redondeadas. */}
        <div className="relative z-20 lg:sticky lg:top-20 lg:before:absolute lg:before:inset-x-0 lg:before:-top-4 lg:before:bottom-1/2 lg:before:bg-(--color-section-bg)">
          <div
            ref={headerRef}
            data-testid="detail-header"
            className="card relative px-4 py-4 backdrop-blur"
          >
            {header}
          </div>
        </div>

        {notices}

        <div className="flex flex-col gap-4 @2xl:grid @2xl:grid-cols-[minmax(0,1fr)_minmax(0,19rem)] @2xl:grid-rows-[auto_1fr] @2xl:items-start @4xl:grid-cols-[minmax(0,13rem)_minmax(0,1fr)_minmax(0,17rem)] @4xl:grid-rows-1">
          {/* En tres columnas, las de los lados quedan a la vista al bajar; si no caben en la ventana, con su propio scroll. */}
          <div
            className={cn(
              'order-1 min-w-0 @2xl:col-start-2 @2xl:row-start-1 @4xl:col-start-1',
              SIDE_COLUMN,
            )}
          >
            {media}
          </div>

          {/* `contents` en una columna: summary y aside se reparten alrededor de las secciones. Desde dos columnas es una caja. */}
          <div
            data-testid="detail-side-column"
            className={cn(
              'contents @2xl:col-start-2 @2xl:row-start-2 @2xl:flex @2xl:min-w-0 @2xl:flex-col @2xl:gap-4 @4xl:col-start-3 @4xl:row-start-1',
              SIDE_COLUMN,
            )}
          >
            <div className="order-2 min-w-0">{summary}</div>
            {aside != null && (
              <div className="order-4 min-w-0 space-y-4 empty:hidden">
                {aside}
              </div>
            )}
          </div>

          <div className="order-3 min-w-0 space-y-4 @2xl:col-start-1 @2xl:row-span-2 @2xl:row-start-1 @4xl:col-start-2 @4xl:row-span-1">
            {/* Pegada a lo fijo de arriba, sin hueco, y opaca: nada del contenido se ve pasar por encima ni por debajo. */}
            <div
              ref={stripBoxRef}
              className="sticky top-(--detail-stack) z-10 -mx-1 bg-(--color-section-bg) px-1 pt-1 lg:pt-0"
            >
              <DetailSectionStrip
                ref={stripRef}
                sections={sections}
                active={active}
                ariaLabel={ariaLabel}
                onSelect={goTo}
              />
            </div>
            {sections.map((s) => (
              <section
                key={s.key}
                id={sectionDomId(s.key)}
                aria-labelledby={`${sectionDomId(s.key)}-title`}
                className="card scroll-mt-[calc(var(--detail-stack)+var(--detail-strip-h)+0.5rem)] p-4"
              >
                <h2
                  id={`${sectionDomId(s.key)}-title`}
                  className="mb-3 flex items-center gap-2 text-sm font-semibold"
                >
                  <span className="text-(--color-copper)">{s.icon}</span>
                  {s.label}
                </h2>
                {s.lazy ? <LazyMount>{s.content}</LazyMount> : s.content}
              </section>
            ))}
          </div>
        </div>
      </div>
    </DetailSectionsContext.Provider>
  )
}
