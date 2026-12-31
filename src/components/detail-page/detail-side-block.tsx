import { AccordionSection } from '@/components/ui/accordion-section'

/**
 * Un bloque de la columna de la derecha de una ficha (precio, pagos, vinculados, enlaces…): un acordeón abierto por defecto,
 * con su título siempre a la vista. Lo abierto o cerrado no se guarda. Es una región con nombre (`Pagos`, `Vinculados`).
 */
export function DetailSideBlock({
  title,
  icon,
  meta,
  children,
}: {
  title: string
  icon?: React.ReactNode
  meta?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <section aria-label={title}>
      <AccordionSection
        title={title}
        icon={icon}
        meta={meta}
        size="sm"
        defaultOpen
      >
        {children}
      </AccordionSection>
    </section>
  )
}
