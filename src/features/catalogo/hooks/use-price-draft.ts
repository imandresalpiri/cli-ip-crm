'use client'

import { useEffect, useState } from 'react'
import { toast } from 'sonner'

type Prices<K extends string> = Record<K, number | null>

/**
 * El editor de precio de una ficha: lectura ↔ edición, el borrador, guardar con su error y el aviso de «sin guardar».
 *
 * Resincroniza desde `source` (el refetch al asentarse, o una edición de otro admin) mientras no haya una edición sin guardar:
 * nunca pisa un borrador sucio. Es un ajuste en render, no un efecto, para no disparar un render en cascada.
 */
export function usePriceDraft<K extends string>({
  source,
  save,
  onDirtyChange,
  onSaved,
}: {
  source: Prices<K>
  save: (draft: Prices<K>) => Promise<{ error?: string | undefined }>
  onDirtyChange?: ((dirty: boolean) => void) | undefined
  onSaved?: (() => void) | undefined
}) {
  const [draft, setDraft] = useState<Prices<K>>({ ...source })
  const [editing, setEditing] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const keys = Object.keys(source) as K[]
  if (!dirty && keys.some((k) => draft[k] !== source[k])) {
    setDraft({ ...source })
  }

  useEffect(() => {
    onDirtyChange?.(dirty)
  }, [dirty, onDirtyChange])

  function change(name: string, value: number | null) {
    setDraft((d) => ({ ...d, [name]: value }))
    setDirty(true)
    setError(null)
  }

  function cancel() {
    setDraft({ ...source })
    setEditing(false)
    setDirty(false)
    setError(null)
  }

  async function submit() {
    setSaving(true)
    setError(null)
    try {
      const res = await save(draft)
      if (res.error) {
        setError(res.error)
        return
      }
      setEditing(false)
      setDirty(false)
      toast.success('Precio actualizado')
      onSaved?.()
    } catch {
      setError('No se pudo guardar. Revisá tu conexión e intentá de nuevo.')
    } finally {
      setSaving(false)
    }
  }

  return {
    draft,
    editing,
    saving,
    error,
    startEdit: () => setEditing(true),
    change,
    cancel,
    submit: () => void submit(),
  }
}
