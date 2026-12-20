// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PhotoCarousel } from './photo-carousel'

vi.mock('./photo-swipe-viewer', () => ({
  PhotoSwipeViewer: ({ index }: { index: number }) => (
    <div data-testid="visor">{index}</div>
  ),
}))

const FOTOS = [
  '/a.jpg',
  '/b.jpg',
  '/c.jpg',
  '/d.jpg',
  '/e.jpg',
  '/f.jpg',
  '/g.jpg',
]

describe('PhotoCarousel', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    // jsdom no descarga imágenes y las da por completas sin tamaño, que el carrusel lee como rotas.
    vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(
      false,
    )
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  function render(images: string[]) {
    act(() => {
      root.render(
        <PhotoCarousel
          images={images}
          alt="Hilux"
          fallback={<span data-testid="icono" />}
        />,
      )
    })
  }

  const sources = () =>
    [...container.querySelectorAll('img')].map((i) => i.getAttribute('src'))
  const button = (label: string) =>
    container.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!
  const click = (el: Element) => act(() => (el as HTMLElement).click())
  const currentDot = () =>
    container.querySelector('[aria-current="true"]')?.getAttribute('aria-label')
  const visor = () =>
    container.querySelector('[data-testid="visor"]')?.textContent

  function pointerMove(pointerType: string) {
    const event = new MouseEvent('pointermove', { bubbles: true })
    Object.defineProperty(event, 'pointerType', { value: pointerType })
    act(() => {
      container.querySelector('img')!.dispatchEvent(event)
    })
  }

  it('sin fotos: el ícono y ningún botón', () => {
    render([])
    expect(container.querySelector('[data-testid="icono"]')).not.toBeNull()
    expect(container.querySelectorAll('button')).toHaveLength(0)
  })

  it('una sola foto: sin flechas ni puntos', () => {
    render(['/a.jpg'])
    expect(container.querySelectorAll('button')).toHaveLength(1)
    expect(button('Ampliar la foto de Hilux')).not.toBeNull()
  })

  it('al montar pide sólo la primera, con carga diferida', () => {
    render(FOTOS)
    expect(sources()).toEqual(['/a.jpg'])
    expect(container.querySelector('img')!.getAttribute('loading')).toBe('lazy')
  })

  it('el mouse encima pide las vecinas; el dedo que baja la página, no', () => {
    render(FOTOS)
    pointerMove('touch')
    expect(sources()).toEqual(['/a.jpg'])
    pointerMove('mouse')
    expect(sources()).toEqual(['/a.jpg', '/b.jpg', '/g.jpg'])
  })

  it('las flechas pasan y dan la vuelta', () => {
    render(FOTOS)
    click(button('Foto siguiente'))
    expect(currentDot()).toBe('Ver la foto 2 de 7')
    expect(sources()).toContain('/c.jpg')
    click(button('Foto anterior'))
    click(button('Foto anterior'))
    expect(currentDot()).toBe('Ver la foto 7 de 7')
    expect(visor()).toBeUndefined()
  })

  it('las flechas del teclado también pasan y el foco sigue a la foto', () => {
    render(FOTOS)
    const first = button('Ampliar la foto 1 de 7 de Hilux')
    act(() => first.focus())
    act(() => {
      first.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }),
      )
    })
    expect(currentDot()).toBe('Ver la foto 2 de 7')
    expect(document.activeElement?.getAttribute('aria-label')).toBe(
      'Ampliar la foto 2 de 7 de Hilux',
    )
  })

  it('a lo sumo cinco puntos, y siempre el de la foto que se ve', () => {
    render(FOTOS)
    const dots = () =>
      [...container.querySelectorAll('button[aria-label^="Ver la foto"]')].map(
        (d) => d.getAttribute('aria-label'),
      )
    expect(dots()).toHaveLength(5)
    click(button('Foto anterior'))
    expect(dots()[0]).toBe('Ver la foto 3 de 7')
    expect(currentDot()).toBe('Ver la foto 7 de 7')
  })

  it('la foto abre el visor en la que se está viendo', () => {
    render(FOTOS)
    click(button('Foto siguiente'))
    click(button('Ampliar la foto 2 de 7 de Hilux'))
    expect(visor()).toBe('1')
  })

  it('una foto que no carga deja el ícono y se puede seguir', () => {
    render(FOTOS)
    act(() => {
      container.querySelector('img')!.dispatchEvent(new Event('error'))
    })
    expect(container.querySelector('[data-testid="icono"]')).not.toBeNull()
    click(button('Foto siguiente'))
    expect(sources()).toContain('/b.jpg')
    expect(currentDot()).toBe('Ver la foto 2 de 7')
  })
})
