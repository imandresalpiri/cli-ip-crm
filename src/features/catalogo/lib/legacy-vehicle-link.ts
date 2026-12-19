import { RETURN_TO_PARAM, withReturnTo } from '@/lib/return-to'
import type { FilterSearchParams } from '@/lib/filter-params'
import type { CatalogOrigin } from '@/features/catalogo/types'

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Los parámetros con los que cada listado abría su drawer. `tabs`: las pestañas que la ficha también tiene. */
const DRAWER: Record<
  CatalogOrigin,
  { id: string; tab: string; tabs: string[]; quote?: string }
> = {
  usa: {
    id: 'vehiculo',
    tab: 'vtab',
    tabs: ['cotizaciones', 'seguimientos'],
    quote: 'vcot',
  },
  china: { id: 'cvid', tab: 'ctab', tabs: ['fotos', 'ficha', 'vitrina'] },
  oficina: { id: 'ovid', tab: 'otab', tabs: ['fotos', 'vitrina'] },
  dealer: {
    id: 'dvid',
    tab: 'dtab',
    tabs: ['fotos', 'cotizaciones'],
    quote: 'dcot',
  },
}

/** Lo que de una URL vieja no es un filtro del listado. */
const NOT_FILTERS = new Set([
  RETURN_TO_PARAM,
  'nuevo',
  ...Object.values(DRAWER).flatMap((d) => [
    d.id,
    d.tab,
    ...(d.quote ? [d.quote] : []),
  ]),
])

/**
 * Adónde redirige un enlace viejo que abría un vehículo en el drawer del listado (`?vehiculo=`, `?cvid=`,
 * `?ovid=`, `?dvid=`). La pestaña se conserva si la ficha la tiene, y los filtros viajan como `returnTo`.
 * `null` si no hay id o no es un uuid (se muestra el listado), y con `?nuevo=1`, que es del alta.
 */
export function legacyVehicleHref(
  origin: CatalogOrigin,
  sp: FilterSearchParams,
): string | null {
  const drawer = DRAWER[origin]
  const id = sp[drawer.id]
  if (typeof id !== 'string' || !UUID_RE.test(id) || sp['nuevo'] === '1') {
    return null
  }

  const query = new URLSearchParams()
  const tab = sp[drawer.tab]
  if (typeof tab === 'string' && drawer.tabs.includes(tab)) {
    query.set('vtab', tab)
    const quote = drawer.quote ? sp[drawer.quote] : undefined
    if (
      drawer.quote &&
      tab === 'cotizaciones' &&
      typeof quote === 'string' &&
      UUID_RE.test(quote)
    ) {
      query.set(drawer.quote, quote)
    }
  }

  const filters = new URLSearchParams()
  for (const [key, value] of Object.entries(sp)) {
    if (typeof value === 'string' && value && !NOT_FILTERS.has(key)) {
      filters.set(key, value)
    }
  }
  const hasFilters = [...filters.keys()].some((key) => key !== 'origen')

  const path = `/vehiculos/${origin}/${id}`
  return withReturnTo(
    query.size > 0 ? `${path}?${query}` : path,
    hasFilters ? `/vehiculos?${filters}` : null,
  )
}
