'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { Menu } from 'lucide-react'
import { cn } from '@/lib/utils'

export interface DetailMenuItem {
  key: string
  label: string
  icon?: React.ReactNode
  /** `danger` pinta la acción destructiva (Eliminar) en rojo. */
  tone?: 'default' | 'danger'
  onSelect: () => void
}

/**
 * Un botón que abre una lista corta de acciones (el ☰ de la cabecera de un detalle, o un «+» con `icon`). Cada página decide qué items lleva (y para quién); sin items
 * no dibuja nada. Cierra con Escape, con un clic afuera y al elegir.
 */
export function DetailMenu({
  items,
  label = 'Más acciones',
  icon = <Menu size={16} />,
}: {
  items: DetailMenuItem[]
  label?: string
  /** Lo que se dibuja en el botón: el ☰ por defecto, un «+» en «Agregar». */
  icon?: React.ReactNode
}) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const menuId = useId()

  useEffect(() => {
    if (!open) {
      return
    }
    function onPointerDown(e: PointerEvent) {
      if (!rootRef.current?.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setOpen(false)
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  if (items.length === 0) {
    return null
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        className="btn btn-ghost btn-sm"
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((v) => !v)}
      >
        {icon}
      </button>
      {open && (
        <div
          id={menuId}
          role="menu"
          className="card absolute right-0 top-full z-30 mt-1 min-w-40 overflow-hidden p-1 shadow-lg"
        >
          {items.map((item) => (
            <button
              key={item.key}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false)
                item.onSelect()
              }}
              className={cn(
                'flex w-full items-center gap-2 rounded px-3 py-2 text-left text-sm hover:bg-(--color-surface-2)',
                item.tone === 'danger' && 'text-(--color-rust)',
              )}
            >
              {item.icon}
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
