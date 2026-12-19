import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  cleanupDealerVehicles,
  DEALER_VEHICLE_PREFIX,
  dealerVehicleByTitle,
  readDealerPairColumns,
  seedDealerVehicle,
  seedLinkedDealerSingle,
  setTableReadable,
} from './fixtures/db'
import { loginAs } from './fixtures/login'

/**
 * La página de una ficha dealer, `/vehiculos/dealer/[id]`: lo mismo que su drawer, con las acciones en la cabecera.
 *
 * Corre en `chromium` (1280 px) y en `movil` (390 px, táctil): lo mismo en los dos, más el ancho de la página.
 */

const P = `${DEALER_VEHICLE_PREFIX} pagina`
const LIST = '/vehiculos?origen=dealer'
const ASESOR = 'asesor1@importadora.bo'
const ficha = (id: string) => `/vehiculos/dealer/${id}`

test.beforeEach(() => cleanupDealerVehicles())
test.afterAll(() => {
  setTableReadable('dealer_vehicles', true)
  setTableReadable('quote_formula_versions', true)
  cleanupDealerVehicles()
})

// ── helpers ──────────────────────────────────────────────────────────────────────────────────────────────────

function heading(page: Page): Locator {
  return page.getByRole('heading', { level: 1 })
}

function button(page: Page, name: string): Locator {
  return page.getByRole('button', { name, exact: true })
}

/** Por `title`: con contador, el nombre accesible de la pestaña es sólo el número. */
function tabOf(page: Page, name: string): Locator {
  return page.getByTitle(name, { exact: true })
}

function quoteLink(page: Page, name: string): Locator {
  return page.getByRole('link', { name, exact: true })
}

/** El `<input>` que sigue al `<label>` (el `Field` del repo no los asocia con `for`). */
function field(modal: Locator, label: string): Locator {
  return modal.locator(
    `xpath=.//label[normalize-space()="${label}"]/following-sibling::*[self::input or self::textarea][1]`,
  )
}

async function setCell(page: Page, label: string, value: number) {
  await button(page, label).click()
  const input = page.getByRole('spinbutton', { name: label, exact: true })
  await input.fill(String(value))
  await input.press('Enter')
}

async function noHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  )
  expect(overflow).toBeLessThanOrEqual(0)
}

/** Deja anotado en la ventana si en algún momento se pintó la página 404 (un parpadeo no lo ve un `expect`). */
async function watchNotFound(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { saw404: boolean }
    w.saw404 = false
    new MutationObserver(() => {
      // Sólo el título pintado: el texto del 404 también viaja en los <script> del payload de Next.
      const titles = [...document.querySelectorAll('h1')]
      if (titles.some((h) => h.textContent === 'Página no encontrada')) {
        w.saw404 = true
      }
    }).observe(document.body, { childList: true, subtree: true })
  })
}

// ── dueño ────────────────────────────────────────────────────────────────────────────────────────────────────

test('dueño: la página muestra la ficha con sus pestañas, la marca como vista, y deja editar y archivar', async ({
  page,
}) => {
  const title = `${P} dueno`
  const id = seedDealerVehicle({
    title,
    brand: 'Toyota',
    priceNewUsd: 31500,
    priceUsedUsd: 24000,
  })

  await page.goto(ficha(id))
  await expect(heading(page)).toHaveText(title)
  await expect(page.getByText('Compra dealer USA').first()).toBeVisible()
  await expect(
    page.getByRole('link', { name: 'Catálogo dealer' }),
  ).toHaveAttribute('href', LIST)
  for (const tab of ['Resumen', 'Fotos', 'Cotizaciones']) {
    await expect(tabOf(page, tab)).toBeVisible()
  }
  await expect(page.getByRole('tab')).toHaveCount(3)
  await expect(page.getByTestId('dealer-price-new')).toContainText('31,500')
  await noHorizontalScroll(page)

  // La marca de visto queda en el navegador.
  await page.waitForFunction(
    (key) =>
      Object.keys(window.localStorage).some(
        (k) =>
          k.startsWith('visited:') &&
          window.localStorage.getItem(k)?.includes(key),
      ),
    `catalog-dealer:${id}`,
  )

  // La pestaña Fotos lleva al mismo editor.
  await tabOf(page, 'Fotos').click()
  await expect(page).toHaveURL(/[?&]vtab=fotos/)
  await button(page, 'Gestionar fotos').click()
  const modal = page.getByTestId('dealer-vehicle-modal')
  await modal
    .getByTestId('dealer-photo-input')
    .setInputFiles('public/img/hero.jpg')
  await button(page, 'Guardar cambios').click()
  await expect(modal).toHaveCount(0)
  // Sin recargar: la pestaña ya muestra la foto.
  await expect(
    page.getByRole('img', { name: `${title} — foto 1` }),
  ).toBeVisible()

  // Editar: la página se actualiza sola.
  const edited = `${title} editada`
  await button(page, 'Editar').click()
  await field(modal, 'Título *').fill(edited)
  await button(page, 'Guardar cambios').click()
  await expect(modal).toHaveCount(0)
  await expect(heading(page)).toHaveText(edited)
  expect(dealerVehicleByTitle(edited)?.id).toBe(id)

  // Archivar: se sigue viendo, sin cotizar y con su mensaje.
  await button(page, 'Archivar').click()
  await expect(button(page, 'Desarchivar')).toBeVisible()
  await expect(
    page.getByText(
      'Esta ficha está archivada: no se ofrece para cotizar. Desarchivala para usarla.',
    ),
  ).toBeVisible()
  await expect(page.getByText('Archivada', { exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: /^Cotizar/ })).toHaveCount(0)
  await expect(heading(page)).toHaveText(edited)
  expect(dealerVehicleByTitle(edited)?.is_active).toBe(false)
  await noHorizontalScroll(page)

  await button(page, 'Desarchivar').click()
  await expect(quoteLink(page, 'Cotizar a precio nuevo')).toBeVisible()
  expect(dealerVehicleByTitle(edited)?.is_active).toBe(true)
})

test('dueño: borrar pide confirmación y vuelve al listado dealer sin pasar por «no existe»', async ({
  page,
}) => {
  const title = `${P} borrar`
  const id = seedDealerVehicle({ title })
  await page.goto(ficha(id))
  await expect(heading(page)).toHaveText(title)

  // Cancelar no borra.
  await button(page, 'Borrar').click()
  await button(page, 'Cancelar').click()
  expect(dealerVehicleByTitle(title)).not.toBeNull()

  await watchNotFound(page)
  await button(page, 'Borrar').click()
  await button(page, 'Borrar').last().click()
  await page.waitForURL(/\/vehiculos\?origen=dealer$/)
  await expect(page.getByText('Todavía no hay fichas dealer')).toBeVisible()
  expect(
    await page.evaluate(
      () => (window as unknown as { saw404: boolean }).saw404,
    ),
  ).toBe(false)
  await expect(page.getByTestId('dealer-missing-notice')).toHaveCount(0)
  expect(dealerVehicleByTitle(title)).toBeNull()
})

test('dueño: con una cotización el borrado se frena con el mismo aviso y la ficha sigue', async ({
  page,
}) => {
  const title = `${P} bloqueada`
  const id = seedDealerVehicle({ title })
  seedLinkedDealerSingle({
    title,
    createdAt: '2026-10-01T12:00:00Z',
    vehicleId: id,
  })
  await page.goto(ficha(id))
  await button(page, 'Borrar').click()
  await button(page, 'Borrar').last().click()

  const blocked = page.getByTestId('dealer-delete-blocked')
  await expect(blocked).toContainText('1 cotización usa')
  await expect(blocked).toContainText('Archivala')
  await expect(page).toHaveURL(new RegExp(ficha(id)))
  expect(dealerVehicleByTitle(title)).not.toBeNull()
  await noHorizontalScroll(page)
})

// ── asesor ───────────────────────────────────────────────────────────────────────────────────────────────────

test('asesor: sólo ve lo de cotizar, tampoco en una ficha archivada', async ({
  page,
}) => {
  const id = seedDealerVehicle({ title: `${P} asesor`, priceNewUsd: 9000 })
  const archivedId = seedDealerVehicle({
    title: `${P} asesor archivada`,
    active: false,
  })
  await page.context().clearCookies()
  await loginAs(page, ASESOR)

  await page.goto(ficha(id))
  await expect(quoteLink(page, 'Cotizar')).toBeVisible()
  for (const name of ['Editar', 'Archivar', 'Borrar']) {
    await expect(button(page, name)).toHaveCount(0)
  }
  await tabOf(page, 'Fotos').click()
  await expect(page.getByText('Esta ficha no tiene fotos.')).toBeVisible()
  await expect(button(page, 'Gestionar fotos')).toHaveCount(0)

  await page.goto(ficha(archivedId))
  await expect(
    page.getByText('Esta ficha está archivada: no se ofrece para cotizar.', {
      exact: true,
    }),
  ).toBeVisible()
  await expect(page.getByRole('link', { name: /^Cotizar/ })).toHaveCount(0)
  await expect(button(page, 'Desarchivar')).toHaveCount(0)
})

// ── cotizar y volver ─────────────────────────────────────────────────────────────────────────────────────────

test('con los dos precios, cada botón lleva el suyo y al guardar se vuelve a la página', async ({
  page,
}) => {
  const title = `${P} cotizar`
  const id = seedDealerVehicle({
    title,
    priceNewUsd: 45000,
    priceUsedUsd: 38000,
  })
  await page.goto(ficha(id))
  for (const [name, condition, price] of [
    ['Cotizar a precio nuevo', 'new', '45000'],
    ['Cotizar a precio usado', 'used', '38000'],
  ] as const) {
    const href = await quoteLink(page, name).getAttribute('href')
    const params = new URL(href!, 'http://x').searchParams
    expect(params.get('dealer_vehicle_id')).toBe(id)
    expect(params.get('dealer_price_condition')).toBe(condition)
    expect(params.get('dealer_price')).toBe(price)
    expect(params.get('returnTo')).toBe(ficha(id))
  }

  await quoteLink(page, 'Cotizar a precio usado').click()
  await page.waitForURL(/\/cotizaciones\/nuevo\?.*source=dealer/)
  await expect(page.getByTestId('dealer-pair-heading')).toBeVisible()
  await setCell(page, 'Dólar oficial (Bs)', 11.84)
  await setCell(page, 'Dólar paralelo (Bs)', 12.3)
  await button(page, 'Guardar cotización').click()
  await page.waitForURL((url) => url.pathname === ficha(id))
  await expect(heading(page)).toHaveText(title)
  expect(readDealerPairColumns(title)).toHaveLength(2)

  // La pestaña Cotizaciones es la de la ficha: ahí está la pareja recién guardada.
  await tabOf(page, 'Cotizaciones').click()
  await expect(page.getByRole('button', { name: 'Más acciones' })).toHaveCount(
    2,
  )
  await noHorizontalScroll(page)
})

// ── estados no felices ───────────────────────────────────────────────────────────────────────────────────────

test('sin fotos y sin precio: la ficha se ve y ofrece un solo «Cotizar»', async ({
  page,
}) => {
  const id = seedDealerVehicle({ title: `${P} vacia` })
  await page.goto(`${ficha(id)}?returnTo=%2Fleads`)
  await expect(page.getByText('Sin precio sugerido')).toBeVisible()
  await expect(quoteLink(page, 'Cotizar')).toBeVisible()
  await expect(page.getByRole('link', { name: /^Cotizar/ })).toHaveCount(1)
  await expect(
    page.getByRole('link', { name: 'Catálogo dealer' }),
  ).toHaveAttribute('href', '/leads')
  await tabOf(page, 'Fotos').click()
  await expect(page.getByText('Esta ficha no tiene fotos.')).toBeVisible()
})

test('un id que no existe o que no es un id da «no encontrada»', async ({
  page,
}) => {
  for (const id of ['00000000-0000-4000-8000-000000000000', 'no-es-un-id']) {
    await page.goto(ficha(id))
    await expect(page.getByText('Página no encontrada')).toBeVisible()
  }
})

test('si la lectura falla se dice con «Reintentar», nunca «no existe»', async ({
  page,
}) => {
  const title = `${P} falla`
  const id = seedDealerVehicle({ title })
  setTableReadable('dealer_vehicles', false)
  try {
    await page.goto(ficha(id))
    await expect(
      page.getByRole('heading', { name: 'No pudimos cargar esta página' }),
    ).toBeVisible()
    await expect(page.getByText('Página no encontrada')).toHaveCount(0)
  } finally {
    setTableReadable('dealer_vehicles', true)
  }
  await button(page, 'Reintentar').click()
  await expect(heading(page)).toHaveText(title)
})

test('con el cotizador sin configurar, los botones quedan apagados y dicen por qué', async ({
  page,
}) => {
  const id = seedDealerVehicle({
    title: `${P} sin configurar`,
    priceNewUsd: 45000,
    priceUsedUsd: 38000,
  })
  setTableReadable('quote_formula_versions', false)
  try {
    await page.goto(ficha(id))
    await expect(button(page, 'Cotizar a precio nuevo')).toBeDisabled()
    await expect(button(page, 'Cotizar a precio usado')).toBeDisabled()
    await expect(
      page.getByText('No se encontró la configuración de costos.').first(),
    ).toBeVisible()
    await noHorizontalScroll(page)
  } finally {
    setTableReadable('quote_formula_versions', true)
  }
})
