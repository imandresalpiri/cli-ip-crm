import { expect, test, type Page } from '@playwright/test'
import { LIVE_COOKIE, LIVE_ON } from '../src/lib/layout/live-shared'
import {
  cleanupDetalleOtros,
  cleanupDetalleUsaFixture,
  createDetalleOtros,
  createDetalleUsaFixture,
  type DetalleOtrosFixture,
  type DetalleUsaFixture,
} from './fixtures/db'
import { openDealerDrawer } from './fixtures/dealer-catalog-drawer'
import { cleanupVinLiveQuote, seedVinLiveQuote } from './fixtures/vin-live'

/**
 * Con el Modo Live encendido el VIN se ve sólo en sus últimos 4 caracteres, en las fichas de vehículo y en los drawers y
 * detalles de Vehículos y Cotizaciones; apagado, entero.
 */
test.describe.configure({ mode: 'serial' })

let usa: DetalleUsaFixture
let others: DetalleOtrosFixture
let quoteId: string

test.beforeAll(() => {
  cleanupVinLiveQuote()
  usa = createDetalleUsaFixture()
  others = createDetalleOtros()
  quoteId = seedVinLiveQuote(usa.vehicleId)
})

test.afterAll(() => {
  cleanupVinLiveQuote()
  cleanupDetalleUsaFixture(usa)
  cleanupDetalleOtros()
})

function masked(vin: string): string {
  return '•'.repeat(vin.length - 4) + vin.slice(-4)
}

async function turnLiveOn(page: Page, baseURL: string | undefined) {
  await page
    .context()
    .addCookies([{ name: LIVE_COOKIE, value: LIVE_ON, url: baseURL! }])
}

/** Lo que el servidor dibujó: su respuesta sin los `<script>`, donde viajan los datos que piden los componentes de cliente. */
async function drawnHtml(page: Page, path: string): Promise<string> {
  const response = await page.request.get(path)
  expect(response.ok()).toBe(true)
  return (await response.text()).replace(
    /<script\b[^>]*>[\s\S]*?<\/script>/gi,
    '',
  )
}

/** Con el Live hay una ventana de cámara flotante que en 390 px tapa la página. */
async function minimizeCamera(page: Page) {
  await page.getByRole('button', { name: 'Minimizar cámara' }).click()
}

function fichas() {
  return [
    { path: `/vehiculos/usa/${usa.vehicleId}`, vin: usa.vin },
    { path: `/vehiculos/oficina/${others.office.id}`, vin: others.office.vin },
    { path: `/vehiculos/dealer/${others.dealer.id}`, vin: others.dealer.vin },
  ]
}

test.describe('las fichas', { tag: '@movil' }, () => {
  test('con el Live, el HTML ya llega censurado', async ({ page, baseURL }) => {
    await turnLiveOn(page, baseURL)
    for (const { path, vin } of fichas()) {
      const html = await drawnHtml(page, path)
      expect(html).toContain(`VIN: ${masked(vin)}`)
      expect(html).not.toContain(vin)

      await page.goto(path)
      await expect(
        page.getByRole('main').getByText(`VIN: ${masked(vin)}`),
      ).toBeVisible()
      await expect(page.getByText(vin)).toHaveCount(0)
    }
  })

  test('sin el Live, el VIN se ve entero', async ({ page }) => {
    for (const { path, vin } of fichas()) {
      expect(await drawnHtml(page, path)).toContain(`VIN: ${vin}`)
      await page.goto(path)
      await expect(
        page.getByRole('main').getByText(`VIN: ${vin}`),
      ).toBeVisible()
    }
  })

  test('el toggle con la ficha abierta censura y descubre sin recargar', async ({
    page,
  }) => {
    await page.goto(`/vehiculos/usa/${usa.vehicleId}`)
    const main = page.getByRole('main')
    await expect(main.getByText(`VIN: ${usa.vin}`)).toBeVisible()
    // Una recarga borraría esta marca.
    await page.evaluate(() =>
      document.body.setAttribute('data-sin-recarga', ''),
    )

    const profileMenu = page.getByRole('banner').getByRole('button').last()
    await profileMenu.click()
    await page.getByRole('button', { name: 'Activar modo live' }).click()
    await expect(main.getByText(`VIN: ${masked(usa.vin)}`)).toBeVisible()
    await expect(page.getByText(usa.vin)).toHaveCount(0)

    await minimizeCamera(page)
    await profileMenu.click()
    await page.getByRole('button', { name: 'Desactivar modo live' }).click()
    await expect(main.getByText(`VIN: ${usa.vin}`)).toBeVisible()
    await expect(page.locator('body[data-sin-recarga]')).toHaveCount(1)
  })
})

test.describe('los drawers y detalles con el Live', { tag: '@movil' }, () => {
  test.beforeEach(async ({ page, baseURL }) => {
    await turnLiveOn(page, baseURL)
  })

  test('el resumen del drawer de cotizaciones', async ({ page }) => {
    await page.goto(`/cotizaciones?quote=${quoteId}`)
    const drawer = page.getByRole('dialog')
    await expect(drawer.getByText(`VIN ${masked(usa.vin)}`)).toBeVisible()
    await expect(page.getByText(usa.vin)).toHaveCount(0)
  })

  test('el detalle del vehículo USA en el cotizador', async ({ page }) => {
    await page.goto(`/cotizaciones/${quoteId}/editar`)
    await minimizeCamera(page)
    await page.getByTestId('quote-vehicle-post-button').click()
    const drawer = page.getByRole('dialog', { name: 'Vehículo' })
    await drawer
      .getByRole('button', { name: 'Ver detalle', exact: true })
      .click()
    const vin = page.getByText(masked(usa.vin))
    await expect(vin).toBeVisible()
    await expect(page.getByText(usa.vin)).toHaveCount(0)
    // La celda no corta la máscara: los 4 visibles se leen también en móvil.
    expect(await vin.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
  })

  test('el detalle de Oficina en el cotizador', async ({ page }) => {
    await page.goto('/cotizaciones/nuevo?source=office')
    await minimizeCamera(page)
    await page.getByTestId('quote-vehicle-post-button').click()
    const drawer = page.getByRole('dialog', { name: 'Vehículo de oficina' })
    await drawer
      .getByPlaceholder('Buscar en el catálogo…')
      .fill(others.office.name)
    await drawer
      .getByRole('button', { name: others.office.name })
      .getByRole('button', { name: 'Ver detalle', exact: true })
      .click()
    await expect(drawer.getByText(masked(others.office.vin))).toBeVisible()
    await expect(page.getByText(others.office.vin)).toHaveCount(0)
  })

  test('el detalle del catálogo dealer en el cotizador', async ({ page }) => {
    await page.goto('/cotizaciones/nuevo?source=dealer')
    await minimizeCamera(page)
    await expect(page.getByTestId('dealer-pair-heading')).toBeVisible()
    const drawer = await openDealerDrawer(page)
    await drawer
      .getByPlaceholder('Buscar por título, marca, VIN, dealer…')
      .fill(others.dealer.title)
    await drawer
      .getByTestId('dealer-picker-card')
      .filter({ hasText: others.dealer.title })
      .getByRole('button', { name: 'Ver detalle', exact: true })
      .click()
    const detail = drawer.getByTestId('dealer-picker-detail')
    await expect(detail.getByText(masked(others.dealer.vin))).toBeVisible()
    await expect(page.getByText(others.dealer.vin)).toHaveCount(0)
  })
})
