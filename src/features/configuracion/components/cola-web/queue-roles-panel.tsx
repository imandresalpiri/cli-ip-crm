'use client'

import { Loader2 } from 'lucide-react'
import { Switch } from '@/components/ui/switch'
import { RoleBadge } from '@/components/ui/ui'
import type { QueueRoleRow } from '@/features/configuracion/queries/cola-web'

/**
 * Los roles marcados para la rueda: quien tiene uno prendido, como base o adicional y sin excepción,
 * entra solo; sale si lo pierde. Presentacional: la pantalla decide si hace falta confirmar.
 */
export function QueueRolesPanel({
  roles,
  pendingRoleId,
  disabled,
  onToggle,
}: {
  roles: QueueRoleRow[]
  /** El rol que se está guardando ahora. */
  pendingRoleId: string | null
  disabled: boolean
  onToggle: (role: QueueRoleRow, inQueue: boolean) => void
}) {
  return (
    <section
      aria-labelledby="cola-web-roles"
      className="rounded-2xl border border-(--color-line) bg-(--color-surface) p-4"
    >
      <h2 id="cola-web-roles" className="m-0 text-sm font-semibold">
        Roles en la rueda
      </h2>
      <p className="mt-1 mb-3 text-[12.5px] text-(--color-ink-soft)">
        Quien tiene un rol prendido, como base o adicional, entra solo; sale si
        lo pierde. Las excepciones de abajo mandan sobre el rol.
      </p>
      <ul className="m-0 grid list-none gap-2 p-0 sm:grid-cols-2 lg:grid-cols-3">
        {roles.map((role) => (
          <li
            key={role.id}
            data-testid="cola-web-rol"
            data-role-key={role.key}
            className="flex items-center justify-between gap-3 rounded-xl border border-(--color-line) px-3 py-2.5"
          >
            <div className="flex min-w-0 items-center gap-2">
              <RoleBadge role={role} />
              <span className="text-[12px] whitespace-nowrap text-(--color-ink-faint)">
                {role.peopleCount === 1
                  ? '1 persona'
                  : `${role.peopleCount} personas`}
              </span>
            </div>
            <div className="flex items-center gap-2">
              {pendingRoleId === role.id && (
                <Loader2
                  size={14}
                  className="animate-spin text-(--color-ink-faint)"
                  aria-label="Guardando"
                />
              )}
              <Switch
                checked={role.inQueue}
                onChange={(next) => onToggle(role, next)}
                disabled={disabled}
                size="sm"
                ariaLabel={`Rol ${role.name} en la rueda`}
              />
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
