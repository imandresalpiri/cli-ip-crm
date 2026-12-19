import Link from 'next/link'
import { cn } from '@/lib/utils'

/**
 * El enlace de una tarjeta de listado: va en el título y su `::after` cubre la tarjeta, que tiene que ser
 * `relative`. Al ser un enlace de verdad, Ctrl/Cmd+click y el botón del medio abren en otra pestaña. Lo que
 * dentro de la tarjeta tenga `title` va con `relative z-10` para no perder su tooltip.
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
        'outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-(--color-copper) focus-visible:after:ring-inset',
        className,
      )}
    >
      {children}
    </Link>
  )
}
