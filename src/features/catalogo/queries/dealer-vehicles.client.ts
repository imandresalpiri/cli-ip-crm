import { createClient } from '@/lib/supabase/client'
import {
  DEALER_VEHICLE_MAX_IMAGES,
  DEALER_VEHICLES_MAX_PAGE,
  DEALER_VEHICLES_PAGE_SIZE,
} from '@/features/catalogo/lib/dealer-vehicle-limits'
import type { DealerFilterRpcArgs } from '@/features/catalogo/lib/dealer-filters'
import type { VehicleType } from '@/features/cotizaciones/usa/types'
import type {
  DealerStatus,
  DealerVehicleDetail,
  DealerVehicleRow,
} from '@/features/catalogo/types'

/**
 * Una página de fichas dealer desde el navegador, por la RPC `search_dealer_vehicles`
 * (la de D1: una sola forma de leer, también la que usará el drawer del cotizador).
 *
 * **Un solo pedido por página**: la portada viaja dentro de la RPC y no hay conteo
 * exacto para mostrar un número. Se pide `limit + 1` para saber si hay otra página
 * (la fila de más no se dibuja). El cursor es el `created_at` **como texto**, tal
 * cual lo devolvió la fila anterior: un `Date` pierde los microsegundos y la página
 * siguiente repetiría o saltaría filas.
 *
 * `p_type` viaja **sólo cuando hay un tipo**, y los filtros de ficha (`p_brands` …
 * `p_colors`, D6) sólo los que tienen valor (`dealerFiltersToRpcArgs`): sin filtros el
 * pedido es el de siempre (el del drawer del cotizador, que no los pasa) y funciona
 * contra una base sin esas migraciones (`20261105135000`, `20261105138000`).
 *
 * Un error **se lanza**: la pantalla lo muestra con «Reintentar» y no lo toma por
 * «no hay fichas».
 */
export async function fetchDealerVehiclesPage({
  q,
  status = 'active',
  type,
  filters,
  after,
  limit = DEALER_VEHICLES_PAGE_SIZE,
}: {
  q?: string | undefined
  status?: DealerStatus | undefined
  /** Sólo las fichas de este tipo (`p_type`); sin él, todas. Se manda sólo si hay tipo. */
  type?: VehicleType | null | undefined
  /** Los filtros de ficha, ya como args de la RPC (`dealerFiltersToRpcArgs`: sólo los que tienen valor). */
  filters?: DealerFilterRpcArgs | null | undefined
  after?: Pick<DealerVehicleRow, 'created_at' | 'id'> | null | undefined
  /** Cuántas fichas se quieren (sin la de más). */
  limit?: number | undefined
}): Promise<DealerVehicleRow[]> {
  // +1 para saber si hay más; la RPC corta en `DEALER_VEHICLES_MAX_PAGE`.
  const asked = Math.min(Math.max(1, limit) + 1, DEALER_VEHICLES_MAX_PAGE)
  const supabase = createClient()
  const term = q?.trim()
  const { data, error } = await supabase.rpc('search_dealer_vehicles', {
    ...(term ? { p_q: term } : {}),
    p_status: status,
    ...(type ? { p_type: type } : {}),
    ...(filters ?? {}),
    ...(after
      ? { p_after_created_at: after.created_at, p_after_id: after.id }
      : {}),
    p_limit: asked,
  })
  if (error) {
    throw new Error(error.message)
  }
  return (data ?? []) as DealerVehicleRow[]
}

/**
 * Una ficha por id desde el navegador, como una fila de la lista (con su portada):
 * el cotizador la lee al montar con un vínculo, sólo para dibujar el botón. **Un solo
 * pedido** (la portada viaja embebida, acotada a una foto).
 *
 * `null` = no existe o la RLS no la deja ver (el «Vehículo no disponible»). Un error de
 * lectura **se lanza**: «no hay» y «no se pudo leer» no son lo mismo (`escala.md` §2).
 * Lee la ficha **archivada** igual que una activa: el vínculo de una cotización no
 * depende de que la ficha siga ofrecida para elegir.
 */
export async function fetchDealerVehicleById(
  id: string,
): Promise<DealerVehicleRow | null> {
  const supabase = createClient()
  const { data, error } = await supabase
    .from('dealer_vehicles')
    .select(
      'id, title, brand, model, year, vehicle_type, dealer_price_new_usd, dealer_price_used_usd, dealer_price_at, dealer_name, is_active, created_at, images:dealer_vehicle_images(url, sort_order)',
    )
    .eq('id', id)
    .order('sort_order', { referencedTable: 'dealer_vehicle_images' })
    .limit(1, { referencedTable: 'dealer_vehicle_images' })
    .maybeSingle()
  if (error) {
    throw new Error(error.message)
  }
  if (!data) {
    return null
  }
  const { images, ...row } = data
  return { ...row, cover_url: images[0]?.url ?? null }
}

/**
 * La ficha entera con todas sus fotos en orden, para el detalle del drawer del
 * cotizador y para abrir el editor desde el ✎. Las fotos tienen la cota escrita
 * (`DEALER_VEHICLE_MAX_IMAGES`, el trigger de la base): el `.limit` es esa misma cota.
 * `null` = no existe; un error se lanza.
 */
export async function fetchDealerVehicleDetail(
  id: string,
): Promise<DealerVehicleDetail | null> {
  const supabase = createClient()
  const { data, error } = await supabase
    .from('dealer_vehicles')
    .select(
      '*, creator:profiles!dealer_vehicles_created_by_fkey(full_name), images:dealer_vehicle_images(id, url, sort_order)',
    )
    .eq('id', id)
    .order('sort_order', { referencedTable: 'dealer_vehicle_images' })
    .limit(DEALER_VEHICLE_MAX_IMAGES, {
      referencedTable: 'dealer_vehicle_images',
    })
    .maybeSingle()
  if (error) {
    throw new Error(error.message)
  }
  if (!data) {
    return null
  }
  const { creator, images, ...vehicle } = data
  return {
    vehicle,
    images: [...images].sort((a, b) => a.sort_order - b.sort_order),
    creatorName: creator?.full_name ?? null,
  }
}

/** Cuántas fichas entran en un pedido de fotos sin pasar las 1000 filas de PostgREST. */
const PHOTOS_IDS_PER_REQUEST = Math.floor(1000 / DEALER_VEHICLE_MAX_IMAGES)

/**
 * Las fotos, en orden, de las fichas ya cargadas en la lista (la RPC sólo trae la portada). **Un pedido por tanda de
 * fichas**, nunca uno por tarjeta; acotado a esos ids y, con la cota de fotos por ficha, sin truncarse. Devuelve sólo las
 * fichas que tienen fotos. Un error se lanza.
 */
export async function fetchDealerVehiclePhotos(
  ids: readonly string[],
): Promise<Map<string, string[]>> {
  const supabase = createClient()
  const photos = new Map<string, string[]>()
  for (let from = 0; from < ids.length; from += PHOTOS_IDS_PER_REQUEST) {
    const { data, error } = await supabase
      .from('dealer_vehicle_images')
      .select('dealer_vehicle_id, url')
      .in('dealer_vehicle_id', ids.slice(from, from + PHOTOS_IDS_PER_REQUEST))
      .order('dealer_vehicle_id')
      .order('sort_order')
      .order('id')
    if (error) {
      throw new Error(error.message)
    }
    for (const { dealer_vehicle_id, url } of data) {
      const list = photos.get(dealer_vehicle_id)
      if (list) {
        list.push(url)
      } else {
        photos.set(dealer_vehicle_id, [url])
      }
    }
  }
  return photos
}
