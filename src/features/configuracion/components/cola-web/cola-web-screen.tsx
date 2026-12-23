'use client'

import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { RotateCw, TriangleAlert } from 'lucide-react'
import { PageHeader, Stat } from '@/components/ui/ui'
import { useConfirm } from '@/components/ui/use-confirm'
import {
  setQueuePerson,
  setQueueRole,
  type ColaWebActionResult,
} from '@/features/configuracion/actions/cola-web-actions'
import {
  queueSummary,
  visibleInTable,
  wouldEmptyQueue,
  type QueueChange,
  type QueueOverride,
} from '@/features/configuracion/lib/web-queue'
import type {
  ColaWebDashboardData,
  QueuePersonRow,
  QueueRoleRow,
} from '@/features/configuracion/queries/cola-web'
import type { UserRole } from '@/types/database'
import { QueuePeopleTable } from './queue-people-table'
import { QueuePersonSearch } from './queue-person-search'
import { QueueRolesPanel } from './queue-roles-panel'
import { QueueStatusNotice } from './queue-status-notice'

const EMPTY_QUEUE_MESSAGE =
  'Nadie queda en la rueda. Todo contacto del sitio irá al WhatsApp general de la empresa.'

/**
 * `/configuracion/cola-web`: qué roles y qué personas reciben los contactos del sitio. Dueña del estado
 * (lo que se está guardando, el error, el conflicto y quién se sumó con el buscador); los hijos sólo
 * pintan. Cada cambio va con lo que la pantalla leyó: si otro lo cambió antes, la base responde PT409 y
 * la pantalla ofrece «Recargar». En el éxito la action revalida la ruta.
 */
export function ColaWebScreen({
  data,
  viewerRole,
}: {
  data: ColaWebDashboardData
  viewerRole: UserRole
}) {
  const router = useRouter()
  const { confirm, dialog } = useConfirm()
  const [isPending, startTransition] = useTransition()
  const [pendingKey, setPendingKey] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [stale, setStale] = useState(false)
  // Quien se sumó con el buscador en esta visita: se ve aunque siga «Según su rol» y fuera.
  const [added, setAdded] = useState<ReadonlySet<string>>(() => new Set())

  const { roles, people, unassignedLast30Days, unassignedTotal } = data

  const rolesById = useMemo(
    () =>
      new Map(
        roles.map((r) => [
          r.id,
          { id: r.id, name: r.name, sortOrder: r.sortOrder },
        ]),
      ),
    [roles],
  )
  const marked = useMemo(
    () => new Set(roles.filter((r) => r.inQueue).map((r) => r.id)),
    [roles],
  )
  const summary = useMemo(() => queueSummary(people), [people])
  const rows = people.filter((p) => visibleInTable(p) || added.has(p.userId))
  const candidates = people.filter(
    (p) => !visibleInTable(p) && !added.has(p.userId),
  )

  async function confirmIfEmpties(change: QueueChange): Promise<boolean> {
    if (!wouldEmptyQueue(people, rolesById, marked, change)) {
      return true
    }
    return confirm(EMPTY_QUEUE_MESSAGE, {
      title: 'Dejar la rueda vacía',
      confirmLabel: 'Dejar la rueda vacía',
    })
  }

  function run(key: string, fn: () => Promise<ColaWebActionResult>) {
    setError(null)
    setPendingKey(key)
    startTransition(async () => {
      const res = await fn()
      setPendingKey(null)
      if (res.error) {
        setError(res.error)
        setStale(res.conflict === true)
        return
      }
      setStale(false)
    })
  }

  async function toggleRole(role: QueueRoleRow, inQueue: boolean) {
    if (!(await confirmIfEmpties({ kind: 'role', roleId: role.id, inQueue }))) {
      return
    }
    run(`role:${role.id}`, () =>
      setQueueRole({
        roleId: role.id,
        inQueue,
        expectedInQueue: role.inQueue,
      }),
    )
  }

  async function changeOverride(row: QueuePersonRow, override: QueueOverride) {
    if (
      !(await confirmIfEmpties({
        kind: 'person',
        userId: row.userId,
        override,
      }))
    ) {
      return
    }
    run(`person:${row.userId}`, () =>
      setQueuePerson({
        userId: row.userId,
        override,
        expectedOverride: row.override,
      }),
    )
  }

  const busy = isPending || pendingKey != null

  return (
    <div className="space-y-6">
      <PageHeader
        title="Cola web"
        subtitle="Quién recibe los contactos del sitio: por rol y persona por persona."
      />

      <div className="max-w-xs">
        <Stat
          label="Sin asignar (últimos 30 días)"
          value={unassignedLast30Days}
          accent={unassignedLast30Days > 0}
          hint={`${unassignedTotal} en total desde que existe la cola — visitantes que tocaron «Contactar asesor» y se quedaron con el WhatsApp general en vez de una persona.`}
        />
      </div>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-2.5 rounded-xl border border-(--color-rust-ink)/30 bg-(--color-rust-soft) px-3.5 py-2.5"
        >
          <TriangleAlert
            size={15}
            className="flex-none text-(--color-rust-ink)"
          />
          <p className="m-0 min-w-0 flex-1 text-[12.5px] text-(--color-rust-ink)">
            {error}
          </p>
          {stale && (
            <button
              type="button"
              onClick={() => {
                setError(null)
                setStale(false)
                router.refresh()
              }}
              className="btn btn-ghost btn-sm"
            >
              <RotateCw size={13} /> Recargar
            </button>
          )}
        </div>
      )}

      <QueueRolesPanel
        roles={roles}
        pendingRoleId={
          pendingKey?.startsWith('role:') ? pendingKey.slice(5) : null
        }
        disabled={busy}
        onToggle={(role, next) => void toggleRole(role, next)}
      />

      <QueueStatusNotice summary={summary} />

      <QueuePersonSearch
        candidates={candidates}
        onAdd={(userId) => setAdded((prev) => new Set(prev).add(userId))}
      />

      <QueuePeopleTable
        rows={rows}
        viewerRole={viewerRole}
        measurableSinceISO={data.measurableSinceISO}
        pendingUserId={
          pendingKey?.startsWith('person:') ? pendingKey.slice(7) : null
        }
        disabled={busy}
        onChangeOverride={(row, next) => void changeOverride(row, next)}
      />

      {dialog}
    </div>
  )
}
