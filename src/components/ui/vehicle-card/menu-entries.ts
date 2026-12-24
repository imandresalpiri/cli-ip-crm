import { QUOTE_NOT_READY_REASON } from '@/components/ui/quote-button'

export type CardMenuKey =
  | 'quote'
  | 'quote-new'
  | 'quote-used'
  | 'ficha'
  | 'edit'
  | 'publish'
  | 'unpublish'
  | 'trash'
  | 'archive'
  | 'unarchive'

/** Una opción del ☰ de la tarjeta, sin lo que hace: eso lo pone cada origen (`DetailMenuItem`). */
export interface CardMenuEntry {
  key: CardMenuKey
  label: string
  /** Un enlace de verdad (Ctrl/Cmd+clic lo abre aparte). Sin él, es una acción. */
  href?: string
  primary?: boolean
  disabledReason?: string
  tone?: 'danger'
  separatorBefore?: boolean
}

export interface CardMenuInput {
  /** La página del vehículo, con el `returnTo` del listado. */
  fichaHref: string
  /**
   * Los «Cotizar» que ofrece este vehículo (uno, o dos en un dealer con los dos precios, cada uno con su rótulo). Vacío =
   * ninguno (una ficha dealer archivada no se cotiza).
   */
  quote: {
    ready: boolean
    options: { key: CardMenuKey; label: string; href: string }[]
  }
  /** Editar: quien puede escribir la fila (la RLS manda; esto es UX). */
  canEdit: boolean
  /** Enviar a la papelera (USA, China y Oficina). */
  canTrash: boolean
  /** `vehicles.showcase.write`. */
  canPublish: boolean
  /** `is_public` de la fila; `null` = este origen no sale al sitio (dealer). */
  published: boolean | null
  /** Archivar o desarchivar (sólo dealer): `null` = no aplica a este origen. */
  archive: { allowed: boolean; archived: boolean } | null
}

/**
 * Qué opciones lleva el ☰ de una tarjeta de vehículo, en orden: Cotizar (destacado), Ver ficha, Editar, Habilitar o Quitar de
 * la web, y —separada— la acción destructiva (papelera, o archivar en dealer). Cada una sale sólo a quien puede hacerla, con
 * las mismas reglas que el ☰ de la ficha. Función pura: es lo que prueban las unitarias por rol y origen.
 */
export function buildCardMenuEntries(input: CardMenuInput): CardMenuEntry[] {
  const entries: CardMenuEntry[] = []

  for (const option of input.quote.options) {
    entries.push({
      key: option.key,
      label: option.label,
      primary: true,
      ...(input.quote.ready
        ? { href: option.href }
        : { disabledReason: QUOTE_NOT_READY_REASON }),
    })
  }

  entries.push({ key: 'ficha', label: 'Ver ficha', href: input.fichaHref })

  if (input.canEdit) {
    entries.push({ key: 'edit', label: 'Editar' })
  }

  if (input.canPublish && input.published != null) {
    entries.push(
      input.published
        ? { key: 'unpublish', label: 'Quitar de la web' }
        : { key: 'publish', label: 'Habilitar para web' },
    )
  }

  if (input.canTrash) {
    entries.push({
      key: 'trash',
      label: 'Enviar a papelera',
      tone: 'danger',
      separatorBefore: true,
    })
  } else if (input.archive?.allowed) {
    entries.push({
      key: input.archive.archived ? 'unarchive' : 'archive',
      label: input.archive.archived ? 'Desarchivar' : 'Archivar',
      separatorBefore: true,
    })
  }

  return entries
}
