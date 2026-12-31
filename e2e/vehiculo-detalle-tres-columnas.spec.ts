import { expect, test, type Page } from '@playwright/test'
import {
  cleanupDetalleUsaFixture,
  createDetalleUsaFixture,
  detalleUsaInterestCount,
  setDetalleUsaAuction,
  type DetalleUsaFixture,
} from './fixtures/db'
import { loginAs } from './fixtures/login'

/**
 * El detalle de un vehículo de USA (`/vehiculos/usa/[id]`) en tres columnas: cabecera fija, fotos, secciones una debajo de la
 * otra con su tira, y a la derecha el precio y cierre, los pagos, los vinculados y los enlaces a los paneles laterales.
 * En tres columnas, fotos y derecha quedan fijas al bajar; los grupos del Resumen son acordeones cerrados y los bloques de la
 * derecha, abiertos. En 390 px todo cabe en una sola columna.
 */
test.describe.configure({ mode: 'serial' })

let fx: DetalleUsaFixture

test.beforeAll(() => {
  fx = createDetalleUsaFixture()
})

test.afterAll(() => {
  cleanupDetalleUsaFixture(fx)
})

const SECTIONS = ['Resumen', 'Cotizaciones', 'Seguimientos', 'Vitrina'] as const

function strip(page: Page) {
  return page.getByRole('navigation', { name: 'Secciones del vehículo' })
}

async function open(page: Page, query = '') {
  await page.goto(`/vehiculos/usa/${fx.vehicleId}${query}`)
  await expect(
    page.getByRole('main').getByRole('heading', { level: 1 }),
  ).toHaveText(fx.name)
}

test.describe('el dueño', { tag: '@movil' }, () => {
  test('la cabecera dice qué es, la columna 3 cuánto cuesta y cuándo cierra', async ({
    page,
  }) => {
    await open(page)
    const head = page.getByRole('main').getByRole('heading', { level: 1 })
    await expect(head).toBeVisible()
    const main = page.getByRole('main')
    await expect(main.getByText(`VIN: ${fx.vin}`)).toBeVisible()
    await expect(main.getByText(`Lote: ${fx.lot}`)).toBeVisible()
    await expect(main.getByText('Ubicación: Houston, TX')).toBeVisible()
    await expect(main.getByRole('link', { name: 'Cotizar' })).toBeVisible()
    await expect(
      main.getByRole('button', { name: 'Cambiar estado' }),
    ).toBeVisible()
    // El VIN, el lote y la ubicación no se repiten en el Resumen.
    await expect(main.getByText(fx.vin)).toHaveCount(1)
    await expect(main.getByText('Houston, TX')).toHaveCount(1)

    const closing = page.getByTestId('auction-closing')
    await expect(closing).toHaveAttribute('data-state', 'open')
    await expect(closing).toContainText(/Cierra en 2 d \d+ h \d+ min/)
    await expect(closing).toContainText('(Bolivia)')
  })

  test('sin fecha de cierre y con la subasta cerrada, lo dice', async ({
    page,
  }) => {
    setDetalleUsaAuction(fx.vehicleId, null)
    await open(page)
    await expect(page.getByText('Sin fecha de cierre')).toBeVisible()
    setDetalleUsaAuction(fx.vehicleId, `now() - interval '1 day'`)
    await open(page)
    await expect(page.getByTestId('auction-closing')).toHaveAttribute(
      'data-state',
      'closed',
    )
    await expect(page.getByText('Subasta cerrada')).toBeVisible()
    setDetalleUsaAuction(fx.vehicleId, `now() + interval '2 days 4 hours'`)
  })

  test('un clic en cada sección de la tira lleva a ella y la marca', async ({
    page,
  }) => {
    await open(page)
    for (const label of SECTIONS) {
      await strip(page).getByRole('button', { name: label }).click()
      await expect(
        strip(page).getByRole('button', { name: label }),
      ).toHaveAttribute('aria-current', 'true')
      await expect(
        page.getByRole('heading', { name: label, level: 2 }),
      ).toBeInViewport()
    }
  })

  test('al bajar con la rueda se marca la sección que se está viendo', async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, 'la rueda es de escritorio')
    await open(page)
    await expect(
      strip(page).getByRole('button', { name: 'Resumen' }),
    ).toHaveAttribute('aria-current', 'true')
    // Seguimientos es corta: se lleva su borde de arriba justo bajo la tira con la rueda, así la siguiente sección no pasa la línea.
    const gap = await page.evaluate(() => {
      const section = document.getElementById('detail-section-seguimientos')
      const nav = document.querySelector(
        'nav[aria-label="Secciones del vehículo"]',
      )
      return (
        (section?.getBoundingClientRect().top ?? 0) -
        (nav?.getBoundingClientRect().bottom ?? 0)
      )
    })
    await page.mouse.wheel(0, Math.round(gap))
    await expect(
      strip(page).getByRole('button', { name: 'Seguimientos' }),
    ).toHaveAttribute('aria-current', 'true')
  })

  test('?vtab=vitrina abre en esa sección', async ({ page }) => {
    await open(page, '?vtab=vitrina')
    await expect(
      strip(page).getByRole('button', { name: 'Vitrina' }),
    ).toHaveAttribute('aria-current', 'true')
    await expect(
      page.getByRole('heading', { name: 'Vitrina', level: 2 }),
    ).toBeInViewport()
    await expect(
      page.getByRole('switch', { name: /Publicar en el sitio/ }),
    ).toBeVisible()
  })

  test('el estado en la web de la cabecera lleva a Vitrina', async ({
    page,
  }) => {
    await open(page)
    await page.getByRole('button', { name: 'Ir a la sección Vitrina' }).click()
    await expect(
      page.getByRole('heading', { name: 'Vitrina', level: 2 }),
    ).toBeInViewport()
  })

  test('Cambiar fotos abre el editor y una foto abre el visor', async ({
    page,
  }) => {
    await open(page)
    await page.getByRole('button', { name: 'Cambiar fotos' }).click()
    await expect(
      page.getByRole('heading', { name: 'Gestionar fotos' }),
    ).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(
      page.getByRole('heading', { name: 'Gestionar fotos' }),
    ).toHaveCount(0)
    await page.getByRole('button', { name: 'Ver la foto 3' }).click()
    await expect(page.locator('.pswp')).toBeVisible()
  })

  test('el ☰ ofrece Editar y Eliminar', async ({ page }) => {
    await open(page)
    await page.getByRole('button', { name: 'Más acciones' }).click()
    await expect(page.getByRole('menuitem', { name: 'Editar' })).toBeVisible()
    await expect(page.getByRole('menuitem', { name: 'Eliminar' })).toBeVisible()
  })

  test('logística, transporte y repuestos abren un panel lateral en la misma página', async ({
    page,
  }) => {
    await open(page)
    for (const [link, title] of [
      ['Ver en logística', 'Logística'],
      ['Ver transporte', 'Transporte'],
      ['Ver repuestos', 'Repuestos'],
    ] as const) {
      await page.getByRole('button', { name: link }).click()
      const panel = page.getByRole('dialog', { name: title })
      await expect(panel).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(panel).toHaveCount(0)
      await expect(page).toHaveURL(new RegExp(`/vehiculos/usa/${fx.vehicleId}`))
    }
  })

  test('un lead que es cliente y se agrega como interesado sale una sola vez, con las dos etiquetas', async ({
    page,
  }) => {
    await open(page)
    const cards = page.getByTestId('linked-lead')
    await expect(cards).toHaveCount(1)
    await expect(cards.first()).toContainText(fx.clientName)
    await expect(cards.first()).toContainText('Cliente')

    await page.getByRole('button', { name: 'Agregar vinculado' }).click()
    await page.getByRole('menuitem', { name: 'Interesado' }).click()
    await page.getByRole('combobox').selectOption({ label: fx.clientName })
    await page.getByRole('button', { name: 'Agregar', exact: true }).click()
    await expect(page.getByText('Interés registrado')).toBeVisible()

    const card = page.getByTestId('linked-lead').filter({
      hasText: fx.clientName,
    })
    await expect(card).toHaveCount(1)
    await expect(card).toContainText('Cliente')
    await expect(card).toContainText('Interesado')
    await expect(page.getByTestId('linked-lead')).toHaveCount(1)
    expect(detalleUsaInterestCount(fx.vehicleId, fx.clientName)).toBe(1)

    // Y otro lead distinto suma su propia tarjeta.
    await page.getByRole('button', { name: 'Agregar vinculado' }).click()
    await page.getByRole('menuitem', { name: 'Interesado' }).click()
    await page.getByRole('combobox').selectOption({ label: fx.freeName })
    await page.getByRole('button', { name: 'Agregar', exact: true }).click()
    await expect(page.getByTestId('linked-lead')).toHaveCount(2)
    // Quitar el interés deja sólo al cliente.
    await page
      .getByTestId('linked-lead')
      .filter({ hasText: fx.freeName })
      .getByRole('button', { name: 'Quitar interés' })
      .click()
    await expect(page.getByTestId('linked-lead')).toHaveCount(1)
  })

  test('los pagos tienen su «+» y el cliente abre su ficha', async ({
    page,
  }) => {
    await open(page)
    await expect(
      page.getByRole('region', { name: 'Pagos' }).getByRole('button', {
        name: 'Registrar pago',
      }),
    ).toBeVisible()
    await page
      .getByTestId('linked-lead')
      .getByRole('link', { name: fx.clientName })
      .click()
    await expect(page).toHaveURL(/\/leads\//)
  })
})

test.describe('al bajar por la ficha', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('fotos y precio siguen a la vista, la tira va pegada a la cabecera y los acordeones empiezan como se pidió', async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, 'las columnas fijas son del modo de tres columnas')
    await open(page)
    const main = page.getByRole('main')

    // Los grupos del Resumen empiezan cerrados, con su título a la vista; los bloques de la derecha, abiertos.
    const resumen = page.locator('#detail-section-resumen summary')
    await expect(resumen.first()).toBeVisible()
    expect(await resumen.count()).toBeGreaterThan(1)
    for (const s of await resumen.all()) {
      await expect(s).toHaveAttribute('aria-expanded', 'false')
    }
    const side = page.getByTestId('detail-side-column').locator('summary')
    expect(await side.count()).toBeGreaterThan(2)
    for (const s of await side.all()) {
      await expect(s).toHaveAttribute('aria-expanded', 'true')
    }
    // Un clic abre un grupo del Resumen.
    await resumen.first().click()
    await expect(resumen.first()).toHaveAttribute('aria-expanded', 'true')

    // Hasta el fondo: la última sección.
    await page.evaluate(() =>
      window.scrollTo(0, document.documentElement.scrollHeight),
    )
    await expect(
      page.getByRole('heading', { name: 'Vitrina', level: 2 }),
    ).toBeInViewport()
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(300)

    const header = (await page.getByTestId('detail-header').boundingBox())!
    const photo = main.getByRole('button', {
      name: `Ver la foto de ${fx.name}`,
    })
    const price = page.getByRole('region', { name: 'Precio y cierre' })
    for (const el of [photo, price]) {
      const box = (await el.boundingBox())!
      expect(box.y).toBeGreaterThanOrEqual(header.y + header.height)
      expect(box.y).toBeLessThan(900)
    }
    await expect(photo).toBeInViewport()
    await expect(price).toBeInViewport()

    // La tira, justo bajo la cabecera: sin hueco por donde se vea pasar el contenido.
    const nav = (await strip(page).boundingBox())!
    expect(Math.abs(nav.y - (header.y + header.height))).toBeLessThanOrEqual(1)
  })
})

test.describe('un asesor', { tag: '@movil' }, () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  test('no ve Pagos ni Eliminar, y sus bloques no se dibujan', async ({
    page,
  }) => {
    await loginAs(page, fx.advisorEmail)
    await open(page)
    await expect(page.getByRole('region', { name: 'Pagos' })).toHaveCount(0)
    await expect(
      page.getByRole('button', { name: 'Registrar pago' }),
    ).toHaveCount(0)
    await page.getByRole('button', { name: 'Más acciones' }).click()
    await expect(page.getByRole('menuitem', { name: 'Editar' })).toBeVisible()
    await expect(page.getByRole('menuitem', { name: 'Eliminar' })).toHaveCount(
      0,
    )
    await page.keyboard.press('Escape')

    // Logística y transporte siguen a su alcance, en panel.
    await page.getByRole('button', { name: 'Ver en logística' }).click()
    await expect(page.getByRole('dialog', { name: 'Logística' })).toBeVisible()
    await page.keyboard.press('Escape')

    // Cada etiqueta de su sección está; el asesor ve la tira entera menos lo que no puede.
    for (const label of ['Resumen', 'Cotizaciones', 'Seguimientos']) {
      await expect(
        strip(page).getByRole('button', { name: label }),
      ).toBeVisible()
    }
    // Un lead que no puede ver se nombra «Lead» y no es un enlace.
    await expect(page.getByTestId('linked-lead').getByRole('link')).toHaveCount(
      0,
    )
    await expect(page.getByTestId('linked-lead').first()).toContainText('Lead')
  })

  test('agrega a un lead propio como interesado', async ({ page }) => {
    await loginAs(page, fx.advisorEmail)
    await open(page)
    await page.getByRole('button', { name: 'Agregar vinculado' }).click()
    await page.getByRole('menuitem', { name: 'Interesado' }).click()
    await page.getByRole('combobox').selectOption({ label: fx.advisorLeadName })
    await page.getByRole('button', { name: 'Agregar', exact: true }).click()
    const card = page
      .getByTestId('linked-lead')
      .filter({ hasText: fx.advisorLeadName })
    await expect(card).toHaveCount(1)
    await expect(
      card.getByRole('link', { name: fx.advisorLeadName }),
    ).toBeVisible()
  })
})

test.describe('en el celular', { tag: '@movil' }, () => {
  test('390 px: una columna, en orden y sin desborde', async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, 'sólo en el proyecto movil')
    await open(page)
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    )
    expect(overflow).toBeLessThanOrEqual(0)

    // Orden: cabecera, fotos, precio y cierre, secciones, pagos, vinculados, enlaces.
    const y = async (locator: ReturnType<Page['locator']>) =>
      (await locator.first().boundingBox())!.y
    const ys = [
      await y(page.getByRole('heading', { level: 1 })),
      await y(page.getByRole('button', { name: 'Cambiar fotos' })),
      await y(page.getByTestId('auction-closing')),
      await y(strip(page)),
      await y(page.getByRole('region', { name: 'Pagos' })),
      await y(page.getByRole('region', { name: 'Vinculados' })),
      await y(page.getByRole('button', { name: 'Ver en logística' })),
    ]
    expect([...ys].sort((a, b) => a - b)).toEqual(ys)
  })

  test('390 px: un nombre muy largo no ensancha la página', async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, 'sólo en el proyecto movil')
    await open(page)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    const box = await page.getByRole('heading', { level: 1 }).boundingBox()
    expect(box!.x + box!.width).toBeLessThanOrEqual(390)
  })
})
