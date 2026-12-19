import { VEHICLE_TYPE_OPTIONS } from '@/features/cotizaciones/lib/vehicle-type'

/** El rótulo de uno de los cuatro tipos de USA. */
export function dealerTypeLabel(type: string): string {
  return VEHICLE_TYPE_OPTIONS.find((o) => o.key === type)?.label ?? type
}
