import type { FilterSearchParams } from '@/lib/filter-params'

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Pestaña del drawer (`?ltab=`) → pestaña de la ficha (`?tab=`). */
const TAB_BY_DRAWER_TAB = new Map([
  ['seguimientos', 'actividad'],
  ['cotizaciones', 'cotizaciones'],
])

/**
 * Adónde redirige un enlace viejo `/leads?lead=<id>` (el listado abría el lead
 * en un drawer). `null` si no hay id o no es un uuid: se muestra el listado.
 */
export function legacyLeadHref(sp: FilterSearchParams): string | null {
  const { lead, ltab } = sp
  if (typeof lead !== 'string' || !UUID_RE.test(lead)) {
    return null
  }
  const tab = typeof ltab === 'string' ? TAB_BY_DRAWER_TAB.get(ltab) : undefined
  return tab ? `/leads/${lead}?tab=${tab}` : `/leads/${lead}`
}
