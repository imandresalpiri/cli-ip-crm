import { MapPin } from 'lucide-react'

/**
 * La cabecera de un detalle de vehículo: quién es (origen, estado en la web, nombre, identificadores) y lo que se hace de
 * una vez (cotizar, cambiar el estado, el menú). Sólo coloca: cada página llena los huecos.
 *
 * Los identificadores y la ubicación viven sólo acá; ninguna sección los repite.
 */
export function DetailHeader({
  origin,
  webStatus,
  badges,
  title,
  identifiers,
  location,
  actions,
}: {
  origin: React.ReactNode
  /** «En la web» / «Fuera de la web»; vacío cuando quien mira no lo ve. */
  webStatus?: React.ReactNode
  /** Lo que el origen agrega a la fila de arriba: categoría, tipo, «Inactivo», «Archivada». */
  badges?: React.ReactNode
  title: string
  /** Pares ya redactados, p. ej. `VIN: …`, `Lote: …`. Los vacíos no se pasan. */
  identifiers: string[]
  location?: string | null | undefined
  /** Cotizar, estado (sólo USA) y menú, en ese orden. */
  actions: React.ReactNode
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
      <div className="min-w-0 flex-1 basis-64">
        <div className="mb-1.5 flex flex-wrap items-center gap-2">
          {origin}
          {webStatus}
          {badges}
        </div>
        <h1
          className="truncate text-xl font-bold leading-tight sm:text-2xl"
          title={title}
        >
          {title}
        </h1>
        {identifiers.length > 0 && (
          <p className="mt-1 break-words text-sm text-(--color-ink-soft)">
            {identifiers.join(' · ')}
          </p>
        )}
      </div>
      <div className="flex min-w-0 flex-col items-start gap-2 sm:items-end">
        <div className="flex flex-wrap items-center gap-2 sm:justify-end">
          {actions}
        </div>
        {location && (
          <p className="flex max-w-full items-center gap-1 text-sm text-(--color-ink-soft)">
            <MapPin size={13} className="shrink-0" />
            <span className="truncate" title={location}>
              Ubicación: {location}
            </span>
          </p>
        )}
      </div>
    </div>
  )
}
