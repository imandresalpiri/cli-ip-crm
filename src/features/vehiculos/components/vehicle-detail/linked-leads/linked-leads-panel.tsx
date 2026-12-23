'use client'

import { useMemo, useState } from 'react'
import { Heart, Link2, Plus, CalendarCheck } from 'lucide-react'
import { DetailMenu, type DetailMenuItem } from '@/components/detail-page'
import {
  buildLinkedLeads,
  LINKED_LEADS_VISIBLE,
} from '@/features/vehiculos/lib/linked-leads'
import type {
  LeadSafe,
  VehicleInterest,
  VehicleReservation,
} from '@/types/database'
import type { ActionResult } from '@/features/vehiculos/types'
import { AddInterestModal } from './add-interest-modal'
import { AddReservationModal } from './add-reservation-modal'
import { LinkClientModal } from './link-client-modal'
import { LinkedLeadCard, type LinkedLeadHandlers } from './linked-lead-card'

/**
 * «Vinculados»: Cliente, Intereses y Reservas del vehículo juntos, una tarjeta por lead. El «+» pregunta qué se agrega
 * (interesado, reserva o cliente) y sólo ofrece lo que quien mira puede hacer hoy. Muestra las primeras
 * `LINKED_LEADS_VISIBLE` tarjetas y dice cuántas más hay.
 */
export function LinkedLeadsPanel({
  leads,
  currentLeadId,
  interests,
  reservations,
  isOwner,
  isAdminOrOwner,
  currentUserId,
  canCreateReservation,
  onLinkClient,
  onAddInterest,
  onCreateReservation,
  handlers,
}: {
  leads: LeadSafe[]
  currentLeadId: string | null
  interests: VehicleInterest[]
  reservations: VehicleReservation[]
  isOwner: boolean
  isAdminOrOwner: boolean
  currentUserId: string
  canCreateReservation: boolean
  onLinkClient: (leadId: string, notes: string | null) => Promise<ActionResult>
  onAddInterest: (leadId: string, note: string | null) => Promise<ActionResult>
  onCreateReservation: (fd: FormData) => Promise<ActionResult>
  handlers: LinkedLeadHandlers
}) {
  const [adding, setAdding] = useState<
    'interest' | 'reservation' | 'client' | null
  >(null)
  const [showAll, setShowAll] = useState(false)

  const linked = useMemo(
    () => buildLinkedLeads({ leads, currentLeadId, interests, reservations }),
    [leads, currentLeadId, interests, reservations],
  )
  const interestedIds = new Set(interests.map((i) => i.lead_id))
  const candidates = leads.filter((l) => !interestedIds.has(l.id))
  const shown = showAll ? linked : linked.slice(0, LINKED_LEADS_VISIBLE)
  const hidden = linked.length - shown.length

  const items: DetailMenuItem[] = [
    {
      key: 'interest',
      label: 'Interesado',
      icon: <Heart size={14} />,
      onSelect: () => setAdding('interest'),
    },
    ...(canCreateReservation
      ? [
          {
            key: 'reservation',
            label: 'Reserva',
            icon: <CalendarCheck size={14} />,
            onSelect: () => setAdding('reservation'),
          },
        ]
      : []),
    ...(isAdminOrOwner
      ? [
          {
            key: 'client',
            label: currentLeadId ? 'Cambiar cliente' : 'Cliente',
            icon: <Link2 size={14} />,
            onSelect: () => setAdding('client'),
          },
        ]
      : []),
  ]

  return (
    <section className="card space-y-3 p-4" aria-label="Vinculados">
      <div className="flex items-center gap-2">
        <h2 className="flex items-center gap-2 font-semibold">
          <Link2 size={16} className="text-(--color-copper)" /> Vinculados
        </h2>
        {linked.length > 0 && (
          <span className="rounded-full bg-(--color-surface-3) px-2 py-0.5 text-xs text-(--color-ink-soft)">
            {linked.length}
          </span>
        )}
        <div className="ml-auto">
          <DetailMenu
            items={items}
            label="Agregar vinculado"
            icon={<Plus size={15} />}
          />
        </div>
      </div>

      {linked.length === 0 ? (
        <p className="text-sm text-(--color-ink-faint)">
          Sin cliente, interesados ni reservas.
        </p>
      ) : (
        <ul className="space-y-2">
          {shown.map((l) => (
            <LinkedLeadCard
              key={l.leadId}
              lead={l}
              handlers={handlers}
              canUnlink={isAdminOrOwner}
              isOwner={isOwner}
              isAdminOrOwner={isAdminOrOwner}
              currentUserId={currentUserId}
            />
          ))}
        </ul>
      )}
      {hidden > 0 && (
        <button
          type="button"
          onClick={() => setShowAll(true)}
          className="btn btn-ghost btn-sm w-full"
        >
          Ver {hidden} más
        </button>
      )}

      <AddInterestModal
        open={adding === 'interest'}
        onClose={() => setAdding(null)}
        candidates={candidates}
        onAdd={onAddInterest}
      />
      <AddReservationModal
        open={adding === 'reservation'}
        onClose={() => setAdding(null)}
        leads={leads}
        onCreate={onCreateReservation}
      />
      <LinkClientModal
        open={adding === 'client'}
        onClose={() => setAdding(null)}
        leads={leads}
        hasClient={currentLeadId != null}
        onLink={onLinkClient}
      />
    </section>
  )
}
