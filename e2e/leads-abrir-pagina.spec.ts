import { expect, test, type Page } from '@playwright/test'
import {
  cleanupAbrirLead,
  seedAbrirLead,
  type AbrirLeadFixture,
} from './fixtures/db'

/**
 * Un clic en un lead abre su página, y volver —con «Leads» o con Atrás— deja el listado donde estaba: filtros, lotes
 * cargados y posición (`features/leads/lib/list-scroll-restore.ts`). Los enlaces viejos `/leads?lead=` redirigen.
 */

const TOTAL = 70

let fx: AbrirLeadFixture

test.describe('', { tag: '@movil' }, () => {
  test.beforeAll(() => {
    cleanupAbrirLead()
    fx = seedAbrirLead(TOTAL)
  })
  test.afterAll(() => cleanupAbrirLead())

  function listUrl(extra = ''): string {
    return `/leads?q=${encodeURIComponent(fx.prefix)}${extra}`
  }

  function cards(page: Page) {
    return page.locator('[data-lead-id]')
  }

  function cardOf(page: Page, leadId: string) {
    return page.locator(`[data-lead-id="${leadId}"]`)
  }

  /** Pide el segundo lote y deja una de sus cards a media pantalla; devuelve su id. */
  async function scrollIntoSecondBatch(page: Page): Promise<string> {
    await expect(cards(page)).toHaveCount(50)
    await expect
      .poll(async () => {
        await page.evaluate(() =>
          window.scrollTo(0, document.documentElement.scrollHeight),
        )
        return cards(page).count()
      })
      .toBe(TOTAL)
    const card = cards(page).nth(57)
    await card.evaluate((el) =>
      window.scrollBy(0, el.getBoundingClientRect().top - 120),
    )
    return (await card.getAttribute('data-lead-id'))!
  }

  async function topOf(page: Page, leadId: string): Promise<number> {
    return cardOf(page, leadId).evaluate((el) =>
      Math.round(el.getBoundingClientRect().top),
    )
  }

  /** La card volvió a su altura, con los dos lotes puestos y el filtro en la URL. */
  async function expectSamePlace(page: Page, leadId: string, top: number) {
    await expect(cards(page)).toHaveCount(TOTAL)
    expect(new URL(page.url()).searchParams.get('q')).toBe(fx.prefix)
    await expect
      .poll(async () => Math.abs((await topOf(page, leadId)) - top))
      .toBeLessThanOrEqual(2)
  }

  /** El clic cae sobre el cuerpo de la card (no sobre el nombre): la card entera es el enlace. */
  async function openFromCard(page: Page, leadId: string) {
    await cardOf(page, leadId).click({ position: { x: 40, y: 30 } })
    await page.waitForURL(`**/leads/${leadId}`)
    await expect(
      page.getByRole('tablist', { name: 'Detalle del lead' }),
    ).toBeVisible()
  }

  test('clic en un lead del segundo lote: «Leads» y Atrás vuelven al mismo lugar', async ({
    page,
  }) => {
    await page.goto(listUrl())
    const leadId = await scrollIntoSecondBatch(page)
    const top = await topOf(page, leadId)

    await openFromCard(page, leadId)
    // Cambiar de pestaña suma historial y no puede desviar el «Leads».
    await page
      .getByRole('tablist', { name: 'Detalle del lead' })
      .getByRole('tab', { name: /Cotizaciones/ })
      .click()
    await page.waitForURL(/tab=cotizaciones/)
    await page.getByRole('main').getByRole('link', { name: 'Leads' }).click()
    await page.waitForURL(/\/leads\?/)
    await expectSamePlace(page, leadId, top)

    await openFromCard(page, leadId)
    await page.goBack()
    await page.waitForURL(/\/leads\?/)
    await expectSamePlace(page, leadId, top)
  })

  test('volver cuando el lead ya no cumple el filtro deja el listado sin él', async ({
    page,
  }) => {
    await page.goto(listUrl('&ocultar_tachados=1'))
    // El segundo del listado: el primero lo usan los demás tests, que lo esperan sin tachar.
    await expect(cards(page)).toHaveCount(50)
    const leadId = (await cards(page).nth(1).getAttribute('data-lead-id'))!
    await openFromCard(page, leadId)
    await page.getByRole('main').getByRole('button', { name: 'Tachar' }).click()
    await expect(
      page.getByRole('main').getByRole('button', { name: 'Reactivar' }),
    ).toBeVisible()

    await page.getByRole('main').getByRole('link', { name: 'Leads' }).click()
    await page.waitForURL(/\/leads\?/)
    expect(new URL(page.url()).searchParams.get('ocultar_tachados')).toBe('1')
    await expect(cardOf(page, leadId)).toHaveCount(0)
    await expect(cards(page)).toHaveCount(50)
  })

  test('los botones de la card no navegan', async ({ page }) => {
    await page.goto(listUrl())
    const card = cardOf(page, fx.newestId)
    const here = page.url()

    await card.getByRole('button', { name: 'Agregar a favoritos' }).click()
    await expect(
      card.getByRole('button', { name: 'Quitar de favoritos' }),
    ).toBeVisible()
    await card.getByRole('button', { name: 'Tachar' }).click()
    await expect(card.getByRole('button', { name: 'Reactivar' })).toBeVisible()
    await card.getByRole('button', { name: 'Cambiar tipo' }).click()
    await page.keyboard.press('Escape')
    await card.getByRole('button', { name: 'Primer contacto' }).click()
    await expect(
      page.getByRole('heading', { name: 'Registrar contacto' }),
    ).toBeVisible()
    expect(page.url()).toBe(here)
  })

  test('Ctrl+clic y el botón central abren la ficha en otra pestaña', async ({
    page,
    context,
    isMobile,
  }) => {
    test.skip(isMobile, 'sin teclado ni botón central en el celular')
    await page.goto(listUrl())
    const card = cardOf(page, fx.newestId)
    await expect(card).toBeVisible()
    const here = page.url()

    for (const options of [
      { modifiers: ['ControlOrMeta' as const] },
      { button: 'middle' as const },
    ]) {
      const [tab] = await Promise.all([
        context.waitForEvent('page'),
        card.click({ position: { x: 40, y: 30 }, ...options }),
      ])
      await tab.waitForURL(`**/leads/${fx.newestId}`)
      await tab.close()
      expect(page.url()).toBe(here)
    }
  })

  test('desde el tablero de oportunidades, el clic abre la página y «Leads» vuelve al tablero', async ({
    page,
  }) => {
    await page.goto(listUrl('&vista=oportunidades'))
    await cardOf(page, fx.newestId).getByRole('link').click()
    await page.waitForURL(`**/leads/${fx.newestId}`)
    await page.getByRole('main').getByRole('link', { name: 'Leads' }).click()
    await page.waitForURL(/vista=oportunidades/)
    await expect(cardOf(page, fx.newestId)).toBeVisible()
  })

  test('el enlace viejo `/leads?lead=` redirige a la página del lead', async ({
    page,
  }) => {
    const id = fx.newestId
    for (const [query, target] of [
      [`lead=${id}`, `/leads/${id}`],
      [`lead=${id}&ltab=seguimientos`, `/leads/${id}?tab=actividad`],
      [`lead=${id}&ltab=cotizaciones`, `/leads/${id}?tab=cotizaciones`],
    ]) {
      await page.goto(`/leads?${query}`)
      // El listado tiene `loading.tsx`: el `redirect()` del servidor viaja dentro de la respuesta ya empezada.
      await page.waitForURL((url) => url.pathname + url.search === target)
      await expect(
        page.getByRole('tablist', { name: 'Detalle del lead' }),
      ).toBeVisible()
    }
  })

  test('enlace viejo con un id inválido: el listado; con un lead borrado: no encontrado', async ({
    page,
  }) => {
    await page.goto(listUrl('&lead=no-es-un-id'))
    expect(new URL(page.url()).pathname).toBe('/leads')
    await expect(cards(page)).toHaveCount(50)

    await page.goto('/leads?lead=00000000-0000-4000-8000-000000000000')
    await page.waitForURL('**/leads/00000000-0000-4000-8000-000000000000')
    await expect(
      page.getByRole('heading', { name: 'Página no encontrada' }),
    ).toBeVisible()
  })
})
