import 'server-only'

import { displayDefaultsFor } from '@/features/configuracion/lib/quote-settings'
import { getQuoteDisplaySettings } from '@/features/cotizaciones/queries/quotes-list'
import type { DealerQuotesContext } from '@/features/catalogo/types'
import type { Profile } from '@/types/database'

/** Lo que la pestaña Cotizaciones de una ficha dealer (drawer y página) necesita de la sesión. */
export async function getDealerQuotesContext(
  profile: Profile,
  role: string,
): Promise<DealerQuotesContext> {
  const { defaults } = await getQuoteDisplaySettings()
  return {
    exchangeMode: displayDefaultsFor(defaults, 'dealer').exchangeMode,
    currentUserId: profile.id,
    currentUserRole: role,
    advisor: {
      name: profile.full_name ?? null,
      phone: profile.phone ?? null,
    },
  }
}
