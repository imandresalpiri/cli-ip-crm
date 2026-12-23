// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DateTimePicker } from './date-time-picker'

/**
 * El panel del calendario no se sale por el borde derecho de la ventana.
 *
 * Antes la posición sólo se acotaba a `innerWidth - 8`: con el campo en la columna derecha de un
 * cajón (Vence el *), el panel abría pegado al borde y su flecha de «mes siguiente» quedaba fuera
 * del viewport (e2e/documentos-vencidos.spec.ts:268, corrida de grupo 51228279006).
 * jsdom no tiene layout: el ancho del panel y el rectángulo del botón se fijan a mano.
 */
const PANEL_WIDTH = 300

describe('DateTimePicker: borde derecho', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
      function (this: Element) {
        const left = this instanceof HTMLButtonElement ? 950 : 0
        return {
          top: 100,
          bottom: 140,
          left,
          right: left + 70,
          x: left,
          y: 100,
          width: 70,
          height: 40,
          toJSON: () => ({}),
        }
      },
    )
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(
      PANEL_WIDTH,
    )
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    vi.restoreAllMocks()
  })

  it('un campo pegado a la derecha abre el panel entero dentro de la ventana', () => {
    act(() => {
      root.render(<DateTimePicker mode="date" />)
    })
    act(() =>
      container
        .querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]')!
        .click(),
    )
    const panel = document.body.querySelector<HTMLElement>('[role="dialog"]')!
    const left = parseFloat(panel.style.left)
    expect(left + PANEL_WIDTH).toBeLessThanOrEqual(window.innerWidth - 8)
  })
})
