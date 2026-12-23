'use client'

import { useDetailSections } from './detail-sections-context'

/**
 * Envuelve algo (un badge, un texto) para que lleve a una sección del detalle. Si la sección no existe en esta página, o está
 * fuera de un `DetailShell`, deja el contenido tal cual, sin botón.
 */
export function SectionLink({
  sectionKey,
  label,
  children,
}: {
  sectionKey: string
  /** Qué hace el clic, para el lector de pantalla y el tooltip. */
  label: string
  children: React.ReactNode
}) {
  const sections = useDetailSections()
  if (!sections?.has(sectionKey)) {
    return <>{children}</>
  }
  return (
    <button
      type="button"
      onClick={() => sections.goTo(sectionKey)}
      aria-label={label}
      title={label}
      className="rounded-full transition-opacity hover:opacity-80"
    >
      {children}
    </button>
  )
}
