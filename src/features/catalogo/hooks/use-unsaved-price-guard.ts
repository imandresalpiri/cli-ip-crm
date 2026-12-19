'use client'

import { useEffect, useRef, useState } from 'react'
import { useConfirm } from '@/components/ui/use-confirm'

/**
 * El enlace a OTRA pantalla que este click va a seguir en esta misma pestaña, o `null`: con un modificador o
 * el botón del medio se abre aparte y acá no se pierde nada.
 */
function leavingAnchor(e: MouseEvent): HTMLAnchorElement | null {
  if (
    e.defaultPrevented ||
    e.button !== 0 ||
    e.metaKey ||
    e.ctrlKey ||
    e.shiftKey ||
    e.altKey ||
    !(e.target instanceof Element)
  ) {
    return null
  }
  const anchor = e.target.closest<HTMLAnchorElement>('a[href]')
  if (
    !anchor ||
    (anchor.target && anchor.target !== '_self') ||
    anchor.hasAttribute('download')
  ) {
    return null
  }
  const url = new URL(anchor.href)
  return url.origin === window.location.origin &&
    url.pathname !== window.location.pathname
    ? anchor
    : null
}

/**
 * Avisa antes de irse de una ficha con el precio sin guardar: al recargar o cerrar la pestaña, con el aviso
 * del navegador; al seguir un enlace a otra pantalla, con la confirmación de la app. Confirmar repite el mismo
 * click, así que el enlace hace lo suyo (el «Volver» de la ficha incluido).
 *
 * No cubre el «Atrás» del navegador ni un `router.push` por código: el App Router no deja frenarlos.
 */
export function useUnsavedPriceGuard() {
  const [dirty, setDirty] = useState(false)
  const { confirm, dialog } = useConfirm()
  const leavingRef = useRef(false)

  useEffect(() => {
    if (!dirty) {
      return
    }
    function onBeforeUnload(e: BeforeUnloadEvent) {
      e.preventDefault()
    }
    // En `window` y en captura: se adelanta a los `onClick` de React, que es donde navega `Link`.
    function onClick(e: MouseEvent) {
      const anchor = leavingRef.current ? null : leavingAnchor(e)
      if (!anchor) {
        return
      }
      e.preventDefault()
      e.stopPropagation()
      void confirm('Tenés cambios sin guardar en el precio. ¿Descartarlos?', {
        title: 'Cambios sin guardar',
        confirmLabel: 'Descartar',
      }).then((ok) => {
        if (ok) {
          leavingRef.current = true
          anchor.click()
          leavingRef.current = false
        }
      })
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    window.addEventListener('click', onClick, true)
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload)
      window.removeEventListener('click', onClick, true)
    }
  }, [dirty, confirm])

  return { onDirtyChange: setDirty, dialog }
}
