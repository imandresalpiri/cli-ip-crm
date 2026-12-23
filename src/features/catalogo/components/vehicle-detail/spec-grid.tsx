/** Los datos de un vehículo en dos o tres columnas de «rótulo / valor». Sin filas no dibuja nada. */
export function SpecGrid({
  rows,
  wide = false,
}: {
  rows: [string, string][]
  /** Tres columnas desde `sm`, para las fichas con muchos datos. */
  wide?: boolean
}) {
  if (rows.length === 0) {
    return null
  }
  return (
    <dl
      className={`grid grid-cols-2 gap-x-4 gap-y-2 text-sm ${wide ? 'sm:grid-cols-3' : ''}`}
    >
      {rows.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-xs text-(--color-ink-faint)">{label}</dt>
          <dd className="break-words font-medium">{value}</dd>
        </div>
      ))}
    </dl>
  )
}
