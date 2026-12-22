import {
  auctionBoliviaTime,
  BOLIVIA_TZ,
  formatAuctionInstant,
} from '@/lib/dates'
import { fmtUsd } from '@/lib/utils'
import { usaWebAuctionCutoff } from '@/features/vehiculos/lib/auction-state'
import type {
  WebVisibility,
  WebVisibilityNote,
} from '@/components/ui/publish-to-web/types'

/**
 * Espejo en TypeScript del `WHERE` de `web.vehiculos_usa`:
 *
 * ```sql
 * FROM vehicles v JOIN vehicle_states s ON s.id = v.current_state_id
 * WHERE v.is_public AND v.deleted_at IS NULL
 *   AND s.is_public_listing AND s.is_active
 *   AND (SELECT show_usa FROM web_settings WHERE id = 1)
 *   -- 20261222120000: fuera de logística, sólo con la subasta abierta.
 *   AND (s.is_logistics_phase
 *        OR COALESCE(v.auction_end_at, v.auction_end_utc,
 *                    ((v.auction_date + 1)::timestamp AT TIME ZONE 'America/La_Paz')) > now())
 * ```
 *
 * (La vista escribe la última condición como dos ramas disjuntas de un
 * `UNION ALL` para poder usar el índice parcial; el resultado es éste.)
 *
 * Lo importante de USA, y la razón por la que esto existe: **un vehículo no se
 * publica porque su fase sea vitrina, ni porque esté marcado público. Hacen
 * falta las dos cosas**, y son dos pantallas distintas —la ficha del vehículo
 * y `/configuracion/flujos`—, así que quien marca una no ve la otra. Sin este
 * cálculo, marcar `is_public` en un vehículo cuya fase no es vitrina no
 * produce ningún efecto ni ningún mensaje.
 *
 * El `JOIN` (no `LEFT JOIN`) es lo que convierte «sin fase asignada» en
 * «invisible», y por eso `state: null` es un bloqueo y no un detalle. Sin fase
 * tampoco se sabe si la fecha cuenta, así que ese vehículo muestra sólo
 * `no-state`. Con fase, si no es de logística, la subasta cerrada o sin fecha
 * suma su motivo a los de la fase (se listan todos).
 *
 * `now` llega por parámetro desde el Server Component, para que el HTML del
 * servidor y la hidratación digan lo mismo; `now()` de la vista es el de cada
 * consulta, así que en el borde exacto del cierre pueden diferir un instante.
 *
 * Puro: sin I/O y sin React. Si la vista cambia su `WHERE`, este archivo
 * cambia con ella — el recordatorio vive en el test de al lado.
 */
export function usaWebVisibility({
  isPublic,
  deletedAt,
  state,
  publicPriceUsd,
  imageCount,
  showcaseOn,
  auction,
  now,
}: {
  isPublic: boolean
  deletedAt: string | null
  /** La fase actual ya resuelta, o `null` si el vehículo no tiene ninguna. */
  state: {
    name: string
    isPublicListing: boolean
    isActive: boolean
    isLogisticsPhase: boolean
  } | null
  publicPriceUsd: number | null
  imageCount: number
  showcaseOn: boolean
  /** `auction_end_at`, `auction_end_utc` y `auction_date` del vehículo. */
  auction: { endAt: string | null; endUtc: string | null; date: string | null }
  /** El «ahora» en epoch ms, calculado en el servidor. */
  now: number
}): WebVisibility {
  const blockers: WebVisibilityNote[] = []

  if (deletedAt != null) {
    blockers.push({
      key: 'deleted',
      label: 'El vehículo está borrado: la vista pública lo excluye siempre.',
    })
  }

  if (state == null) {
    blockers.push({
      key: 'no-state',
      label:
        'No tiene fase asignada, y la vista de USA cruza contra la fase actual: sin fase no aparece, esté publicado o no.',
    })
  } else if (!state.isActive) {
    blockers.push({
      key: 'state-retired',
      label: `Su fase «${state.name}» está jubilada, y la vista de USA sólo cruza contra fases activas.`,
    })
  } else if (!state.isPublicListing) {
    blockers.push({
      key: 'state-not-listing',
      label: `Su fase «${state.name}» no es vitrina. Se marca fase por fase en Configuración → El camino del vehículo; publicar el vehículo por sí solo no alcanza.`,
    })
  }

  if (state != null && !state.isLogisticsPhase) {
    const cutoff = usaWebAuctionCutoff(auction)
    if (cutoff == null) {
      blockers.push({
        key: 'no-auction-date',
        label: 'No tiene fecha de cierre de subasta.',
      })
    } else if (cutoff.ms <= now) {
      blockers.push({
        key: 'auction-closed',
        label:
          cutoff.kind === 'instant'
            ? `La subasta cerró el ${auctionBoliviaTime(cutoff.iso, 'long') ?? formatAuctionInstant(cutoff.iso, BOLIVIA_TZ)} (hora de Bolivia).`
            : `La subasta cerró el ${formatAuctionInstant(cutoff.date, BOLIVIA_TZ)}.`,
      })
    }
  }

  if (!showcaseOn) {
    blockers.push({
      key: 'showcase',
      label:
        'La vitrina de USA está apagada en Configuración → Sitio web, así que publicar acá no cambia nada visible.',
    })
  }

  const warnings: WebVisibilityNote[] = []
  if (imageCount === 0) {
    warnings.push({
      key: 'no-photos',
      label:
        'Sin fotos: el visitante ve la ficha con el recuadro de imagen vacío.',
    })
  }
  if (publicPriceUsd == null) {
    warnings.push({
      key: 'no-price',
      label:
        'Sin precio público: el visitante ve «Consultar precio». El sitio sigue mostrando la compra inmediata y el valor de mercado del lote si están cargados.',
    })
  }

  return {
    published: isPublic,
    visible: isPublic && blockers.length === 0,
    blockers,
    warnings,
    publicPrice:
      publicPriceUsd != null ? fmtUsd(publicPriceUsd) : 'Consultar precio',
  }
}
