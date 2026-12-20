import { describe, expect, it } from 'vitest'

import { cuerpoCumple, esDeInterfaz } from './interfaz.mjs'

const IMG =
  'https://raw.githubusercontent.com/cuenta/repo/abc123/despues-leads-390.png'

describe('esDeInterfaz', () => {
  it('un .tsx o un .css de src/, sin contar pruebas', () => {
    expect(esDeInterfaz('src/app/(dashboard)/leads/page.tsx')).toBe(true)
    expect(esDeInterfaz('src/app/globals.css')).toBe(true)
    expect(esDeInterfaz('src/features/leads/components/lead-card.tsx')).toBe(
      true,
    )
    expect(esDeInterfaz('src/components/ui/x-cell.test.tsx')).toBe(false)
    expect(esDeInterfaz('src/components/__tests__/x.tsx')).toBe(false)
    expect(esDeInterfaz('src/features/leads/lib/x.ts')).toBe(false)
    expect(esDeInterfaz('e2e/x.spec.ts')).toBe(false)
    expect(esDeInterfaz('scripts/appraisal-verify-entry.tsx')).toBe(false)
  })
})

describe('cuerpoCumple', () => {
  it('la tabla de capturas.mjs en la sección, o una imagen en markdown', () => {
    expect(
      cuerpoCumple(
        `## Capturas\n\n| a | b |\n| --- | --- |\n| x | <img src="${IMG}" width="195"> |`,
      ),
    ).toBe(true)
    expect(
      cuerpoCumple(`### Capturas\r\n\r\n![x](${IMG})\r\n\r\n## Otra cosa`),
    ).toBe(true)
  })

  it('una línea con motivo alcanza', () => {
    expect(
      cuerpoCumple('## Qué\n\nSin capturas: no cambia ninguna pantalla'),
    ).toBe(true)
  })

  it('sin imagen, fuera de la sección, de otro sitio, comentada o sin motivo, no', () => {
    for (const cuerpo of [
      '',
      '## Capturas\n\npendientes',
      `## Cambios\n\n![x](${IMG})`,
      `## Capturas\n\n## Después\n\n![x](${IMG})`,
      '## Capturas\n\n![x](https://ejemplo.test/despues-leads-390.png)',
      `## Capturas\n\n<!-- ![x](${IMG}) -->`,
      'Sin capturas:',
      'Sin capturas: <motivo>',
      'Se publicó Sin capturas: porque sí',
    ]) {
      expect(cuerpoCumple(cuerpo), cuerpo).toBe(false)
    }
  })
})
