'use client'

import { createContext, useContext } from 'react'

/**
 * Abrir el editor de la ficha (el mismo que usa cada origen desde la lista) desde dos sitios de la página: el ☰ de la cabecera
 * y «Cambiar fotos» de la columna 1. Lo provee la página de cada origen sólo a quien puede editar; sin proveedor no hay
 * `useVehicleEditor()` y ninguno de los dos se ofrece.
 */
export interface VehicleEditor {
  open: () => void
}

const VehicleEditorContext = createContext<VehicleEditor | null>(null)

export const VehicleEditorProvider = VehicleEditorContext.Provider

export function useVehicleEditor(): VehicleEditor | null {
  return useContext(VehicleEditorContext)
}
