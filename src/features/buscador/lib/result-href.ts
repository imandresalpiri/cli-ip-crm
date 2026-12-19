/**
 * Ninguna fila del buscador global trae `url`/`href` — se construyen acá, por
 * `id`, nunca con el término de búsqueda (el término no puede tocar la URL
 * bajo ninguna circunstancia).
 */

export function leadHref(id: string): string {
  return `/leads/${id}`
}

export function vehicleHref(id: string): string {
  return `/vehiculos/usa/${id}`
}

export function catalogChinaHref(id: string): string {
  return `/vehiculos/china/${id}`
}

export function catalogOfficeHref(id: string): string {
  return `/vehiculos/oficina/${id}`
}

export function catalogDealerHref(id: string): string {
  return `/vehiculos/dealer/${id}`
}
