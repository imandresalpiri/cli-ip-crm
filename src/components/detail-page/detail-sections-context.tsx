'use client'

import { createContext, useContext } from 'react'

/** Lo que el casco de un detalle le ofrece a sus huecos: llevar la vista a una sección (la cabecera, p. ej.). */
interface DetailSectionsApi {
  goTo: (key: string) => void
  has: (key: string) => boolean
}

export const DetailSectionsContext = createContext<DetailSectionsApi | null>(
  null,
)

export function useDetailSections(): DetailSectionsApi | null {
  return useContext(DetailSectionsContext)
}
