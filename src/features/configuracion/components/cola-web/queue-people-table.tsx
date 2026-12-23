'use client'

import { Loader2, TriangleAlert } from 'lucide-react'
import { DataTable, type Column } from '@/components/ui/table'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { RoleBadge } from '@/components/ui/ui'
import { initials } from '@/lib/utils'
import { fmtDate, relativeTime } from '@/lib/dates'
import {
  canEditQueuePerson,
  QUEUE_OVERRIDE_LABEL,
  queueStatus,
  type QueueOverride,
} from '@/features/configuracion/lib/web-queue'
import type { QueuePersonRow } from '@/features/configuracion/queries/cola-web'
import type { UserRole } from '@/types/database'

const OVERRIDES: readonly QueueOverride[] = ['role', 'in', 'out']

const OWNER_ONLY = 'Sólo el dueño cambia su lugar en la rueda.'

/** Nombre, roles y el estado en la rueda con su porqué: en una sola celda, para que el control quede a la vista. */
function PersonaCell({ row }: { row: QueuePersonRow }) {
  return (
    <div className="flex min-w-52 items-start gap-3">
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-(--color-surface-2) text-xs font-semibold text-(--color-ink-soft)">
        {initials(row.fullName)}
      </div>
      <div className="flex min-w-0 flex-col gap-1.5">
        <p className="m-0 truncate font-medium">{row.fullName}</p>
        <div className="flex flex-wrap gap-1">
          {row.roleTags.map((r) => (
            <RoleBadge key={r.id} role={r} />
          ))}
        </div>
        <EstadoLine row={row} />
      </div>
    </div>
  )
}

function EstadoLine({ row }: { row: QueuePersonRow }) {
  const status = queueStatus(row)
  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-1.5">
        <span
          data-testid="cola-web-estado"
          className={`whitespace-nowrap ${status.tone ? `badge badge-${status.tone}` : 'badge'}`}
        >
          {status.label}
        </span>
        {status.missingWhatsapp && (
          <span
            title="Está en la rueda pero sin WhatsApp público: el reparto la saltea."
            className="inline-flex items-center gap-1 text-[11px] text-(--color-rust-ink)"
          >
            <TriangleAlert size={12} /> falta el WhatsApp
          </span>
        )}
      </div>
      {status.detail && (
        <span className="text-[11.5px] text-(--color-ink-faint)">
          {status.detail}
        </span>
      )}
    </div>
  )
}

function tasaLabel(row: QueuePersonRow): string {
  if (row.tasaContactoPeriodoPct == null) {
    return '—'
  }
  return `${row.tasaContactoPeriodoPct}% (${row.contactedPeriod}/${row.totalPeriod})`
}

/**
 * Quién está en la rueda y las excepciones. Presentacional: la pantalla decide si el cambio pide
 * confirmación y lo guarda.
 */
export function QueuePeopleTable({
  rows,
  viewerRole,
  measurableSinceISO,
  pendingUserId,
  disabled,
  onChangeOverride,
}: {
  rows: QueuePersonRow[]
  viewerRole: UserRole
  measurableSinceISO: string
  /** La persona que se está guardando ahora. */
  pendingUserId: string | null
  disabled: boolean
  onChangeOverride: (row: QueuePersonRow, override: QueueOverride) => void
}) {
  if (rows.length === 0) {
    return (
      <p className="m-0 rounded-2xl border border-dashed border-(--color-line) px-4 py-6 text-center text-sm text-(--color-ink-soft)">
        Nadie en la rueda. Prendé un rol o agregá a alguien.
      </p>
    )
  }

  const columns: Column<QueuePersonRow>[] = [
    {
      key: 'persona',
      header: 'Persona y estado',
      cell: (row) => <PersonaCell row={row} />,
    },
    {
      key: 'en-la-rueda',
      header: 'En la rueda',
      cell: (row) => {
        const editable = canEditQueuePerson(viewerRole, row.role)
        return (
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <SegmentedControl
                size="sm"
                ariaLabel={`${row.fullName} en la rueda`}
                options={OVERRIDES.map((o) => ({
                  value: o,
                  label: (
                    <span className="whitespace-nowrap">
                      {QUEUE_OVERRIDE_LABEL[o]}
                    </span>
                  ),
                }))}
                value={row.override}
                onChange={(v) => {
                  const next = OVERRIDES.find((o) => o === v)
                  if (next && next !== row.override) {
                    onChangeOverride(row, next)
                  }
                }}
                disabled={disabled || !editable}
              />
              {pendingUserId === row.userId && (
                <Loader2
                  size={14}
                  className="animate-spin text-(--color-ink-faint)"
                  aria-label="Guardando"
                />
              )}
            </div>
            {!editable && (
              <span className="text-[11.5px] text-(--color-ink-faint)">
                {OWNER_ONLY}
              </span>
            )}
          </div>
        )
      },
    },
    {
      key: 'abiertas',
      header: 'Abiertas / cupo',
      headClassName: 'text-right',
      className: 'text-right',
      cell: (row) => (
        <span
          className={
            row.cupo != null && row.abiertas >= row.cupo
              ? 'font-mono text-[13px] text-(--color-rust-ink)'
              : 'font-mono text-[13px]'
          }
        >
          {row.abiertas} / {row.cupo ?? '—'}
        </span>
      ),
    },
    {
      key: 'tasa',
      header: (
        <span className="flex flex-col">
          Tasa de contacto
          <span className="text-[11px] font-normal">
            desde el {fmtDate(measurableSinceISO)}
          </span>
        </span>
      ),
      nowrap: true,
      cell: (row) => <span className="text-[13px]">{tasaLabel(row)}</span>,
    },
    {
      key: 'vencidas',
      header: 'Vencidas',
      headClassName: 'text-right',
      className: 'text-right',
      cell: (row) => (
        <span className="font-mono text-[13px]">{row.expiredPeriod}</span>
      ),
    },
    {
      key: 'ultimo-turno',
      header: 'Último turno',
      nowrap: true,
      cell: (row) => (
        <span className="text-[12.5px] text-(--color-ink-soft)">
          {relativeTime(row.lastAssignedAt)}
        </span>
      ),
    },
  ]

  return (
    <div
      data-testid="cola-web-personas"
      className="overflow-hidden rounded-2xl border border-(--color-line)"
    >
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(row) => row.userId}
        rowClassName={(row) => (!row.isMember ? 'opacity-80' : undefined)}
      />
    </div>
  )
}
