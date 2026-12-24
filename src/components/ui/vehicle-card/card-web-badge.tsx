import Link from 'next/link'
import {
  PublishedBadge,
  type WebVisibility,
} from '@/components/ui/publish-to-web'

/**
 * «En la web» / «No se ve» / «Fuera de la web» de una tarjeta. Con `vitrinaHref` es un enlace a la sección Vitrina de la ficha
 * (quien no tiene `vehicles.showcase.write` no ve esa sección y para él no lleva clic: va `null`). Va sobre el enlace que cubre la
 * tarjeta (`z-10`), y un enlace de verdad: ningún botón dentro de un enlace.
 */
export function CardWebBadge({
  visibility,
  vitrinaHref,
  name,
}: {
  visibility: WebVisibility
  vitrinaHref: string | null
  name: string
}) {
  const badge = (
    <PublishedBadge visibility={visibility} className="!text-[0.65rem]" />
  )
  if (vitrinaHref == null) {
    return <span className="relative z-10">{badge}</span>
  }
  return (
    <Link
      href={vitrinaHref}
      prefetch={false}
      aria-label={`Ir a la Vitrina de ${name}`}
      className="relative z-10 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-(--color-copper)"
    >
      {badge}
    </Link>
  )
}
