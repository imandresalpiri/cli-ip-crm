'use client'

import { useState, useTransition } from 'react'
import { Loader2, Star } from 'lucide-react'
import { toast } from 'sonner'
import { toggleLeadFavorite } from '@/features/leads/actions'
import { cn } from '@/lib/utils'

/**
 * Estrella de «favorito mío» de un lead. El favorito es privado: lo que muestra
 * es el estado del usuario actual, no el del lead.
 *
 * Es optimista y **no** refresca la ruta: ver la nota de `toggleLeadFavorite`.
 */
export function LeadFavoriteButton({
  leadId,
  initialFavorite,
  className,
}: {
  leadId: string
  initialFavorite: boolean
  className?: string | undefined
}) {
  const [isFav, setIsFav] = useState(initialFavorite)
  const [pending, startTransition] = useTransition()

  const onClick = () => {
    const previous = isFav
    setIsFav(!previous)
    startTransition(async () => {
      const res = await toggleLeadFavorite(leadId)
      if (res.error) {
        setIsFav(previous)
        toast.error(res.error)
        return
      }
      // El servidor manda: si otra pestaña ya lo había cambiado, el optimista
      // se corrige acá en vez de quedar desincronizado hasta el próximo render.
      setIsFav(res.favorited ?? !previous)
    })
  }

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={pending}
      aria-pressed={isFav}
      title={isFav ? 'Quitar de favoritos' : 'Agregar a favoritos'}
      className={cn(
        'btn btn-icon',
        isFav && 'text-(--color-copper)',
        className,
      )}
    >
      {pending ? (
        <Loader2 size={15} className="animate-spin" />
      ) : (
        <Star size={15} fill={isFav ? 'currentColor' : 'none'} />
      )}
      <span className="sr-only">
        {isFav ? 'Quitar de favoritos' : 'Agregar a favoritos'}
      </span>
    </button>
  )
}
