import type { WebVisibility } from './types'

export const PUBLISH_CONFIRM_TITLE = 'Publicar en el sitio'
export const PUBLISH_CONFIRM_LABEL = 'Publicar'

/**
 * Lo que dice la confirmación de publicar, igual en la sección Vitrina y en el ☰ de la tarjeta. Publicar manda algo a
 * internet: si aun así no se va a ver (fase sin vitrina, subasta cerrada…), la confirmación dice por qué.
 */
export function publishConfirmMessage(visibility: WebVisibility): string {
  return visibility.blockers.length > 0
    ? `Esto lo manda a elimportadordevehiculos.com, público para cualquiera. Ojo: hoy no se vería igual — ${visibility.blockers
        .map((b) => b.label)
        .join(' ')}`
    : 'Esto lo manda a elimportadordevehiculos.com, donde lo ve cualquiera sin iniciar sesión. ¿Publicarlo?'
}
