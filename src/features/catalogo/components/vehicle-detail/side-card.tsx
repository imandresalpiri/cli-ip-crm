/** Una tarjeta de la columna 3 con su título: Venta, Reserva, Origen, Interno. */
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
    <section className="card p-4" aria-label={title}>
      <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold">
        {icon}
        {title}
      </h2>
      {children}
    </section>
  )
}
