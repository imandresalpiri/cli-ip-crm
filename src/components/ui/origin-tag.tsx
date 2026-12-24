import { IMPORT_SOURCE_BADGE, IMPORT_SOURCE_LABEL } from '@/lib/import-source'
import type { ImportSource } from '@/types/database'

/**
 * Tag de origen (USA/China/Oficina), mismo tratamiento visual que ya usa la
 * card de cotización — para que un vehículo se identifique de un vistazo sin
 * tener que abrir ninguna tab del drawer.
 *
 * `onImage`: sobre una foto (la tarjeta de un listado). Va con fondo oscuro y texto blanco, legible sobre cualquier
 * foto, y sin captar el clic (la foto de abajo abre el visor).
 */
export function OriginTag({
  source,
  onImage = false,
}: {
  source: ImportSource
  onImage?: boolean
}) {
  const label = IMPORT_SOURCE_LABEL[source] ?? source
  if (onImage) {
    return (
      <span
        data-testid="origin-tag"
        className="pointer-events-none rounded bg-black/65 px-2 py-0.5 text-[0.65rem] font-semibold text-white"
      >
        {label}
      </span>
    )
  }
  return (
    <span className={`text-[11px] ${IMPORT_SOURCE_BADGE[source] ?? 'badge'}`}>
      {label}
    </span>
  )
}
