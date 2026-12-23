'use client'

import { useEffect, useRef, useState } from 'react'

/**
 * Monta a sus hijos la primera vez que su lugar se acerca a la vista, y ya no los desmonta. Hasta entonces deja un hueco de
 * `minHeight` para que la página no salte al llegar. Sin `IntersectionObserver` (un navegador sin él) monta de una.
 */
export function LazyMount({
  children,
  rootMargin = '600px 0px',
  minHeight = '8rem',
}: {
  children: React.ReactNode
  rootMargin?: string
  minHeight?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [shown, setShown] = useState(false)

  useEffect(() => {
    const el = ref.current
    if (shown || !el) {
      return
    }
    if (typeof IntersectionObserver === 'undefined') {
      const t = setTimeout(() => setShown(true), 0)
      return () => clearTimeout(t)
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setShown(true)
          io.disconnect()
        }
      },
      { rootMargin },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [shown, rootMargin])

  if (shown) {
    return <>{children}</>
  }
  return <div ref={ref} style={{ minHeight }} aria-hidden />
}
