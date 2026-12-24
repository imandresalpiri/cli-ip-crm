import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  cleanupDealerVehicles,
  cleanupDrawerCotizar,
  cleanupOrigenFotos,
  createOrigenFotosFixture,
  DEALER_VEHICLE_PREFIX,
  seedDealerVehicle,
  seedDealerVehicles,
  seedDrawerCotizarVehicle,
  seedOrigenFotosChinaPage,
  trashShowcaseVehicle,
  type OrigenFotosFixture,
} from './fixtures/db'

/**
 * Un clic en un vehículo de cualquiera de los cuatro listados abre su página, y volver —con el enlace de la ficha o con
 * Atrás— deja el listado donde estaba: origen, filtros y página. Los enlaces viejos que abrían un drawer
 * (`?vehiculo=`, `?cvid=`, `?ovid=`, `?dvid=`) redirigen a la página.
 */

const DEALER_PAGED = `${DEALER_VEHICLE_PREFIX} abrir lote`
const NOWHERE = '00000000-0000-4000-8000-000000000000'
const ORIGINS = ['usa', 'china', 'oficina', 'dealer'] as const
type Origin = (typeof ORIGINS)[number]

const BACK_LABEL: Record<Origin, string> = {
  usa: 'Inventario',
  china: 'Catálogo China',
  oficina: 'Vehículos en oficina',
  dealer: 'Catálogo dealer',
}

let fx: OrigenFotosFixture
let china: { q: string; ids: string[] }
let targets: Record<Origin, { id: string; name: string }>

test.describe('', { tag: '@movil' }, () => {
  test.beforeAll(() => {
    cleanupDrawerCotizar()
    cleanupDealerVehicles()
    fx = createOrigenFotosFixture()
    china = seedOrigenFotosChinaPage(fx, 12)
    const usa = seedDrawerCotizarVehicle()
    const dealerName = `${DEALER_VEHICLE_PREFIX} abrir ficha`
    targets = {
      usa,
      china: { id: fx.ids.chinaVehicle, name: fx.names.china },
      oficina: { id: fx.ids.officeVehicle, name: fx.names.office },
      dealer: {
        id: seedDealerVehicle({ title: dealerName, priceNewUsd: 9000 }),
        name: dealerName,
      },
    }
    seedDealerVehicles({
      prefix: DEALER_PAGED,
      count: 14,
      firstAt: '2031-01-01T00:00:00Z',
    })
  })
  test.afterAll(() => {
    cleanupDrawerCotizar()
    cleanupDealerVehicles()
    cleanupOrigenFotos()
  })

  function listUrl(origin: Origin, q: string): string {
    const own = origin === 'usa' ? '' : `origen=${origin}&`
    return `/vehiculos?${own}q=${encodeURIComponent(q)}`
  }

  function cardLink(page: Page, name: string): Locator {
    return page.getByRole('link', { name: `Ver ${name}`, exact: true })
  }

  function card(page: Page, name: string): Locator {
    return page
      .locator('div.relative.overflow-hidden')
      .filter({ has: cardLink(page, name) })
      .last()
  }

  /** El clic cae al pie (ni el nombre ni las fotos, que abren el visor): el resto de la card es el enlace. */
  async function clickCard(
    page: Page,
    name: string,
    options: Parameters<Locator['click']>[0] = {},
  ) {
    const target = card(page, name)
    await expect(target).toBeVisible()
    const box = (await target.boundingBox())!
    await target.click({
      position: { x: box.width / 2, y: box.height - 12 },
      ...options,
    })
  }

  async function expectFicha(page: Page, origin: Origin, id: string) {
    await page.waitForURL(
      (url) => url.pathname === `/vehiculos/${origin}/${id}`,
    )
  }

  async function expectHeading(page: Page, name: string) {
    await expect(
      page.getByRole('main').getByRole('heading', { level: 1 }),
    ).toContainText(name)
  }

  function backLink(page: Page, origin: Origin): Locator {
    return page
      .getByRole('main')
      .getByRole('link', { name: BACK_LABEL[origin], exact: true })
  }

  /** El listado con lo que tenía en la URL y la card a la vista, marcada como vista (las de dealer no llevan la marca). */
  async function expectList(
    page: Page,
    name: string,
    params: Record<string, string>,
  ) {
    await page.waitForURL((url) => url.pathname === '/vehiculos')
    await expect(card(page, name)).toBeVisible()
    if (params['origen'] !== 'dealer') {
      await expect(card(page, name)).toContainText(/visto/i)
    }
    const search = new URL(page.url()).searchParams
    for (const [key, value] of Object.entries(params)) {
      expect(search.get(key), key).toBe(value)
    }
  }

  for (const origin of ORIGINS) {
    test(`${origin}: el clic en la card abre la página, y «Volver» y Atrás dejan el listado como estaba`, async ({
      page,
    }) => {
      const { id, name } = targets[origin]
      const params = {
        q: name,
        ...(origin === 'usa' ? {} : { origen: origin }),
      }
      await page.goto(listUrl(origin, name))

      await clickCard(page, name)
      await expectFicha(page, origin, id)
      await expectHeading(page, name)
      await backLink(page, origin).click()
      await expectList(page, name, params)

      await clickCard(page, name)
      await expectFicha(page, origin, id)
      await page.goBack()
      await expectList(page, name, params)
    })
  }

  test('Ctrl+clic y el botón central abren la ficha en otra pestaña', async ({
    page,
    context,
    isMobile,
  }) => {
    test.skip(isMobile, 'sin teclado ni botón central en el celular')
    for (const origin of ORIGINS) {
      const { id, name } = targets[origin]
      await page.goto(listUrl(origin, name))
      await expect(card(page, name)).toBeVisible()
      const here = page.url()

      for (const options of [
        { modifiers: ['ControlOrMeta' as const] },
        { button: 'middle' as const },
      ]) {
        const [tab] = await Promise.all([
          context.waitForEvent('page'),
          clickCard(page, name, options),
        ])
        await expectFicha(tab, origin, id)
        await tab.close()
        expect(page.url()).toBe(here)
      }
    }
  })

  test('China: volver desde la segunda página deja la segunda página', async ({
    page,
  }) => {
    await page.goto(listUrl('china', china.q))
    await page.getByRole('button', { name: /Siguiente/ }).click()
    await expect(page).toHaveURL(/page=2/)
    const link = page.getByRole('link', { name: new RegExp(`^Ver ${china.q}`) })
    await expect(link).toHaveCount(2)
    const name = (await link.first().getAttribute('aria-label'))!.slice(4)
    const params = { origen: 'china', q: china.q, page: '2' }

    await clickCard(page, name)
    await page.waitForURL(/\/vehiculos\/china\//)
    await backLink(page, 'china').click()
    await expectList(page, name, params)

    await clickCard(page, name)
    await page.waitForURL(/\/vehiculos\/china\//)
    await page.goBack()
    await expectList(page, name, params)
  })

  test('Dealer: volver desde una ficha del segundo lote deja los dos lotes', async ({
    page,
  }) => {
    const cards = page.getByTestId('dealer-vehicle-card')
    await page.goto(listUrl('dealer', DEALER_PAGED))
    await expect(cards).toHaveCount(12)
    await page.getByRole('button', { name: 'Cargar más' }).click()
    await expect(cards).toHaveCount(14)
    await expect(page).toHaveURL(/page=2/)
    const name = `${DEALER_PAGED} 014`
    const params = { origen: 'dealer', q: DEALER_PAGED, page: '2' }

    await clickCard(page, name)
    await page.waitForURL(/\/vehiculos\/dealer\//)
    await backLink(page, 'dealer').click()
    await expectList(page, name, params)
    await expect(cards).toHaveCount(14)

    await clickCard(page, name)
    await page.waitForURL(/\/vehiculos\/dealer\//)
    await page.goBack()
    await expectList(page, name, params)
    await expect(cards).toHaveCount(14)
  })

  test('los enlaces viejos abren la página del vehículo en la misma pestaña', async ({
    page,
  }) => {
    // `fotos` ya no es una sección (las fotos van en la columna 1): el enlace abre la ficha en Resumen, sin error.
    const OLD: Record<Origin, { query: string; vtab: string; tab: RegExp }> = {
      usa: {
        query: `vehiculo=${targets.usa.id}&vtab=cotizaciones`,
        vtab: 'cotizaciones',
        tab: /Cotizaciones/,
      },
      china: {
        query: `origen=china&cvid=${targets.china.id}&ctab=ficha`,
        vtab: 'ficha',
        tab: /Ficha técnica/,
      },
      oficina: {
        query: `origen=oficina&ovid=${targets.oficina.id}&otab=fotos`,
        vtab: 'fotos',
        tab: /Resumen/,
      },
      dealer: {
        query: `origen=dealer&dvid=${targets.dealer.id}&dtab=cotizaciones`,
        vtab: 'cotizaciones',
        tab: /Cotizaciones/,
      },
    }
    for (const origin of ORIGINS) {
      const { query, vtab, tab } = OLD[origin]
      await page.goto(`/vehiculos?${query}`)
      await expectFicha(page, origin, targets[origin].id)
      await expectHeading(page, targets[origin].name)
      expect(new URL(page.url()).searchParams.get('vtab')).toBe(vtab)
      await expect(
        page
          .getByRole('navigation', { name: /^Secciones de/ })
          .getByRole('button', { name: tab }),
      ).toHaveAttribute('aria-current', 'true')
    }

    // Con filtros, «Volver» va al listado filtrado.
    const q = encodeURIComponent(targets.china.name)
    await page.goto(`/vehiculos?origen=china&q=${q}&cvid=${targets.china.id}`)
    await expectFicha(page, 'china', targets.china.id)
    await backLink(page, 'china').click()
    await page.waitForURL((url) => url.pathname === '/vehiculos')
    expect(new URL(page.url()).searchParams.get('q')).toBe(targets.china.name)
    await expect(card(page, targets.china.name)).toBeVisible()
  })

  test('enlace viejo con un id inválido: el listado; inexistente o en la papelera: no encontrado', async ({
    page,
  }) => {
    const notFound = page.getByRole('heading', { name: 'Página no encontrada' })

    await page.goto(`${listUrl('usa', targets.usa.name)}&vehiculo=no-es-un-id`)
    expect(new URL(page.url()).pathname).toBe('/vehiculos')
    await expect(card(page, targets.usa.name)).toBeVisible()
    await expect(notFound).toHaveCount(0)

    await page.goto(`/vehiculos?vehiculo=${NOWHERE}`)
    await expectFicha(page, 'usa', NOWHERE)
    await expect(notFound).toBeVisible()

    const trashed = china.ids.at(-1)!
    trashShowcaseVehicle('catalog_vehicles', trashed)
    await page.goto(`/vehiculos?origen=china&cvid=${trashed}`)
    await expectFicha(page, 'china', trashed)
    await expect(notFound).toBeVisible()
  })

  test('USA: «Cotizar» de la cabecera lleva el vehículo y vuelve a la ficha y al listado', async ({
    page,
  }) => {
    const { id, name } = targets.usa
    await page.goto(listUrl('usa', name))
    await clickCard(page, name)
    await expectFicha(page, 'usa', id)
    const list = new URL(page.url()).searchParams.get('returnTo')!
    expect(list).toContain('q=')

    await page
      .getByRole('main')
      .getByRole('link', { name: 'Cotizar', exact: true })
      .click()
    await page.waitForURL(/\/cotizaciones\/nuevo\?/)
    const url = new URL(page.url())
    expect(url.searchParams.get('vehicle_id')).toBe(id)
    const back = new URL(url.searchParams.get('returnTo')!, url.origin)
    expect(back.pathname).toBe(`/vehiculos/usa/${id}`)
    expect(back.searchParams.get('returnTo')).toBe(list)
  })

  for (const origin of ['china', 'oficina'] as const) {
    test(`${origin}: salir de la ficha con el precio sin guardar avisa; guardado, no`, async ({
      page,
    }) => {
      const back = `/vehiculos?origen=${origin}`
      const url = `/vehiculos/${origin}/${targets[origin].id}?returnTo=${encodeURIComponent(back)}`
      const main = page.getByRole('main')
      const warning = page.getByRole('heading', { name: 'Cambios sin guardar' })
      const price = main.locator('input[type="number"]').first()
      // El `Modal` va en un portal al final de `body`: su botón es el último con ese nombre.
      const confirm = (name: string) =>
        page.getByRole('button', { name, exact: true }).last()

      await page.goto(url)
      await main.getByRole('button', { name: 'Editar precio' }).click()
      await price.fill('12345')

      await backLink(page, origin).click()
      await expect(warning).toBeVisible()
      await confirm('Cancelar').click()
      await expect(warning).toHaveCount(0)
      expect(new URL(page.url()).pathname).toBe(
        `/vehiculos/${origin}/${targets[origin].id}`,
      )
      await expect(price).toHaveValue('12345')

      await backLink(page, origin).click()
      await confirm('Descartar').click()
      await page.waitForURL((u) => u.pathname + u.search === back)

      await page.goto(url)
      await main.getByRole('button', { name: 'Editar precio' }).click()
      await price.fill('23456')
      await main.getByRole('button', { name: 'Guardar', exact: true }).click()
      await expect(
        main.getByRole('button', { name: 'Editar precio' }),
      ).toBeVisible()
      await backLink(page, origin).click()
      await page.waitForURL((u) => u.pathname + u.search === back)
      await expect(warning).toHaveCount(0)
    })
  }
})
