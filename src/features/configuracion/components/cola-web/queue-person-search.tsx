'use client'

import { UserPlus } from 'lucide-react'
import { SearchCombobox } from '@/components/ui/search-combobox'
import { initials, normalizeSearch } from '@/lib/utils'
import type { QueuePersonRow } from '@/features/configuracion/queries/cola-web'

type PersonPick = { id: string; fullName: string }

/**
 * «Agregar a alguien del equipo»: busca, por nombre o correo y sin mirar tildes, en la lista que la
 * pantalla ya tiene (el equipo activo, decenas). Elegir a alguien sólo suma su fila a la tabla, como
 * «Según su rol»: no escribe nada hasta que se toca su control.
 */
export function QueuePersonSearch({
  candidates,
  onAdd,
}: {
  /** Las personas que la tabla no muestra todavía. */
  candidates: QueuePersonRow[]
  onAdd: (userId: string) => void
}) {
  function search(query: string) {
    const q = normalizeSearch(query.trim())
    const items = candidates
      .filter(
        (p) =>
          q === '' ||
          normalizeSearch(p.fullName).includes(q) ||
          normalizeSearch(p.email).includes(q),
      )
      .map((p) => ({ ...p, id: p.userId }))
    return Promise.resolve({ items, hasMore: false })
  }

  return (
    <div className="max-w-md">
      <SearchCombobox<QueuePersonRow & { id: string }, PersonPick>
        value={null}
        onChange={(v) => {
          if (v) {
            onAdd(v.id)
          }
        }}
        minChars={0}
        onSearch={search}
        toValue={(p) => ({ id: p.userId, fullName: p.fullName })}
        renderItem={(p) => (
          <>
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-(--color-surface-2) text-xs font-semibold text-(--color-ink-soft)">
              {initials(p.fullName)}
            </div>
            <div className="min-w-0 text-left">
              <p className="truncate text-sm">{p.fullName}</p>
              <p className="truncate text-xs text-(--color-ink-faint)">
                {p.roleTags.map((r) => r.name).join(' · ') || p.email}
              </p>
            </div>
          </>
        )}
        getTriggerLabel={(p) => p.fullName}
        triggerIcon={
          <UserPlus size={14} className="shrink-0 text-(--color-ink-faint)" />
        }
        triggerPlaceholder="Agregar a alguien del equipo"
        drawerTitle="Agregar a alguien del equipo"
        nullOptionLabel="No agregar a nadie"
        searchPlaceholder="Buscar por nombre o correo…"
        emptyLabel={
          candidates.length === 0
            ? 'Todo el equipo ya está en la tabla.'
            : 'Nadie del equipo coincide.'
        }
      />
    </div>
  )
}
