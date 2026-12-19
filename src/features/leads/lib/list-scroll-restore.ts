const STORAGE_KEY = 'leads-list:return-to'

export interface SavedListPosition {
  leadId: string
  page: number
  filterKey: string
  /** URL del listado (path y query) al salir: a dónde lleva «Leads» desde la ficha. */
  href: string
  /** Distancia de la card al borde superior de la ventana. */
  offsetTop: number
  /** Scroll de la ventana, por si el lead ya no está en el listado al volver. */
  scrollY: number
}

/**
 * Guarda a qué lead volver, cuántos lotes tenía cargados el listado y dónde
 * estaba la card, justo antes de navegar a la ficha. `sessionStorage` puede
 * fallar en navegación privada; restaurar la posición es un extra, así que
 * un fallo acá no debe romper la navegación.
 */
export function saveListPosition(pos: SavedListPosition): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(pos))
  } catch {
    // Restaurar posición es un extra — sin sessionStorage simplemente no se aplica.
  }
}

/** Olvida la posición: se sale a una ficha desde otra pantalla que el listado. */
export function clearListPosition(): void {
  try {
    sessionStorage.removeItem(STORAGE_KEY)
  } catch {
    // Ídem `saveListPosition`.
  }
}

function readListPosition(): SavedListPosition | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY)
    return raw ? (JSON.parse(raw) as SavedListPosition) : null
  } catch {
    return null
  }
}

/** La URL del listado del que se salió, sin consumir la posición guardada. */
export function peekListHref(): string | null {
  return readListPosition()?.href ?? null
}

/** Lee y borra (uso único) la posición guardada, solo si el filtro coincide. */
export function takeListPosition(filterKey: string): SavedListPosition | null {
  const saved = readListPosition()
  clearListPosition()
  return saved?.filterKey === filterKey ? saved : null
}

/** Deja la card donde estaba en la ventana; sin ella, el mismo scroll. */
export function scrollToListPosition({
  leadId,
  offsetTop,
  scrollY,
}: SavedListPosition): void {
  const card = document.querySelector(`[data-lead-id="${CSS.escape(leadId)}"]`)
  window.scrollTo({
    top: card
      ? window.scrollY + card.getBoundingClientRect().top - offsetTop
      : scrollY,
    behavior: 'instant',
  })
}
