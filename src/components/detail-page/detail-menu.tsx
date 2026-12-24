'use client'

import { useEffect, useId, useRef, useState } from 'react'
import Link from 'next/link'
import { createPortal } from 'react-dom'
import { Menu } from 'lucide-react'
import { cn } from '@/lib/utils'

export interface DetailMenuItem {
  key: string
  label: string
  icon?: React.ReactNode
  /** `danger` pinta la acción destructiva (Eliminar) en rojo. */
  tone?: 'default' | 'danger'
  /** Lo que hace al elegirlo. Un ítem con `href` no lo necesita: es un enlace de verdad (Ctrl/Cmd+clic lo abre aparte). */
  onSelect?: () => void
  href?: string
  /** La acción principal del menú: destacada. */
  primary?: boolean
  /** Con motivo, el ítem se ve deshabilitado y el motivo queda debajo (no un botón muerto sin explicación). */
  disabledReason?: string
  /** Una raya antes de este ítem (las acciones destructivas van separadas). */
  separatorBefore?: boolean
}

const ITEM_CLASS =
  'flex w-full items-center gap-2 rounded px-3 py-2 text-left text-sm outline-none hover:bg-(--color-surface-2) focus-visible:bg-(--color-surface-2) focus-visible:ring-2 focus-visible:ring-(--color-copper) focus-visible:ring-inset'

/** Alto aproximado de un ítem: para decidir si el menú abre hacia arriba cuando abajo no cabe. */
const ITEM_HEIGHT_PX = 40

/**
 * Un botón que abre una lista corta de acciones (el ☰ de la cabecera de un detalle, o un «+» con `icon`). Cada página decide qué items lleva (y para quien); sin items
 * no dibuja nada. Cierra con Escape, con un clic afuera y al elegir. Con teclado: al abrir enfoca el primer ítem, ↑ ↓ Inicio y Fin
 * se mueven, Escape devuelve el foco al botón.
 *
 * `portal`: el panel se dibuja en el `body`, con posición fija bajo el botón. Es para el ☰ de una tarjeta de listado, que recorta lo
 * que sobresale (`overflow-hidden`); cierra además al desplazar o cambiar el tamaño de la ventana.
 */
export function DetailMenu({
  items,
  label = 'Más acciones',
  icon = <Menu size={16} />,
  portal = false,
  triggerClassName,
}: {
  items: DetailMenuItem[]
  label?: string
  /** Lo que se dibuja en el botón: el ☰ por defecto, un «+» en «Agregar». */
  icon?: React.ReactNode
  portal?: boolean
  triggerClassName?: string | undefined
}) {
  const [open, setOpen] = useState(false)
  const [coords, setCoords] = useState<{
    top?: number
    bottom?: number
    right: number
  } | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  // Dónde estaba el botón al abrir: el panel es `fixed`, así que sólo se desacomoda si el botón se movió.
  const anchorRef = useRef<{ top: number; left: number } | null>(null)
  const menuId = useId()

  useEffect(() => {
    if (!open) {
      return
    }
    function onPointerDown(e: PointerEvent) {
      const target = e.target as Node
      if (
        !rootRef.current?.contains(target) &&
        !panelRef.current?.contains(target)
      ) {
        setOpen(false)
      }
    }
    // Un `scroll` que llega tarde (el que provocó llevar el botón a la vista, justo antes del clic) no mueve el botón:
    // el menú sólo se cierra si el botón ya no está donde se abrió.
    function onMove() {
      const anchor = anchorRef.current
      const rect = triggerRef.current?.getBoundingClientRect()
      if (
        anchor == null ||
        rect == null ||
        Math.abs(rect.top - anchor.top) > 1 ||
        Math.abs(rect.left - anchor.left) > 1
      ) {
        setOpen(false)
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    if (portal) {
      window.addEventListener('scroll', onMove, true)
      window.addEventListener('resize', onMove)
    }
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('scroll', onMove, true)
      window.removeEventListener('resize', onMove)
    }
  }, [open, portal])

  // Al abrir, el foco va al primer ítem habilitado (el teclado entra al menú).
  useEffect(() => {
    if (open) {
      panelRef.current
        ?.querySelector<HTMLElement>('[role="menuitem"]:not([aria-disabled])')
        ?.focus()
    }
  }, [open])

  if (items.length === 0) {
    return null
  }

  function toggle() {
    if (!open && portal && triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect()
      anchorRef.current = { top: rect.top, left: rect.left }
      const right = Math.max(window.innerWidth - rect.right, 4)
      const needed = items.length * ITEM_HEIGHT_PX + 16
      setCoords(
        rect.bottom + needed > window.innerHeight && rect.top > needed
          ? { bottom: window.innerHeight - rect.top + 4, right }
          : { top: rect.bottom + 4, right },
      )
    }
    setOpen((v) => !v)
  }

  function closeToTrigger() {
    setOpen(false)
    triggerRef.current?.focus()
  }

  function onPanelKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Escape') {
      e.stopPropagation()
      closeToTrigger()
      return
    }
    if (e.key === 'Tab') {
      e.preventDefault()
      closeToTrigger()
      return
    }
    const nodes = Array.from(
      panelRef.current?.querySelectorAll<HTMLElement>(
        '[role="menuitem"]:not([aria-disabled])',
      ) ?? [],
    )
    const at = nodes.indexOf(document.activeElement as HTMLElement)
    let next: number | null = null
    if (e.key === 'ArrowDown') {
      next = (at + 1) % nodes.length
    } else if (e.key === 'ArrowUp') {
      next = (at - 1 + nodes.length) % nodes.length
    } else if (e.key === 'Home') {
      next = 0
    } else if (e.key === 'End') {
      next = nodes.length - 1
    }
    if (next != null) {
      e.preventDefault()
      nodes[next]?.focus()
    }
  }

  const panel = open ? (
    <div
      ref={panelRef}
      id={menuId}
      role="menu"
      aria-label={label}
      onKeyDown={onPanelKeyDown}
      style={
        portal && coords
          ? {
              position: 'fixed',
              right: coords.right,
              ...(coords.top != null ? { top: coords.top } : {}),
              ...(coords.bottom != null ? { bottom: coords.bottom } : {}),
            }
          : undefined
      }
      className={cn(
        'card z-50 min-w-40 overflow-hidden p-1 shadow-lg',
        portal
          ? 'max-w-[min(20rem,calc(100vw-1rem))]'
          : 'absolute right-0 top-full mt-1 z-30',
      )}
    >
      {items.map((item) => {
        const className = cn(
          ITEM_CLASS,
          item.primary &&
            'bg-(--color-copper)/10 font-semibold text-(--color-copper-ink) hover:bg-(--color-copper)/20',
          item.tone === 'danger' && 'text-(--color-rust)',
          item.disabledReason != null && 'cursor-not-allowed opacity-60',
        )
        const content = (
          <>
            {item.icon}
            <span className="flex min-w-0 flex-col">
              <span>{item.label}</span>
              {item.disabledReason != null && (
                <span className="text-xs font-normal leading-snug text-(--color-ink-soft)">
                  {item.disabledReason}
                </span>
              )}
            </span>
          </>
        )
        return (
          <div key={item.key}>
            {item.separatorBefore && (
              <div
                role="separator"
                className="my-1 border-t border-(--color-line)"
              />
            )}
            {item.disabledReason != null ? (
              <button
                type="button"
                role="menuitem"
                aria-disabled="true"
                data-menu-key={item.key}
                className={className}
              >
                {content}
              </button>
            ) : item.href != null ? (
              <Link
                href={item.href}
                prefetch={false}
                role="menuitem"
                data-menu-key={item.key}
                onClick={() => setOpen(false)}
                className={className}
              >
                {content}
              </Link>
            ) : (
              <button
                type="button"
                role="menuitem"
                data-menu-key={item.key}
                onClick={() => {
                  setOpen(false)
                  item.onSelect?.()
                }}
                className={className}
              >
                {content}
              </button>
            )}
          </div>
        )
      })}
    </div>
  ) : null

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        className={cn('btn btn-ghost btn-sm', triggerClassName)}
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={toggle}
      >
        {icon}
      </button>
      {portal && panel ? createPortal(panel, document.body) : panel}
    </div>
  )
}
