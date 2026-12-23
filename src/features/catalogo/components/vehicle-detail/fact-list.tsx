/** Una lista corta de «rótulo … valor» (fechas, categoría). El valor puede ser un enlace. Sin filas no dibuja nada. */
export function FactList({ rows }: { rows: [string, React.ReactNode][] }) {
  if (rows.length === 0) {
    return null
  }
  return (
    <dl className="divide-y divide-(--color-line)">
      {rows.map(([label, value]) => (
        <div
          key={label}
          className="flex items-baseline justify-between gap-3 py-1.5 text-sm"
        >
          <dt className="text-(--color-ink-faint)">{label}</dt>
          <dd className="min-w-0 break-words text-right font-medium">
            {value}
          </dd>
        </div>
      ))}
    </dl>
  )
}
