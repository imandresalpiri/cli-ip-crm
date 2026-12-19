import { describe, expect, it, vi } from 'vitest'

const order = vi.fn()

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => {
    const query = {
      select: () => query,
      eq: () => query,
      is: () => query,
      limit: () => query,
      ilike: () => query,
      order: (...args: unknown[]) => {
        order(...args)
        return query
      },
      range: async () => ({ data: [], count: 0, error: null }),
    }
    return { from: () => query }
  },
}))

import { fetchQuotesByLink, type QuoteLink } from './vehicle-quotes.client'
import type { Vehicle } from '@/types/database'

const links: QuoteLink[] = [
  { column: 'vehicle_id', vehicle: { id: 'v1' } as Vehicle },
  { column: 'catalog_vehicle_id', id: 'c1' },
  { column: 'office_vehicle_id', id: 'o1' },
  { column: 'dealer_vehicle_id', id: 'd1' },
]

describe('fetchQuotesByLink: orden de las páginas', () => {
  it.each(links)(
    '$column desempata por id: dos filas con el mismo created_at no cambian de página',
    async (link) => {
      order.mockClear()
      await fetchQuotesByLink({ link, page: 1 })
      // Los `order` de un embed (la portada) llevan `referencedTable`: no ordenan las filas.
      const rows = order.mock.calls.filter(
        ([, options]) =>
          !(options as { referencedTable?: string }).referencedTable,
      )
      expect(rows[0]).toEqual(['created_at', { ascending: false }])
      expect(rows.at(-1)).toEqual(['id', { ascending: false }])
    },
  )
})
