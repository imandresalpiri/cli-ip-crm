import type {
  LeadSafe,
  VehicleInterest,
  VehicleReservation,
} from '@/types/database'

/** Cuántas tarjetas de vinculados se dibujan antes de «Ver N más». */
export const LINKED_LEADS_VISIBLE = 6

/** Las cuatro etiquetas que una tarjeta de vinculado puede llevar, en el orden en que se pintan. */
export type LinkedTag =
  'client' | 'reserved' | 'reservation-pending' | 'interested'

export const LINKED_TAG_LABEL: Record<LinkedTag, string> = {
  client: 'Cliente',
  reserved: 'Reservado',
  'reservation-pending': 'Reserva pendiente',
  interested: 'Interesado',
}

export interface LinkedLead {
  leadId: string
  name: string
  /** `false` cuando quien mira no tiene ese lead a su alcance: la tarjeta va sin enlace, como la ficha de siempre. */
  canOpen: boolean
  tags: LinkedTag[]
  /** Los intereses activos de este lead en el vehículo (casi siempre uno). */
  interests: VehicleInterest[]
  /** Sus reservas pendientes o confirmadas: son las que cuentan como vínculo. */
  reservations: VehicleReservation[]
}

const TAG_ORDER: LinkedTag[] = [
  'client',
  'reserved',
  'reservation-pending',
  'interested',
]

/**
 * Junta Cliente, Intereses y Reservas de un vehículo en UNA tarjeta por lead: un mismo lead puede ser a la vez el cliente,
 * interesado y tener una reserva, y se muestra una vez con todas sus etiquetas. Una reserva liberada o que no ganó ya no
 * vincula a nadie y no genera tarjeta. Primero el cliente, luego los reservados, los de reserva pendiente y los interesados;
 * dentro de cada grupo, por nombre.
 *
 * Puro: `leads` es lo que quien mira puede leer (`leads_safe`). Un lead que no está ahí se nombra «Lead» y no abre.
 */
export function buildLinkedLeads({
  leads,
  currentLeadId,
  interests,
  reservations,
}: {
  leads: Pick<LeadSafe, 'id' | 'full_name'>[]
  currentLeadId: string | null
  interests: VehicleInterest[]
  reservations: VehicleReservation[]
}): LinkedLead[] {
  const namesById = new Map(leads.map((l) => [l.id, l.full_name]))
  const byLead = new Map<string, LinkedLead>()

  function entry(leadId: string): LinkedLead {
    let found = byLead.get(leadId)
    if (!found) {
      const name = namesById.get(leadId)
      found = {
        leadId,
        name: name ?? 'Lead',
        canOpen: name != null,
        tags: [],
        interests: [],
        reservations: [],
      }
      byLead.set(leadId, found)
    }
    return found
  }

  function tag(l: LinkedLead, t: LinkedTag) {
    if (!l.tags.includes(t)) {
      l.tags.push(t)
    }
  }

  if (currentLeadId != null) {
    tag(entry(currentLeadId), 'client')
  }
  for (const i of interests) {
    if (i.is_active === false) {
      continue
    }
    const l = entry(i.lead_id)
    l.interests.push(i)
    tag(l, 'interested')
  }
  for (const r of reservations) {
    if (r.status !== 'pending' && r.status !== 'confirmed') {
      continue
    }
    const l = entry(r.lead_id)
    l.reservations.push(r)
    tag(l, r.status === 'confirmed' ? 'reserved' : 'reservation-pending')
  }

  const rank = (l: LinkedLead) =>
    Math.min(...l.tags.map((t) => TAG_ORDER.indexOf(t)))
  return [...byLead.values()]
    .map((l) => ({
      ...l,
      tags: TAG_ORDER.filter((t) => l.tags.includes(t)),
    }))
    .sort(
      (a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, 'es') || 0,
    )
}
