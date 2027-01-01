import Image from 'next/image'
import { IntentLink } from '@/components/ui/intent-link'

interface LogoProps {
  href?: string
  className?: string
}

export function Logo({ href = '/', className }: LogoProps) {
  return (
    <IntentLink href={href} className="flex items-center">
      <Image
        className={`block dark:hidden ${className ?? ''}`}
        src="/img/logo-text.png"
        alt="Logo"
        width={150}
        height={40}
        priority
      />
      <Image
        className={`hidden dark:block ${className ?? ''}`}
        src="/img/logo-text-dark.png"
        alt="Logo"
        width={150}
        height={38}
        priority
      />
    </IntentLink>
  )
}
