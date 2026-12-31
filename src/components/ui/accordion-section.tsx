'use client'

import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { cn } from '@/lib/utils'

/**
 * Sección colapsable genérica (detalles secundarios, consultados a veces). `size="sm"` es la variante compacta, para una
 * columna angosta o un acordeón dentro de otra tarjeta (los grupos del Resumen y los bloques de la derecha de una ficha).
 * Lo abierto o cerrado no se guarda; el `summary` lleva `aria-expanded` al día con el `<details>`.
 */
export function AccordionSection({
  title,
  icon,
  meta,
  defaultOpen = false,
  size = 'md',
  children,
}: {
  title: string
  icon?: React.ReactNode
  /** Contenido corto a la derecha del título, antes del chevron (ej. "3/3"). */
  meta?: React.ReactNode
  defaultOpen?: boolean
  size?: 'md' | 'sm'
  children: React.ReactNode
}) {
  const [open, setOpen] = useState(defaultOpen)
  const sm = size === 'sm'
  return (
    <details
      open={open}
      onToggle={(e) => setOpen(e.currentTarget.open)}
      className="card group overflow-hidden p-0 [&[open]>summary]:border-b [&[open]>summary]:border-(--color-line)"
    >
      <summary
        aria-expanded={open}
        className={cn(
          'flex cursor-pointer list-none items-center gap-2 font-semibold select-none',
          sm ? 'px-4 py-3 text-sm' : 'px-5 py-4',
        )}
      >
        {icon}
        {title}
        {meta && (
          <span className="ml-auto text-xs font-normal text-(--color-ink-faint)">
            {meta}
          </span>
        )}
        <ChevronDown
          size={14}
          className={cn(
            'shrink-0 text-(--color-ink-faint) transition-transform group-open:rotate-180',
            meta ? 'ml-2' : 'ml-auto',
          )}
        />
      </summary>
      <div className={sm ? 'px-4 pb-4 pt-3' : 'px-5 pb-5 pt-4'}>{children}</div>
    </details>
  )
}
