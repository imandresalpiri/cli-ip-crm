import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  cleanupVehiculosFiltros,
  seedVehiculosFiltros,
  type VehiculosFiltrosFixture,
} from './fixtures/vehiculos-filtros'

/**
 * El panel de filtros del inventario: en USA, cinco grupos en orden, un solo precio (compra inmediata y, sin ella, valor de
 * mercado) y buscador en las listas de la ficha técnica; China, buscador también en marca y ficha técnica. Corre con la barra
 * lateral en escritorio y con la hoja inferior en 390 px (`movil`).
 */

let fx: VehiculosFiltrosFixture

function cardLink(page: Page, name: string): Locator {
  return page.getByRole('link', { name: `Ver ${name}`, exact: true })
}

async function gotoList(page: Page, extra = ''): Promise<void> {
  await page.goto(`/vehiculos?q=${encodeURIComponent(fx.q)}${extra}`)
}

/** En escritorio, la barra lateral; en el móvil, la hoja «Filtros». */
async function openPanel(page: Page, isMobile: boolean): Promise<Locator> {
  if (isMobile) {
    await page.locator('button:has(svg.lucide-sliders-horizontal)').click()
    return page.getByRole('dialog', { name: 'Filtros' })
  }
  return page
    .locator('aside')
    .filter({ has: page.getByRole('button', { name: 'Ocultar filtros' }) })
}

async function openGroup(panel: Locator, label: string): Promise<void> {
  const group = panel.locator('details').filter({
    has: panel.page().locator('summary', { hasText: label }),
  })
  if (!(await group.evaluate((d) => (d as HTMLDetailsElement).open))) {
    await group.locator('summary').click()
  }
}

/** Escribe un extremo del precio y lo confirma; espera a que la URL lo tome. */
async function commitPrice(
  page: Page,
  panel: Locator,
  side: 'mínimo' | 'máximo',
  value: string,
): Promise<void> {
  const input = panel.getByLabel(`Precio (USD) — ${side}`, { exact: true })
  await input.fill(value)
  await input.press('Enter')
  const param = side === 'mínimo' ? 'precio_min' : 'precio_max'
  await expect(page).toHaveURL(new RegExp(`${param}=${value}`))
}

/** Cuáles de los cuatro vehículos sembrados se ven (y que el resto no). */
async function expectCards(page: Page, visible: string[]): Promise<void> {
  const all = [fx.soloMercado, fx.compraCara, fx.compraEnRango, fx.sinPrecio]
  for (const name of all) {
    await expect(cardLink(page, name)).toHaveCount(
      visible.includes(name) ? 1 : 0,
    )
  }
}

test.describe('filtros del inventario', { tag: '@movil' }, () => {
  test.beforeAll(() => {
    fx = seedVehiculosFiltros()
  })
  test.afterAll(() => {
    cleanupVehiculosFiltros()
  })

  test('el panel de USA muestra los cinco grupos en orden y nada de logística', async ({
    page,
    isMobile,
  }) => {
    await gotoList(page)
    const panel = await openPanel(page, isMobile)
    await expect(panel.locator('details > summary')).toHaveText([
      'Precio',
      'Año, millaje y condición',
      'Subasta',
      'Estado actual',
      'Ficha técnica',
    ])
    await expect(panel.getByLabel('Año — mínimo')).toBeVisible()
    await expect(panel.getByRole('button', { name: 'Con llave' })).toBeVisible()
    for (const gone of [
      'Puerto',
      'Cliente asignado',
      'Compra inmediata (USD)',
      'Valor de mercado (USD)',
    ]) {
      await expect(panel.getByText(gone, { exact: true })).toHaveCount(0)
    }
  })

  test('«Precio» filtra por compra inmediata y, sin ella, por valor de mercado', async ({
    page,
    isMobile,
  }) => {
    await gotoList(page)
    const panel = await openPanel(page, isMobile)
    await commitPrice(page, panel, 'mínimo', '10000')
    await expectCards(page, [fx.soloMercado, fx.compraCara, fx.compraEnRango])
    await commitPrice(page, panel, 'máximo', '20000')
    await expectCards(page, [fx.soloMercado, fx.compraEnRango])
    await expect(page.getByText('Precio (USD): $10000 – $20000')).toBeVisible()
  })

  test('sólo máximo, y un rango que nadie cumple', async ({ page }) => {
    await gotoList(page, '&precio_max=13000')
    await expectCards(page, [fx.compraEnRango])
    await gotoList(page, '&precio_min=900000000')
    await expect(page.getByText('No hay vehículos')).toBeVisible()
  })

  test('las listas de la ficha técnica se buscan escribiendo', async ({
    page,
    isMobile,
  }) => {
    await gotoList(page)
    const panel = await openPanel(page, isMobile)
    await openGroup(panel, 'Ficha técnica')
    await expect(panel.getByPlaceholder('Buscar transmisión…')).toBeVisible()

    const [alfa, beta] = fx.titulos
    const search = panel.getByPlaceholder('Buscar título…')
    await search.fill('fil-beta')
    await expect(panel.getByRole('checkbox', { name: beta })).toBeVisible()
    await expect(panel.getByRole('checkbox', { name: alfa })).toHaveCount(0)

    await search.fill('zzz-no-existe')
    await expect(panel.getByText('Sin coincidencias.')).toBeVisible()
  })

  test('una URL vieja con los filtros quitados se ignora', async ({ page }) => {
    await gotoList(
      page,
      '&retail_min=50000&retail_max=60000&puerto=00000000-0000-4000-8000-000000000000&lead=true',
    )
    await expectCards(page, [
      fx.soloMercado,
      fx.compraCara,
      fx.compraEnRango,
      fx.sinPrecio,
    ])
    await expect(page.getByText(/Precio \(USD\):|Con lead/)).toHaveCount(0)
    await expect(
      page.getByRole('button', { name: 'Limpiar filtros' }),
    ).toHaveCount(0)
  })

  test('en China, «Marca» y la ficha técnica también se buscan', async ({
    page,
    isMobile,
  }) => {
    await page.goto('/vehiculos?origen=china')
    const panel = await openPanel(page, isMobile)
    await openGroup(panel, 'Marca')
    await expect(panel.getByPlaceholder('Buscar marca…')).toBeVisible()
    await openGroup(panel, 'Ficha técnica')
    for (const label of [
      'combustible',
      'tracción',
      'transmisión',
      'carrocería',
    ]) {
      await expect(panel.getByPlaceholder(`Buscar ${label}…`)).toBeVisible()
    }
  })
})
