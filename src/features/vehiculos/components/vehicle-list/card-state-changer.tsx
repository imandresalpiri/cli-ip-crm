'use client'

import { useState } from 'react'
import { StateChanger } from '@/features/vehiculos/components/state-changer'
import { changeVehicleState } from '@/features/vehiculos/actions/actions'
import { loadStateChangeBlockers } from '@/features/vehiculos/actions/state-blockers-actions'
import type { VehicleState } from '@/types/database'

/**
 * El estado de la tarjeta de USA. Si quien mira puede mover el vehículo a alguna fase (`targets`, calculados una vez por
 * página), la píldora abre «Cambiar estado» sobre el listado, con los mismos destinos, motivos de bloqueo y nota que la ficha;
 * si no, es sólo la píldora. Los motivos de bloqueo se piden al abrir, para este vehículo y no para todas las tarjetas.
 */
export function CardStateChanger({
  vehicleId,
  current,
  targets,
}: {
  vehicleId: string
  current: VehicleState | null
  targets: VehicleState[]
}) {
  const [reasons, setReasons] = useState<Record<string, string>>({})
  const [status, setStatus] = useState<'ready' | 'loading' | 'failed'>('ready')

  async function onOpen() {
    setReasons({})
    setStatus('loading')
    const res = await loadStateChangeBlockers(
      vehicleId,
      targets.map((t) => ({ id: t.id, name: t.name })),
    ).catch(() => ({ error: 'Sin conexión.' }))
    if ('error' in res) {
      setStatus('failed')
      return
    }
    setReasons(res.reasons)
    setStatus('ready')
  }

  return (
    <StateChanger
      variant="pill"
      className="relative z-10"
      current={current}
      targets={targets}
      blockedReasons={reasons}
      reasonsStatus={status}
      onOpen={() => void onOpen()}
      // Sin red la action no responde: el modal sigue abierto con el motivo, en vez de quedarse esperando.
      onChange={(toStateId, note) =>
        changeVehicleState(vehicleId, toStateId, note).catch(() => ({
          error: 'Sin conexión: no se pudo cambiar el estado. Probá de nuevo.',
        }))
      }
    />
  )
}
