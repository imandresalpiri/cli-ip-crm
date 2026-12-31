import { DetailSideBlock } from '@/components/detail-page'

/** Un bloque de la columna 3 con su título (Venta, Reserva, Origen, Interno): un acordeón abierto por defecto. */
export function SideCard({
  title,
  icon,
  children,
}: {
  title: string
  icon: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <DetailSideBlock title={title} icon={icon}>
      {children}
    </DetailSideBlock>
  )
}
