import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  cleanupTarjetaFotos,
  seedTarjetaFotos,
  type TarjetaFotosFixture,
  type TarjetaKind,
  type TarjetaOrigin,
} from './fixtures/db'

/**
 * Las fotos de cada vehículo se pasan desde el listado y se abren en grande sin entrar a la ficha, en los cuatro
 * orígenes. Al abrir el listado se pide una foto por tarjeta; las demás, al tocar esa tarjeta.
 */

const ORIGINS: TarjetaOrigin[] = ['usa', 'china', 'oficina', 'dealer']

let fx: TarjetaFotosFixture

test.describe('', { tag: '@movil' }, () => {
  test.beforeAll(() => {
    fx = seedTarjetaFotos()
  })
  test.afterAll(() => {
    cleanupTarjetaFotos()
  })

  /** Las fotos sembradas que el navegador pidió (el query de cada una la identifica). */
  function watchPhotos(page: Page): Set<string> {
    const asked = new Set<string>()
    page.on('request', (request) => {
      const url = new URL(request.url())
      const tag = url.searchParams.get('e2e')
      if (tag?.startsWith('tarjeta-')) {
        asked.add(`${url.pathname}${url.search}`)
      }
    })
    return asked
  }

  function cardOf(
    page: Page,
    origin: TarjetaOrigin,
    kind: TarjetaKind,
  ): Locator {
    const link = page.getByRole('link', {
      name: `Ver ${fx[origin].cards[kind].name}`,
      exact: true,
    })
    return page
      .getByRole('main')
      .locator('div.relative.overflow-hidden')
      .filter({ has: link })
      .last()
  }

  const next = (card: Locator) =>
    card.getByRole('button', { name: 'Foto siguiente' })
  const previous = (card: Locator) =>
    card.getByRole('button', { name: 'Foto anterior' })
  const dot = (card: Locator, n: number) =>
    card.getByRole('button', { name: new RegExp(`^Ver la foto ${n} de`) })
  /** La foto que se ve: la única que no está `aria-hidden`. */
  const photoButton = (card: Locator) =>
    card.getByRole('button', { name: /^Ampliar la foto/ })
  const counter = (page: Page) => page.locator('.pswp__counter')
  const viewerImage = (page: Page) =>
    page.locator('.pswp__item[aria-hidden="false"] img.pswp__img').last()

  /**
   * Cierra el visor con Escape. Mientras dura su fundido de entrada PhotoSwipe ignora el teclado: se espera a que
   * llegue a opacidad 1 y a que el navegador despache el fin de la transición.
   */
  async function closeViewer(page: Page) {
    await expect(page.locator('.pswp')).toHaveCSS('opacity', '1')
    await page.evaluate(
      () =>
        new Promise((done) =>
          requestAnimationFrame(() => requestAnimationFrame(done)),
        ),
    )
    await page.keyboard.press('Escape')
    await expect(page.locator('.pswp')).toHaveCount(0)
  }

  async function openList(page: Page, origin: TarjetaOrigin) {
    const own = origin === 'usa' ? '' : `origen=${origin}&`
    await page.goto(`/vehiculos?${own}q=${encodeURIComponent(fx[origin].q)}`)
    // Las flechas de la de tres fotos ya están: en Dealer, las demás fotos llegan después de la lista.
    await expect(next(cardOf(page, origin, 'tres'))).toBeAttached()
    await expect(cardOf(page, origin, 'una')).toBeVisible()
  }

  /** La foto visible terminó de cargar (así el conteo de pedidos no corre antes que ellos). */
  async function expectPainted(card: Locator, src: string) {
    const img = card.locator(`img[src="${src}"]`)
    await expect(img).toBeVisible()
    await expect
      .poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth))
      .toBeGreaterThan(0)
  }

  /** El recuadro de la foto guarda su proporción: mide lo mismo que el de una tarjeta sin fotos. */
  async function expectSameFrame(card: Locator, empty: Locator) {
    const height = async (c: Locator) =>
      (await c.locator('[class*="group/carousel"]').boundingBox())!.height
    expect(await height(card)).toBeCloseTo(await height(empty), 0)
  }

  async function expectFicha(page: Page, origin: TarjetaOrigin, id: string) {
    await page.waitForURL(
      (url) => url.pathname === `/vehiculos/${origin}/${id}`,
    )
  }

  for (const origin of ORIGINS) {
    test(`${origin}: una foto por tarjeta al abrir; las demás al tocar esa tarjeta`, async ({
      page,
      isMobile,
    }) => {
      const asked = watchPhotos(page)
      const dealerPhotoQueries: string[] = []
      page.on('request', (r) => {
        if (r.url().includes('/rest/v1/dealer_vehicle_images')) {
          dealerPhotoQueries.push(r.url())
        }
      })
      await openList(page, origin)
      const { tres, una, rota } = fx[origin].cards
      const card = cardOf(page, origin, 'tres')
      for (const kind of ['tres', 'una', 'rota'] as const) {
        await cardOf(page, origin, kind).scrollIntoViewIfNeeded()
      }
      await expectPainted(card, tres.photos[0]!)
      await expectPainted(cardOf(page, origin, 'una'), una.photos[0]!)
      await expect(cardOf(page, origin, 'rota').locator('img')).toHaveCount(0)
      expect([...asked].sort()).toEqual(
        [tres.photos[0]!, una.photos[0]!, rota.photos[0]!].sort(),
      )
      await expectSameFrame(card, cardOf(page, origin, 'cero'))
      // Las fotos de la lista dealer: un solo pedido para toda la página, no uno por tarjeta.
      expect(dealerPhotoQueries).toHaveLength(origin === 'dealer' ? 1 : 0)

      if (isMobile) {
        await dot(card, 2).tap()
      } else {
        await card.hover()
        await photoButton(card).hover()
        await next(card).click()
      }
      await expect(dot(card, 2)).toHaveAttribute('aria-current', 'true')
      await expectPainted(card, tres.photos[1]!)
      // Sólo se pidieron las de la tarjeta tocada.
      expect([...asked].filter((u) => u.includes('-tres-')).sort()).toEqual(
        [...tres.photos].sort(),
      )
      expect(asked.size).toBe(5)
      // Con las vecinas ya cargadas (otra proporción), la tarjeta no salta.
      await expectSameFrame(card, cardOf(page, origin, 'cero'))
      expect(page.url()).toContain('/vehiculos?')
    })

    test(`${origin}: la foto abre el visor en la que se ve, Escape lo cierra y el resto de la tarjeta abre la ficha`, async ({
      page,
    }) => {
      await openList(page, origin)
      const { tres } = fx[origin].cards
      const card = cardOf(page, origin, 'tres')
      const listUrl = page.url()
      await dot(card, 2).click()
      await expectPainted(card, tres.photos[1]!)

      await photoButton(card).click()
      await expect(counter(page)).toHaveText('2 / 3')
      await expect(viewerImage(page)).toHaveAttribute('src', tres.photos[1]!)
      await closeViewer(page)
      expect(page.url()).toBe(listUrl)
      await expect(dot(card, 2)).toHaveAttribute('aria-current', 'true')

      const box = (await card.boundingBox())!
      await card.click({ position: { x: box.width / 2, y: box.height - 12 } })
      await expectFicha(page, origin, tres.id)
    })

    test(`${origin}: sin fotos abre la ficha, con una no hay flechas y una rota deja seguir`, async ({
      page,
      isMobile,
    }) => {
      await openList(page, origin)
      const { una, cero, rota } = fx[origin].cards

      const single = cardOf(page, origin, 'una')
      await expect(next(single)).toHaveCount(0)
      await expect(previous(single)).toHaveCount(0)
      await expect(dot(single, 1)).toHaveCount(0)
      await photoButton(single).click()
      await expect(viewerImage(page)).toHaveAttribute('src', una.photos[0]!)
      await closeViewer(page)

      const broken = cardOf(page, origin, 'rota')
      await broken.scrollIntoViewIfNeeded()
      await expect(photoButton(broken).locator('svg')).toBeVisible()
      if (isMobile) {
        await dot(broken, 2).tap()
      } else {
        await photoButton(broken).hover()
        await next(broken).click()
      }
      await expectPainted(broken, rota.photos[1]!)

      // El hueco sin fotos: el clic lo recibe el enlace de la tarjeta.
      const empty = cardOf(page, origin, 'cero')
      await expect(photoButton(empty)).toHaveCount(0)
      const box = (await empty.boundingBox())!
      await empty.click({ position: { x: box.width / 2, y: 60 } })
      await expectFicha(page, origin, cero.id)
    })

    test(`${origin}: con el teclado se pasan las fotos y se abre el visor`, async ({
      page,
      isMobile,
    }) => {
      test.skip(isMobile, 'sin teclado en el celular')
      await openList(page, origin)
      const { tres } = fx[origin].cards
      const card = cardOf(page, origin, 'tres')

      await expect(next(card)).toHaveCSS('opacity', '0')
      // De la foto a las flechas con Tab: se ven con el foco del teclado.
      await photoButton(card).focus()
      await page.keyboard.press('Tab')
      await expect(previous(card)).toBeFocused()
      await expect(previous(card)).toHaveCSS('opacity', '1')
      await page.keyboard.press('Tab')
      await expect(next(card)).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(dot(card, 2)).toHaveAttribute('aria-current', 'true')
      await page.keyboard.press('ArrowRight')
      await expect(dot(card, 3)).toHaveAttribute('aria-current', 'true')

      await page.keyboard.press('Shift+Tab')
      await page.keyboard.press('Shift+Tab')
      await expect(photoButton(card)).toBeFocused()
      await page.keyboard.press('ArrowRight')
      await expect(dot(card, 1)).toHaveAttribute('aria-current', 'true')
      await expect(photoButton(card)).toBeFocused()
      await expectPainted(card, tres.photos[0]!)

      await page.keyboard.press('Enter')
      await expect(counter(page)).toHaveText('1 / 3')
      await closeViewer(page)
      await expect(photoButton(card)).toBeFocused()
      expect(page.url()).toContain('/vehiculos?')
    })

    test(`${origin}: en el celular se desliza, y deslizar hacia abajo sigue bajando la página`, async ({
      page,
      context,
      isMobile,
    }) => {
      test.skip(!isMobile, 'gesto táctil')
      await openList(page, origin)
      const { tres } = fx[origin].cards
      const card = cardOf(page, origin, 'tres')
      await photoButton(card).evaluate((el) =>
        el.scrollIntoView({ block: 'center' }),
      )
      // Eventos táctiles de verdad: el desplazamiento lo hace el navegador, como con un dedo.
      const cdp = await context.newCDPSession(page)
      const swipe = async (dx: number, dy: number) => {
        const box = (await card.boundingBox())!
        const x = box.x + box.width / 2
        const y = box.y + 100
        const at = (type: 'touchStart' | 'touchMove', step: number) =>
          cdp.send('Input.dispatchTouchEvent', {
            type,
            touchPoints: [{ x: x + (dx * step) / 10, y: y + (dy * step) / 10 }],
          })
        await at('touchStart', 0)
        for (let step = 1; step <= 10; step++) {
          await at('touchMove', step)
        }
        await cdp.send('Input.dispatchTouchEvent', {
          type: 'touchEnd',
          touchPoints: [],
        })
      }

      await expect(next(card)).toHaveCSS('opacity', '0')
      await swipe(-220, 0)
      await expect(dot(card, 2)).toHaveAttribute('aria-current', 'true')
      await expectPainted(card, tres.photos[1]!)
      await swipe(220, 0)
      await expect(dot(card, 1)).toHaveAttribute('aria-current', 'true')

      // Vertical, empezando sobre la foto: se mueve la página y la foto no cambia. La tarjeta de tres es la última del
      // listado, así que hay recorrido hacia arriba (el dedo baja).
      const top = async () => (await card.boundingBox())!.y
      const before = await top()
      await swipe(0, 200)
      await expect.poll(async () => (await top()) - before).toBeGreaterThan(50)
      await expect(dot(card, 1)).toHaveAttribute('aria-current', 'true')
      await expect(page.locator('.pswp')).toHaveCount(0)
      expect(page.url()).toContain('/vehiculos?')
    })
  }
})
