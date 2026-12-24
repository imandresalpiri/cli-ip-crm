'use server'

import { getVehicleLogisticsReference } from '@/features/vehiculos/queries/vehicle-logistics-reference'
import { getVehicleStateChangePreview } from '@/features/vehiculos/queries/vehicle-state-preview'
import { buildStateTargetBlockedReasons } from '@/features/vehiculos/lib/blocked-reasons'

/**
 * Por qué cada destino de «Cambiar estado» no se puede elegir todavía, para UN vehículo: se pide al abrir el cambio de estado
 * desde la tarjeta del listado, no para todas las tarjetas. Es la misma cuenta que arma la ficha (lo que la pantalla puede
 * leer y, para lo demás, lo que la base diría), y el motivo sale con las mismas palabras. Es una lectura: no escribe ni revalida.
 */
export async function loadStateChangeBlockers(
  vehicleId: string,
  targets: { id: string; name: string }[],
): Promise<{ reasons: Record<string, string> } | { error: string }> {
  try {
    const [logistics, preview] = await Promise.all([
      getVehicleLogisticsReference(vehicleId),
      getVehicleStateChangePreview(
        vehicleId,
        targets.map((t) => t.id),
      ),
    ])
    const { changer } = buildStateTargetBlockedReasons({
      targets,
      missingRequirementsByState: logistics.missingRequirementsByState,
      preview,
    })
    return { reasons: changer }
  } catch (e) {
    return {
      error: e instanceof Error ? e.message : 'No se pudo revisar el vehículo.',
    }
  }
}
