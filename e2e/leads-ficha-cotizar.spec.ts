import { expect, test, type Page } from '@playwright/test'
import {
  cleanupDrawerCotizar,
  seedDrawerCotizarLead,
  type DrawerCotizarFixture,
} from './fixtures/db'

/**
 * Cotizar desde la página del lead con un clic real y volver a donde se estaba: la pestaña Cotizaciones vive en la
 * URL de la ficha, y «Leads» sigue llevando al listado filtrado desde el que se entró.
 */

let fx: DrawerCotizarFixture

test.describe('', { tag: '@movil' }, () => {
  test.beforeAll(() => {
    cleanupDrawerCotizar()
    fx = seedDrawerCotizarLead()
  })
  test.afterAll(() => cleanupDrawerCotizar())

  /** La fila de una cotización en la ficha, por su título. */
  function quoteRow(page: Page, title: string) {
    return page.getByRole('main').locator('li').filter({ hasText: title })
  }

  function editLink(page: Page, title: string) {
    return quoteRow(page, title).getByTitle(
      'Editar (abre el cotizador con estos valores)',
    )
  }

  async function openLeadQuotes(page: Page) {
    await page.goto(`/leads/${fx.leadId}?tab=cotizaciones`)
    await expect(quoteRow(page, fx.china.title)).toBeVisible()
  }

  for (const [origin, label] of [
    ['china', 'China'],
    ['office', 'Oficina'],
  ] as const) {
    test(`«Cotizar de nuevo» de una ${label} abre su cotizador con un clic real`, async ({
      page,
    }) => {
      await openLeadQuotes(page)
      await editLink(page, fx[origin].title).click()
      await page.waitForURL(
        new RegExp(`/cotizaciones/nuevo\\?.*source=${origin}(&|$)`),
      )
      const params = new URL(page.url()).searchParams
      expect(params.get('source')).toBe(origin)
      expect(params.get('lead_id')).toBe(fx.leadId)
      expect(params.get('returnTo')).toBe(
        `/leads/${fx.leadId}?tab=cotizaciones`,
      )
    })
  }

  test('«Nueva cotización» de la ficha abre el cotizador con el lead', async ({
    page,
  }) => {
    await openLeadQuotes(page)
    await page
      .getByRole('main')
      .getByRole('link', { name: 'Nueva cotización' })
      .click()
    await page.waitForURL(/\/cotizaciones\/nuevo\?.*lead_id=/)
    expect(new URL(page.url()).searchParams.get('lead_id')).toBe(fx.leadId)
  })

  test('del listado a cotizar y de vuelta: la ficha en su pestaña y el listado filtrado', async ({
    page,
  }) => {
    const list = `/leads?q=${encodeURIComponent(fx.leadName)}`
    await page.goto(list)
    await page.getByRole('link', { name: fx.leadName }).click()
    await page.waitForURL(`**/leads/${fx.leadId}`)
    await page
      .getByRole('tablist', { name: 'Detalle del lead' })
      .getByRole('tab', { name: /Cotizaciones/ })
      .click()
    await page.waitForURL(/tab=cotizaciones/)
    await editLink(page, fx.china.title).click()
    await page.waitForURL(/\/cotizaciones\/nuevo\?/)

    await page.goBack()
    await page.waitForURL(`**/leads/${fx.leadId}?tab=cotizaciones`)
    await expect(quoteRow(page, fx.china.title)).toBeVisible()
    await page.getByRole('main').getByRole('link', { name: 'Leads' }).click()
    await page.waitForURL(/\/leads\?/)
    expect(new URL(page.url()).searchParams.get('q')).toBe(fx.leadName)
    await expect(page.locator(`[data-lead-id="${fx.leadId}"]`)).toBeVisible()
  })
})
