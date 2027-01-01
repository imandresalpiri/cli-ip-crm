// @vitest-environment jsdom
import { act, type ComponentProps } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { IntentLink } from './intent-link'

/**
 * `IntentLink` pasa `prefetch={false}` a `next/link` hasta que hay intención y `prefetch={null}` (la precarga
 * de siempre) después. Que Next precargue de verdad con eso lo mide `e2e/precarga-con-intencion.spec.ts`.
 */

// El `prefetch` que recibe `next/link` no llega al DOM: se anota en un atributo.
vi.mock('next/link', () => ({
  default: ({
    prefetch,
    ...props
  }: ComponentProps<'a'> & { prefetch?: unknown }) => (
    <a data-prefetch={String(prefetch)} {...props} />
  ),
}))

;(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true

const INTENCIONES = [
  ['el mouse encima', 'onMouseEnter', 'mouseover'],
  ['el foco', 'onFocus', 'focusin'],
  ['el toque', 'onTouchStart', 'touchstart'],
] as const

describe('IntentLink', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  const link = () => container.querySelector('a')!
  const fire = (type: string) =>
    act(() => {
      link().dispatchEvent(new Event(type, { bubbles: true }))
    })

  it('sin intención no precarga', () => {
    act(() => root.render(<IntentLink href="/leads">Leads</IntentLink>))
    expect(link().dataset['prefetch']).toBe('false')
  })

  it.each(INTENCIONES)(
    'con %s precarga, y llama al manejador que recibió',
    (_, prop, event) => {
      const handler = vi.fn()
      act(() =>
        root.render(
          <IntentLink href="/leads" {...{ [prop]: handler }}>
            Leads
          </IntentLink>,
        ),
      )
      fire(event)
      expect(link().dataset['prefetch']).toBe('null')
      expect(handler).toHaveBeenCalledTimes(1)
    },
  )

  it('si cambia el destino, el nuevo espera su propia intención', () => {
    act(() => root.render(<IntentLink href="/leads?page=2">Más</IntentLink>))
    fire('mouseover')
    expect(link().dataset['prefetch']).toBe('null')
    act(() => root.render(<IntentLink href="/leads?page=3">Más</IntentLink>))
    expect(link().dataset['prefetch']).toBe('false')
  })
})
