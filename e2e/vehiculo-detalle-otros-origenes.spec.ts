import { expect, test, type Page } from '@playwright/test'
import {
  cleanupDetalleOtros,
  createDetalleOtros,
  type DetalleOtrosFixture,
} from './fixtures/db'
import { loginAs } from './fixtures/login'

/**
 * El detalle de un vehículo de China, Oficina y dealer (`/vehiculos/<origen>/[id]`) en tres columnas, como el de USA: cabecera
 * con su ☰, fotos a la izquierda, secciones una debajo de la otra y el precio a la derecha. Un bloque que el origen no tiene
 * no se dibuja: pagos, vinculados, logística, transporte, repuestos y la cuenta regresiva son sólo de USA.
 */
test.describe.configure({ mode: 'serial' })

let fx: DetalleOtrosFixture

test.beforeAll(() => {
  fx = createDetalleOtros()
})

test.afterAll(() => {
  cleanupDetalleOtros()
})

type Origin = 'china' | 'oficina' | 'dealer'

function strip(page: Page) {
  return page.getByRole('navigation', { name: /^Secciones de/ })
}

async function sectionLabels(page: Page): Promise<string[]> {
  return (await strip(page).getByRole('button').allInnerTexts()).map((t) =>
    t.trim(),
  )
}

async function open(
  page: Page,
  origin: Origin,
  id: string,
  title: string,
  query = '',
) {
  await page.goto(`/vehiculos/${origin}/${id}${query}`)
  await expect(
    page.getByRole('main').getByRole('heading', { level: 1 }),
  ).toHaveText(title)
}

/** Lo que sólo tiene USA: ninguno de estos bloques existe en los otros tres orígenes. */
async function expectNoUsaOnlyBlocks(page: Page) {
  const main = page.getByRole('main')
  await expect(main.getByRole('region', { name: 'Pagos' })).toHaveCount(0)
  await expect(main.getByRole('region', { name: 'Vinculados' })).toHaveCount(0)
  await expect(main.getByTestId('auction-closing')).toHaveCount(0)
  for (const link of ['Ver en logística', 'Ver transporte', 'Ver repuestos']) {
    await expect(main.getByRole('button', { name: link })).toHaveCount(0)
  }
  await expect(
    strip(page).getByRole('button', { name: 'Seguimientos' }),
  ).toHaveCount(0)
  await expect(strip(page).getByRole('button', { name: 'Fotos' })).toHaveCount(
    0,
  )
  await expect(main.getByText('—', { exact: true })).toHaveCount(0)
}

async function openMenu(page: Page) {
  await page.getByRole('button', { name: 'Más acciones' }).click()
}

async function expectMenu(page: Page, items: string[], absent: string[] = []) {
  await openMenu(page)
  for (const name of items) {
    await expect(
      page.getByRole('menuitem', { name, exact: true }),
    ).toBeVisible()
  }
  for (const name of absent) {
    await expect(page.getByRole('menuitem', { name, exact: true })).toHaveCount(
      0,
    )
  }
  await page.keyboard.press('Escape')
}

const NO_SESSION = { cookies: [], origins: [] }

test.describe('China', () => {
  test('el dueño: cabecera, secciones, precio FOB y fotos en la columna 1', async ({
    page,
  }) => {
    await open(page, 'china', fx.china.id, fx.china.name)
    const main = page.getByRole('main')
    await expect(
      main.locator('.badge', { hasText: fx.china.categoryName }),
    ).toBeVisible()
    await expect(main.getByText('Activo', { exact: true })).toBeVisible()
    await expect(main.getByRole('link', { name: 'Cotizar' })).toBeVisible()
    expect(await sectionLabels(page)).toEqual([
      'Resumen',
      'Ficha técnica',
      'Cotizaciones',
      'Vitrina',
    ])
    await expectNoUsaOnlyBlocks(page)

    await expect(main.getByText('Precio FOB')).toBeVisible()
    await expect(main.getByText(/17[.,]250/).first()).toBeVisible()
    await expect(main.getByText(/Compra China.*15[.,]100/)).toBeVisible()
    await expect(
      main.getByRole('button', { name: 'Editar precio' }),
    ).toBeVisible()
    // La categoría, con su enlace al listado filtrado, está en el Resumen, en el grupo «Datos» (cerrado por defecto).
    const datos = page.locator('#detail-section-resumen summary', {
      hasText: 'Datos',
    })
    await expect(datos).toHaveAttribute('aria-expanded', 'false')
    await datos.click()
    await expect(
      main.getByRole('link', { name: fx.china.categoryName }),
    ).toHaveAttribute('href', /origen=china&categoria=/)

    await expect(
      main.getByRole('button', { name: 'Ver la foto 3' }),
    ).toBeVisible()
    await expectMenu(page, ['Editar', 'Eliminar'])
  })

  test('«Cambiar fotos» y Editar abren el editor de siempre', async ({
    page,
  }) => {
    await open(page, 'china', fx.china.id, fx.china.name)
    const editor = page.getByRole('heading', { name: 'Editar vehículo' })
    await page.getByRole('button', { name: 'Cambiar fotos' }).click()
    await expect(editor).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(editor).toHaveCount(0)
    await openMenu(page)
    await page.getByRole('menuitem', { name: 'Editar' }).click()
    await expect(editor).toBeVisible()
  })

  test('?vtab=vitrina abre en Vitrina y ?vtab=fotos abre la ficha sin error', async ({
    page,
  }) => {
    await open(page, 'china', fx.china.id, fx.china.name, '?vtab=vitrina')
    await expect(
      strip(page).getByRole('button', { name: 'Vitrina' }),
    ).toHaveAttribute('aria-current', 'true')
    await expect(
      page.getByRole('switch', { name: /Publicar en el sitio/ }),
    ).toBeVisible()

    await open(page, 'china', fx.china.id, fx.china.name, '?vtab=fotos')
    await expect(
      strip(page).getByRole('button', { name: 'Resumen' }),
    ).toHaveAttribute('aria-current', 'true')
    await expect(
      page.getByRole('heading', { name: 'Página no encontrada' }),
    ).toHaveCount(0)
  })

  test('sin fotos ni precio: lo dice, sin rótulos vacíos', async ({ page }) => {
    await open(page, 'china', fx.chinaBare.id, fx.chinaBare.name)
    const main = page.getByRole('main')
    await expect(main.getByText('Sin fotos', { exact: true })).toBeAttached()
    await expect(
      main.getByText('Sin precio FOB', { exact: true }),
    ).toBeVisible()
    await expect(main.getByText(/^Compra China/)).toHaveCount(0)
    await expectNoUsaOnlyBlocks(page)
  })

  test.describe('el asesor', () => {
    test.use({ storageState: NO_SESSION })

    test('sin ☰, sin «Cambiar fotos» y sin editor de precio', async ({
      page,
    }) => {
      await loginAs(page, fx.advisorEmail)
      await open(page, 'china', fx.china.id, fx.china.name)
      const main = page.getByRole('main')
      await expect(main.getByRole('link', { name: 'Cotizar' })).toBeVisible()
      await expect(
        page.getByRole('button', { name: 'Más acciones' }),
      ).toHaveCount(0)
      await expect(
        page.getByRole('button', { name: 'Cambiar fotos' }),
      ).toHaveCount(0)
      await expect(
        page.getByRole('button', { name: 'Editar precio' }),
      ).toHaveCount(0)
      await expect(main.getByText('Precio FOB')).toBeVisible()
    })
  })
})

test.describe('Oficina', () => {
  test('el dueño: cabecera con VIN, placa y ubicación; precio y bloque interno', async ({
    page,
  }) => {
    await open(page, 'oficina', fx.office.id, fx.office.name)
    const main = page.getByRole('main')
    await expect(main.getByText('Disponible', { exact: true })).toBeVisible()
    await expect(main.getByText(`VIN: ${fx.office.vin}`)).toBeVisible()
    await expect(main.getByText(`Placa: ${fx.office.plate}`)).toBeVisible()
    await expect(
      main.getByText(`Ubicación: ${fx.office.location}`),
    ).toBeVisible()
    // No se repiten en el Resumen.
    await expect(main.getByText(fx.office.vin)).toHaveCount(1)
    expect(await sectionLabels(page)).toEqual([
      'Resumen',
      'Cotizaciones',
      'Vitrina',
    ])
    await expectNoUsaOnlyBlocks(page)

    await expect(main.getByText('Precio', { exact: true })).toBeVisible()
    await expect(main.getByText(/31[.,]000/).first()).toBeVisible()
    await expect(main.getByText('Negociable')).toBeVisible()
    await expect(
      main.getByRole('button', { name: 'Editar precio' }),
    ).toBeVisible()
    await expect(
      main.getByRole('region', { name: 'Interno — no mostrar al cliente' }),
    ).toContainText(fx.office.note)
    await expect(main.getByRole('region', { name: 'Reserva' })).toHaveCount(0)
    await expect(main.getByRole('region', { name: 'Venta' })).toHaveCount(0)
    await expect(
      main.getByRole('region', { name: 'Origen del vehículo' }),
    ).toHaveCount(0)

    await expect(
      main.getByRole('button', { name: 'Ver la foto 2' }),
    ).toBeVisible()
    await expectMenu(page, ['Editar', 'Eliminar'])
  })

  test('«Cambiar fotos» abre el editor de Oficina', async ({ page }) => {
    await open(page, 'oficina', fx.office.id, fx.office.name)
    await page.getByRole('button', { name: 'Cambiar fotos' }).click()
    await expect(
      page.getByRole('heading', { name: 'Editar vehículo' }),
    ).toBeVisible()
  })

  test('?vtab=vitrina abre en Vitrina y ?vtab=fotos abre la ficha sin error', async ({
    page,
  }) => {
    await open(page, 'oficina', fx.office.id, fx.office.name, '?vtab=vitrina')
    await expect(
      strip(page).getByRole('button', { name: 'Vitrina' }),
    ).toHaveAttribute('aria-current', 'true')
    await open(page, 'oficina', fx.office.id, fx.office.name, '?vtab=fotos')
    await expect(
      strip(page).getByRole('button', { name: 'Resumen' }),
    ).toHaveAttribute('aria-current', 'true')
  })

  test('vendida sin cotización final: el aviso de siempre, sin fotos ni precio', async ({
    page,
  }) => {
    await open(page, 'oficina', fx.officeSold.id, fx.officeSold.name)
    const main = page.getByRole('main')
    await expect(main.getByText('Vendido', { exact: true })).toBeVisible()
    await expect(main.getByRole('region', { name: 'Venta' })).toContainText(
      'Sin cotización final activa',
    )
    await expect(main.getByText('Sin precio', { exact: true })).toBeVisible()
    await expect(
      main.getByText('Este vehículo figura vendido en el catálogo.'),
    ).toBeVisible()
    await expectNoUsaOnlyBlocks(page)
  })

  test.describe('el asesor', () => {
    test.use({ storageState: NO_SESSION })

    test('sin ☰, sin bloque interno y sin editor de precio', async ({
      page,
    }) => {
      await loginAs(page, fx.advisorEmail)
      await open(page, 'oficina', fx.office.id, fx.office.name)
      const main = page.getByRole('main')
      await expect(main.getByRole('link', { name: 'Cotizar' })).toBeVisible()
      await expect(
        page.getByRole('button', { name: 'Más acciones' }),
      ).toHaveCount(0)
      await expect(
        page.getByRole('button', { name: 'Cambiar fotos' }),
      ).toHaveCount(0)
      await expect(
        page.getByRole('button', { name: 'Editar precio' }),
      ).toHaveCount(0)
      await expect(
        main.getByRole('region', { name: 'Interno — no mostrar al cliente' }),
      ).toHaveCount(0)
      await expect(main.getByText(fx.office.note)).toHaveCount(0)
    })
  })
})

test.describe('dealer', () => {
  test('el dueño: tipo, activa, VIN y ubicación; los dos precios con su fecha', async ({
    page,
  }) => {
    await open(page, 'dealer', fx.dealer.id, fx.dealer.title)
    const main = page.getByRole('main')
    await expect(main.getByText('Activa', { exact: true })).toBeVisible()
    await expect(main.getByText(`VIN: ${fx.dealer.vin}`)).toBeVisible()
    await expect(
      main.getByText(`Ubicación: ${fx.dealer.location}`),
    ).toBeVisible()
    expect(await sectionLabels(page)).toEqual(['Resumen', 'Cotizaciones'])
    await expectNoUsaOnlyBlocks(page)

    await expect(page.getByTestId('dealer-price-new')).toContainText('31,500')
    await expect(page.getByTestId('dealer-price-used')).toContainText('24,800')
    await expect(page.getByTestId('dealer-price-at')).toBeVisible()
    await expect(
      main.getByRole('link', { name: 'Cotizar a precio nuevo' }),
    ).toBeVisible()
    await expect(
      main.getByRole('link', { name: 'Cotizar a precio usado' }),
    ).toBeVisible()
    // El anuncio de origen va en su grupo del Resumen, cerrado por defecto.
    await page
      .locator('#detail-section-resumen summary', {
        hasText: 'Anuncio de origen',
      })
      .click()
    await expect(
      main.getByRole('link', { name: 'Ver el anuncio del dealer' }),
    ).toBeVisible()

    await expect(
      main.getByRole('button', { name: 'Ver la foto 2' }),
    ).toBeVisible()
    await expectMenu(page, ['Editar', 'Archivar', 'Borrar'], ['Desarchivar'])
  })

  test('«Cambiar fotos» abre el editor de la ficha', async ({ page }) => {
    await open(page, 'dealer', fx.dealer.id, fx.dealer.title)
    await page.getByRole('button', { name: 'Cambiar fotos' }).click()
    await expect(page.getByTestId('dealer-vehicle-modal')).toBeVisible()
  })

  test('?vtab=cotizaciones abre en Cotizaciones y ?vtab=fotos abre la ficha sin error', async ({
    page,
  }) => {
    await open(
      page,
      'dealer',
      fx.dealer.id,
      fx.dealer.title,
      '?vtab=cotizaciones',
    )
    await expect(
      strip(page).getByRole('button', { name: 'Cotizaciones' }),
    ).toHaveAttribute('aria-current', 'true')
    await open(page, 'dealer', fx.dealer.id, fx.dealer.title, '?vtab=fotos')
    await expect(
      strip(page).getByRole('button', { name: 'Resumen' }),
    ).toHaveAttribute('aria-current', 'true')
  })

  test('archivada: no ofrece «Cotizar» y el menú dice Desarchivar', async ({
    page,
  }) => {
    await open(page, 'dealer', fx.dealerArchived.id, fx.dealerArchived.title)
    const main = page.getByRole('main')
    await expect(main.getByText('Archivada', { exact: true })).toBeVisible()
    await expect(main.getByText(/no se ofrece para cotizar/)).toBeVisible()
    await expect(main.getByRole('link', { name: /Cotizar/ })).toHaveCount(0)
    await expectMenu(page, ['Editar', 'Desarchivar', 'Borrar'], ['Archivar'])
  })

  test('sin precios ni fotos: lo dice', async ({ page }) => {
    await open(page, 'dealer', fx.dealerBare.id, fx.dealerBare.title)
    const main = page.getByRole('main')
    await expect(
      main.getByText('Sin precio sugerido', { exact: true }),
    ).toBeVisible()
    await expect(main.getByText('Sin fotos', { exact: true })).toBeAttached()
    await expectNoUsaOnlyBlocks(page)
  })

  test.describe('el asesor', () => {
    test.use({ storageState: NO_SESSION })

    test('«Cotizar» sí, ☰ no', async ({ page }) => {
      await loginAs(page, fx.advisorEmail)
      await open(page, 'dealer', fx.dealer.id, fx.dealer.title)
      const main = page.getByRole('main')
      await expect(
        main.getByRole('link', { name: 'Cotizar a precio nuevo' }),
      ).toBeVisible()
      await expect(
        page.getByRole('button', { name: 'Más acciones' }),
      ).toHaveCount(0)
      await expect(
        page.getByRole('button', { name: 'Cambiar fotos' }),
      ).toHaveCount(0)
    })
  })
})

test.describe('en el celular', () => {
  test('390 px: ninguna de las tres fichas desborda y las fotos van antes que el precio', async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, 'sólo en el proyecto movil')
    const fichas: [Origin, string, string][] = [
      ['china', fx.china.id, fx.china.name],
      ['oficina', fx.office.id, fx.office.name],
      ['dealer', fx.dealer.id, fx.dealer.title],
    ]
    for (const [origin, id, title] of fichas) {
      await open(page, origin, id, title)
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      )
      expect(overflow, origin).toBeLessThanOrEqual(0)
      const y = async (loc: ReturnType<Page['locator']>) =>
        (await loc.first().boundingBox())!.y
      const ys = [
        await y(page.getByRole('heading', { level: 1 })),
        await y(page.getByRole('button', { name: 'Cambiar fotos' })),
        await y(strip(page)),
      ]
      expect(
        [...ys].sort((a, b) => a - b),
        origin,
      ).toEqual(ys)
    }
  })
})
