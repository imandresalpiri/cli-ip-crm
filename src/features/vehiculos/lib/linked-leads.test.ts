import { describe, expect, it } from 'vitest'
import type { VehicleInterest, VehicleReservation } from '@/types/database'
import { buildLinkedLeads } from './linked-leads'

const leads = [
  { id: 'a', full_name: 'Ana' },
  { id: 'b', full_name: 'Beto' },
  { id: 'c', full_name: 'Carla' },
]

function interest(id: string, leadId: string, active = true) {
  return {
    id,
    lead_id: leadId,
    is_active: active,
    note: null,
  } as unknown as VehicleInterest
}
function reservation(id: string, leadId: string, status: string) {
  return {
    id,
    lead_id: leadId,
    status,
    notes: null,
  } as unknown as VehicleReservation
}

const base = { leads, currentLeadId: null, interests: [], reservations: [] }

describe('buildLinkedLeads', () => {
  it('sin vínculos, ninguna tarjeta', () => {
    expect(buildLinkedLeads(base)).toEqual([])
  })

  it('un lead que es cliente, interesado y con reserva sale UNA vez con todas sus etiquetas', () => {
    const r = buildLinkedLeads({
      ...base,
      currentLeadId: 'a',
      interests: [interest('i1', 'a')],
      reservations: [reservation('r1', 'a', 'pending')],
    })
    expect(r).toHaveLength(1)
    expect(r[0]?.tags).toEqual(['client', 'reservation-pending', 'interested'])
    expect(r[0]?.interests).toHaveLength(1)
    expect(r[0]?.reservations).toHaveLength(1)
  })

  it('un interesado agregado dos veces no duplica la etiqueta', () => {
    const r = buildLinkedLeads({
      ...base,
      interests: [interest('i1', 'a'), interest('i2', 'a')],
    })
    expect(r).toHaveLength(1)
    expect(r[0]?.tags).toEqual(['interested'])
    expect(r[0]?.interests).toHaveLength(2)
  })

  it('una reserva confirmada es «Reservado»; liberada o perdida no vincula', () => {
    const r = buildLinkedLeads({
      ...base,
      reservations: [
        reservation('r1', 'a', 'confirmed'),
        reservation('r2', 'b', 'released'),
        reservation('r3', 'c', 'lost'),
      ],
    })
    expect(r.map((l) => [l.leadId, l.tags])).toEqual([['a', ['reserved']]])
  })

  it('un interés inactivo no cuenta', () => {
    expect(
      buildLinkedLeads({ ...base, interests: [interest('i1', 'a', false)] }),
    ).toEqual([])
  })

  it('un lead fuera del alcance de quien mira se llama «Lead» y no abre', () => {
    const r = buildLinkedLeads({ ...base, interests: [interest('i1', 'zzz')] })
    expect(r[0]).toMatchObject({ name: 'Lead', canOpen: false })
  })

  it('ordena: cliente, reservados, reserva pendiente, interesados; luego por nombre', () => {
    const r = buildLinkedLeads({
      ...base,
      currentLeadId: 'c',
      interests: [interest('i1', 'a')],
      reservations: [
        reservation('r1', 'b', 'confirmed'),
        reservation('r2', 'zzz', 'pending'),
      ],
    })
    expect(r.map((l) => l.leadId)).toEqual(['c', 'b', 'zzz', 'a'])
  })
})
