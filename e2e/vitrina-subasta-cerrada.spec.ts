import { expect, test, type Page } from '@playwright/test'
import {
  cleanupClosedAuctionFixture,
  createClosedAuctionFixture,
  inWebUsa,
  type ClosedAuctionFixture,
  type ClosedAuctionVehicle,
} from './fixtures/db'

/**
 * Un USA publicado en una fase vitrina que no es de logística sale del sitio en cuanto cierra su
 * subasta, y si no tiene fecha de cierre no sale (`web.vehiculos_usa`, 20261222120000). Nada lo
 * despublica: el CRM lo sigue viendo «publicado» y tiene que decir por qué el sitio no lo muestra,
 * en el `title` del badge de la tarjeta y en la pestaña Vitrina de la ficha.
 *
 * Lo que el sitio ve se mide en la vista (`inWebUsa`, por psql), no en la pantalla: la pantalla es
 * un espejo (`usaWebVisibility`) y lo que se prueba acá es que el espejo lo cuente.
 */

let fx: ClosedAuctionFixture

test.beforeAll(() => {
  fx = createClosedAuctionFixture()
})

test.afterAll(() => {
  cleanupClosedAuctionFixture(fx)
})

const CLOSED_REASON =
  /La subasta cerró el \d{1,2} \S+ \d{4} · \d{2}:\d{2} [AP]M \(hora de Bolivia\)\./
const UNDATED_REASON = 'No tiene fecha de cierre de subasta.'

function card(page: Page, v: ClosedAuctionVehicle) {
  return page
    .locator('.card')
    .filter({ has: page.getByRole('link', { name: `Ver ${v.name}` }) })
}

function badge(page: Page, v: ClosedAuctionVehicle, text: string) {
  return card(page, v).locator('span.badge', { hasText: text })
}

test('el sitio no ve el de subasta cerrada ni el que no tiene fecha; el de subasta abierta, sí', () => {
  expect(inWebUsa(fx.closed.id)).toBe(false)
  expect(inWebUsa(fx.undated.id)).toBe(false)
  expect(inWebUsa(fx.open.id)).toBe(true)
})

test('en el listado, la tarjeta dice «No se ve» y el badge lleva el motivo', async ({
  page,
}) => {
  await page.goto(`/vehiculos?q=${encodeURIComponent(fx.lotPrefix)}`)

  const closed = badge(page, fx.closed, 'No se ve')
  await expect(closed).toBeVisible()
  await expect(closed).toHaveAttribute('title', CLOSED_REASON)

  const undated = badge(page, fx.undated, 'No se ve')
  await expect(undated).toBeVisible()
  await expect(undated).toHaveAttribute(
    'title',
    new RegExp(UNDATED_REASON.replace('.', '\\.')),
  )

  // El control: la misma fase y la subasta abierta se ven en la web.
  await expect(badge(page, fx.open, 'En la web')).toBeVisible()
})

test('en la ficha, la pestaña Vitrina explica que la subasta cerró', async ({
  page,
}) => {
  await page.goto(`/vehiculos/usa/${fx.closed.id}?vtab=vitrina`)
  await expect(page.getByText('No se ve en el sitio')).toBeVisible()
  await expect(page.getByText(CLOSED_REASON)).toBeVisible()
})

test('en la ficha, la pestaña Vitrina dice que no tiene fecha de cierre', async ({
  page,
}) => {
  await page.goto(`/vehiculos/usa/${fx.undated.id}?vtab=vitrina`)
  await expect(page.getByText('No se ve en el sitio')).toBeVisible()
  await expect(page.getByText(UNDATED_REASON)).toBeVisible()
})
