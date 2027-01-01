'use client'

import Link from 'next/link'
import { useState, type ComponentProps } from 'react'

type IntentLinkProps = Omit<
  ComponentProps<typeof Link>,
  'href' | 'prefetch'
> & { href: string }

/**
 * El enlace de menús y listados: `next/link` que no precarga hasta que hay intención (mouse encima, foco o
 * toque). Con el `Link` de siempre, abrir una pantalla ejecuta en el servidor cada ruta enlazada que se ve.
 * Es el patrón «Hover-triggered prefetch» de la guía de prefetching de Next. Los manejadores que lleguen se
 * llaman igual (`CollapsedTooltip` pasa los suyos).
 */
export function IntentLink({
  href,
  onMouseEnter,
  onFocus,
  onTouchStart,
  ...props
}: IntentLinkProps) {
  // Se recuerda el destino, no un sí o no: si el enlace cambia de `href` (la página siguiente de un
  // listado), el nuevo destino espera su propia intención.
  const [intentHref, setIntentHref] = useState<string | null>(null)

  return (
    <Link
      {...props}
      href={href}
      prefetch={intentHref === href ? null : false}
      onMouseEnter={(event) => {
        setIntentHref(href)
        onMouseEnter?.(event)
      }}
      onFocus={(event) => {
        setIntentHref(href)
        onFocus?.(event)
      }}
      onTouchStart={(event) => {
        setIntentHref(href)
        onTouchStart?.(event)
      }}
    />
  )
}
