'use client'

import { useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { Drawer } from '@/components/ui/drawer'

/**
 * Un enlace que abre un panel lateral en la misma página, con `children` adentro. Para lo que antes era una sección apretada
 * de la barra lateral y ahora se consulta (y se edita) a pedido, sin salir de la ficha.
 *
 * `children` es lo que la página ya trae renderizado: abrir el panel no pide nada más. Se monta sólo mientras está abierto.
 */
export function SidePanelLink({
  label,
  title,
  icon,
  children,
}: {
  /** Texto del enlace: «Ver transporte». */
  label: string
  /** Título del panel; por defecto, el mismo texto. */
  title?: string
  icon?: React.ReactNode
  children: React.ReactNode
}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-sm font-medium hover:bg-(--color-surface-2)"
      >
        {icon}
        <span className="min-w-0 flex-1 truncate">{label}</span>
        <ChevronRight size={14} className="shrink-0 text-(--color-ink-faint)" />
      </button>
      <Drawer
        open={open}
        onClose={() => setOpen(false)}
        title={title ?? label}
        size="lg"
      >
        {children}
      </Drawer>
    </>
  )
}
