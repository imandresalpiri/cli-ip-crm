import { cn } from '@/lib/utils'
import type { DetailSectionItem } from './types'

/**
 * La tira de la columna central: un botón por sección. No es una tira de pestañas (no oculta nada): lleva a la sección y marca
 * la que se está viendo con `aria-current`. Se desplaza de lado dentro de su propio contenedor cuando no caben.
 */
export function DetailSectionStrip({
  ref,
  sections,
  active,
  ariaLabel,
  onSelect,
}: {
  ref?: React.Ref<HTMLElement>
  sections: DetailSectionItem[]
  active: string | undefined
  ariaLabel: string
  onSelect: (key: string) => void
}) {
  return (
    // `w-0 min-w-full`: ocupa el ancho de su columna sin aportar el de todos sus botones (ver `DetailTabs`).
    <nav
      ref={ref}
      aria-label={ariaLabel}
      className="flex w-0 min-w-full gap-1 overflow-x-auto border-b border-(--color-line)"
    >
      {sections.map((s) => {
        const isActive = s.key === active
        return (
          <button
            key={s.key}
            type="button"
            data-section-key={s.key}
            aria-current={isActive ? 'true' : undefined}
            onClick={() => onSelect(s.key)}
            className={cn(
              'flex flex-1 shrink-0 items-center justify-center gap-1.5 border-b-2 px-2.5 py-2.5 text-sm font-medium whitespace-nowrap transition-colors',
              isActive
                ? 'border-(--color-copper) text-(--color-ink)'
                : 'border-transparent text-(--color-ink-faint) hover:text-(--color-ink-soft)',
            )}
          >
            {/* En tres columnas el medio es angosto: sin ícono caben las cuatro secciones. */}
            <span className="inline-flex @4xl:hidden">{s.icon}</span>
            {s.label}
          </button>
        )
      })}
    </nav>
  )
}
