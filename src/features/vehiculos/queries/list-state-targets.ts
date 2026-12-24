import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { getStateRoleGrants } from '@/features/vehiculos/queries/state-role-grants'
import { targetStateIdsByCurrent } from '@/features/vehiculos/lib/state-targets'
import type { RoleSubjects } from '@/features/auth/lib/role-subjects'
import type { VehicleState } from '@/types/database'

/**
 * Los destinos de «Cambiar estado» por fase actual, para las tarjetas del listado de USA (`targetStateIdsByCurrent`). Son dos
 * lecturas de configuración por página —las transiciones y los roles concedidos—, no una por tarjeta; lo que sí es de un
 * vehículo (qué le falta para entrar a cada destino) se pide recién al abrir el cambio de estado.
 */
export async function getListStateTargets(
  states: VehicleState[],
  subjects: RoleSubjects,
): Promise<Record<string, string[]>> {
  const supabase = await createClient()
  const [{ data: transitions }, grants] = await Promise.all([
    supabase.from('vehicle_state_transitions').select('*'),
    getStateRoleGrants(),
  ])
  return targetStateIdsByCurrent({
    allStates: states,
    transitions: transitions ?? [],
    grants,
    subjects,
  })
}
