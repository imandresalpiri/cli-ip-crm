import Link from 'next/link'
import { cn } from '@/lib/utils'

/**
 * El enlace de una tarjeta de listado: va en el título y su `::after` cubre la tarjeta, que tiene que ser
 * `relative`. Al ser un enlace de verdad, Ctrl/Cmd+click y el botón del medio abren en otra pestaña. Lo que
 * dentro de la tarjeta tenga `title` va con `relative z-10` para no perder su tooltip. El aro de foco va en
 * `::before`, por encima de todo, para que no lo tape la foto (`PhotoCarousel`).
 */
export function CardLink({
  href,
  label,
  className,
  children,
}: {
  href: string
  label: string
  className?: string | undefined
  children: React.ReactNode
}) {
  return (
    <Link
      href={href}
      prefetch={false}
      aria-label={label}
      className={cn(
        'outline-none after:absolute after:inset-0 focus-visible:before:pointer-events-none focus-visible:before:absolute focus-visible:before:inset-0 focus-visible:before:z-30 focus-visible:before:ring-2 focus-visible:before:ring-(--color-copper) focus-visible:before:ring-inset',
        className,
      )}
    >
      {children}
    </Link>
  )
}
