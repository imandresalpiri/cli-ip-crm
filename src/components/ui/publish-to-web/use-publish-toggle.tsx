'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { useConfirm } from '@/components/ui/use-confirm'
import {
  PUBLISH_CONFIRM_LABEL,
  PUBLISH_CONFIRM_TITLE,
  publishConfirmMessage,
} from './publish-confirm'
import type { PublishPatch, PublishResult, WebVisibility } from './types'

/**
 * «Habilitar para web» / «Quitar de la web» desde el ☰ de una tarjeta: la misma decisión del panel Vitrina de la ficha, sin
 * abrirla. Habilitar pide confirmación (y dice si aun así no se verá); quitar es directo. El error de la base sale tal cual.
 * Quien lo usa pinta `dialog` y, en `onDone`, refresca lo que su lista no revalida sola.
 */
export function usePublishToggle() {
  const { confirm, dialog } = useConfirm()
  const [busy, setBusy] = useState(false)

  async function setPublished({
    next,
    visibility,
    save,
    onDone,
  }: {
    next: boolean
    visibility: WebVisibility
    save: (patch: PublishPatch) => Promise<PublishResult>
    onDone?: (() => void) | undefined
  }) {
    if (busy) {
      return
    }
    if (next) {
      const ok = await confirm(publishConfirmMessage(visibility), {
        title: PUBLISH_CONFIRM_TITLE,
        confirmLabel: PUBLISH_CONFIRM_LABEL,
      })
      if (!ok) {
        return
      }
    }
    setBusy(true)
    const res = await save({ is_public: next })
    setBusy(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success(next ? 'Publicado en el sitio' : 'Quitado del sitio')
    onDone?.()
  }

  return { setPublished, dialog }
}
