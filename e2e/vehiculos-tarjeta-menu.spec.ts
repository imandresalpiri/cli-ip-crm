import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  cleanupTarjetaMenu,
  createTarjetaMenuFixture,
  dealerIsActive,
  rootTrashed,
  setAdvisorShowcaseKey,
  showcaseRow,
  tarjetaMenuUsaRow,
  TARJETA_MENU_PREFIX,
  trashShowcaseVehicle,
  type TarjetaMenuFixture,
} from './fixtures/db'
import { loginAs } from './fixtures/login'

/**
 * La tarjeta de vehículo de los cuatro listados: el origen sobre la foto, el menú ☰ con las acciones de la ficha (Cotizar,
 * Ver ficha, Editar, Habilitar/Quitar de la web, papelera o archivar) y el estado con clic (USA). Después de cada acción la
 * tarjeta se actualiza y el listado conserva filtros, página y posición. Lo que se mide es lo que dejó la BASE, no sólo lo que
 * pinta la pantalla. Corre en escritorio y en 390 px (`movil`).
 */

let fx: TarjetaMenuFixture

function cardLink(page: Page, name: string): Locator {
  return page.getByRole('link', { name: `Ver ${name}`, exact: true })
}

function card(page: Page, name: string): Locator {
  return page
    .locator('div.relative.overflow-hidden')
    .filter({ has: cardLink(page, name) })
    .last()
}

function menuButton(page: Page, name: string): Locator {
  return card(page, name).getByRole('button', {
    name: `Acciones de ${name}`,
    exact: true,
  })
}

function menuItem(page: Page, label: RegExp | string): Locator {
  return page.getByRole('menuitem', { name: label })
}

function toast(page: Page, text: string): Locator {
  return page.locator('[data-sonner-toast]').filter({ hasText: text })
}

async function openMenu(page: Page, name: string): Promise<void> {
  await expect(card(page, name)).toBeVisible()
  await menuButton(page, name).click()
  await expect(menuItem(page, /^Ver ficha/)).toBeVisible()
}

async function gotoList(
  page: Page,
  q: string,
  origin: 'usa' | 'china' | 'oficina' | 'dealer' = 'usa',
  extra = '',
): Promise<void> {
  const own = origin === 'usa' ? '' : `origen=${origin}&`
  await page.goto(`/vehiculos?${own}q=${encodeURIComponent(q)}${extra}`)
}

/** «Habilitar para web» → confirmar → toast. */
async function publishFromMenu(page: Page, name: string): Promise<void> {
  await openMenu(page, name)
  await menuItem(page, /^Habilitar para web/).click()
  await page.getByRole('button', { name: 'Publicar', exact: true }).click()
  await expect(toast(page, 'Publicado en el sitio')).toBeVisible()
}

async function unpublishFromMenu(page: Page, name: string): Promise<void> {
  await openMenu(page, name)
  await menuItem(page, /^Quitar de la web/).click()
  await expect(toast(page, 'Quitado del sitio')).toBeVisible()
}

async function trashFromMenu(page: Page, name: string): Promise<void> {
  await openMenu(page, name)
  await menuItem(page, /^Enviar a papelera/).click()
  await page
    .getByRole('button', { name: 'Mandar a la papelera', exact: true })
    .click()
  await expect(card(page, name)).toHaveCount(0)
}

/** El «Cambiar estado» abierto sobre el listado (el Modal del repo no lleva rol de diálogo: se ubica por su título). */
function stateModal(page: Page): Locator {
  return page
    .locator('div.fixed.inset-0')
    .filter({ has: page.getByRole('heading', { name: 'Cambiar estado' }) })
}

/** Cambiar estado desde la píldora: el destino y «Mover sin nota». */
async function changeState(
  page: Page,
  name: string,
  target: string,
): Promise<void> {
  await card(page, name)
    .getByRole('button', { name: 'Cambiar estado', exact: true })
    .click()
  const modal = stateModal(page)
  await expect(modal).toBeVisible()
  await modal.getByRole('button', { name: new RegExp(`^${target}`) }).click()
  await page.getByRole('button', { name: 'Mover sin nota' }).click()
}

test.describe('como dueño', { tag: '@movil' }, () => {
  test.beforeAll(() => {
    fx = createTarjetaMenuFixture()
  })
  test.afterAll(() => {
    cleanupTarjetaMenu()
  })

  test('cada origen lleva su tag sobre la foto y su menú ☰', async ({
    page,
  }) => {
    const cases = [
      { origin: 'usa', name: fx.usaOwner.name, tag: /USA/i },
      { origin: 'china', name: fx.china.name, tag: /China/i },
      { origin: 'oficina', name: fx.office.name, tag: /Oficina/i },
      { origin: 'dealer', name: fx.dealer.name, tag: /Dealer/i },
    ] as const
    for (const c of cases) {
      await gotoList(page, c.name, c.origin)
      const target = card(page, c.name)
      await expect(target).toBeVisible()
      await expect(target.getByTestId('origin-tag')).toHaveText(c.tag)
      await expect(menuButton(page, c.name)).toBeVisible()
    }
  })

  test('un nombre largo no rompe la tarjeta ni el ancho de la página', async ({
    page,
  }) => {
    await gotoList(page, `${TARJETA_MENU_PREFIX} usa nombre largo`)
    const target = card(page, fx.usaLong.name)
    await expect(target).toBeVisible()
    await expect(menuButton(page, fx.usaLong.name)).toBeVisible()
    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth,
    )
    expect(overflow).toBe(false)
  })

  test('USA: el menú abre sin pedir nada al servidor y el estado pide una sola vez al abrirse', async ({
    page,
  }) => {
    const posts: string[] = []
    page.on('request', (req) => {
      if (req.method() === 'POST') {
        posts.push(req.url())
      }
    })
    await gotoList(page, fx.usaPagedQ)
    await expect(card(page, `${fx.usaPagedQ} 001`)).toBeVisible()
    const afterLoad = posts.length
    await openMenu(page, `${fx.usaPagedQ} 001`)
    await page.keyboard.press('Escape')
    expect(posts.length, 'abrir el ☰ no pide nada').toBe(afterLoad)
    await gotoList(page, fx.usaOwner.name)
    await expect(card(page, fx.usaOwner.name)).toBeVisible()
    const before = posts.length
    await card(page, fx.usaOwner.name)
      .getByRole('button', { name: 'Cambiar estado', exact: true })
      .click()
    await expect(stateModal(page)).toBeVisible()
    await expect(page.getByRole('status')).toHaveCount(0)
    expect(posts.length - before, 'una sola consulta, de este vehículo').toBe(1)
  })

  test('USA: cambiar el estado desde la tarjeta deja el listado donde estaba', async ({
    page,
  }) => {
    await gotoList(page, fx.usaOwner.name)
    await changeState(page, fx.usaOwner.name, 'Relist')
    await expect(stateModal(page)).toBeHidden()
    await expect(card(page, fx.usaOwner.name)).toContainText('Relist')
    expect(tarjetaMenuUsaRow(fx.usaOwner.id).state).toBe('Relist')
    expect(new URL(page.url()).searchParams.get('q')).toBe(fx.usaOwner.name)
  })

  test('USA: un vehículo sin estado también se puede mover desde la tarjeta', async ({
    page,
  }) => {
    await gotoList(page, fx.usaNoState.name)
    await changeState(page, fx.usaNoState.name, 'En subasta')
    await expect(card(page, fx.usaNoState.name)).toContainText('En subasta')
    expect(tarjetaMenuUsaRow(fx.usaNoState.id).state).toBe('En subasta')
  })

  test('USA: sin red el cambio de estado dice por qué y el modal sigue abierto', async ({
    page,
    context,
  }) => {
    await gotoList(page, fx.usaGone.name)
    await card(page, fx.usaGone.name)
      .getByRole('button', { name: 'Cambiar estado', exact: true })
      .click()
    const modal = stateModal(page)
    await expect(
      modal.getByRole('button', { name: /^En subasta/ }),
    ).toBeEnabled()
    await context.setOffline(true)
    try {
      await modal.getByRole('button', { name: /^En subasta/ }).click()
      await page.getByRole('button', { name: 'Mover sin nota' }).click()
      await expect(modal).toContainText('Sin conexión')
      await expect(modal).toBeVisible()
    } finally {
      await context.setOffline(false)
    }
    expect(tarjetaMenuUsaRow(fx.usaGone.id).state).toBeNull()
  })

  test('USA: si otra persona lo mandó a la papelera, el error es el de la base y el modal sigue abierto', async ({
    page,
  }) => {
    await gotoList(page, fx.usaGone.name)
    await card(page, fx.usaGone.name)
      .getByRole('button', { name: 'Cambiar estado', exact: true })
      .click()
    const modal = stateModal(page)
    await expect(
      modal.getByRole('button', { name: /^En subasta/ }),
    ).toBeEnabled()
    trashShowcaseVehicle('vehicles', fx.usaGone.id)
    await modal.getByRole('button', { name: /^En subasta/ }).click()
    await page.getByRole('button', { name: 'Mover sin nota' }).click()
    await expect(modal.locator('p.text-\\(--color-rust\\)')).toBeVisible()
    await expect(modal).toBeVisible()
    expect(tarjetaMenuUsaRow(fx.usaGone.id).state).toBeNull()
  })

  test('USA: la Vitrina se abre desde el estado en la web y «Volver» deja la página y la búsqueda', async ({
    page,
  }) => {
    await gotoList(page, fx.usaPagedQ, 'usa', '&page=2')
    const badge = page
      .getByRole('link', { name: /^Ir a la Vitrina de / })
      .first()
    await expect(badge).toBeVisible()
    await badge.click()
    await page.waitForURL(
      (url) =>
        /^\/vehiculos\/usa\/[0-9a-f-]+$/.test(url.pathname) &&
        url.searchParams.get('vtab') === 'vitrina',
    )
    await expect(
      page
        .getByRole('navigation', { name: 'Secciones del vehículo' })
        .getByRole('button', { name: 'Vitrina' }),
    ).toBeVisible()
    await page
      .getByRole('main')
      .getByRole('link', { name: 'Inventario', exact: true })
      .click()
    await page.waitForURL((url) => url.pathname === '/vehiculos')
    const search = new URL(page.url()).searchParams
    expect(search.get('q')).toBe(fx.usaPagedQ)
    expect(search.get('page')).toBe('2')
  })

  test('USA: habilitar y quitar de la web desde el ☰ escribe en la base y no mueve el listado', async ({
    page,
  }) => {
    const name = fx.usaLong.name
    await gotoList(page, `${TARJETA_MENU_PREFIX} usa nombre largo`)
    await publishFromMenu(page, name)
    expect(tarjetaMenuUsaRow(fx.usaLong.id).isPublic).toBe(true)
    await unpublishFromMenu(page, name)
    expect(tarjetaMenuUsaRow(fx.usaLong.id).isPublic).toBe(false)
    expect(new URL(page.url()).searchParams.get('q')).toBe(
      `${TARJETA_MENU_PREFIX} usa nombre largo`,
    )
  })

  test('USA: tras una acción el listado conserva la posición del scroll', async ({
    page,
  }) => {
    await gotoList(page, fx.usaPagedQ)
    const name = `${fx.usaPagedQ} 018`
    await card(page, name).scrollIntoViewIfNeeded()
    const before = await page.evaluate(() => window.scrollY)
    await publishFromMenu(page, name)
    await expect(card(page, name)).toBeVisible()
    const after = await page.evaluate(() => window.scrollY)
    expect(Math.abs(after - before)).toBeLessThan(80)
    await unpublishFromMenu(page, name)
  })

  test('USA: Editar abre el editor de la ficha sobre el listado y la tarjeta se actualiza', async ({
    page,
  }) => {
    const q = `${TARJETA_MENU_PREFIX} usa sin estado`
    await gotoList(page, q)
    await openMenu(page, fx.usaNoState.name)
    await menuItem(page, /^Editar/).click()
    const newName = `${fx.usaNoState.name} editado`
    const field = page.locator('input[name="name"]')
    await expect(field).toBeVisible()
    await field.fill(newName)
    await page.getByRole('button', { name: 'Guardar cambios' }).click()
    await expect(toast(page, 'Vehículo actualizado')).toBeVisible()
    await expect(card(page, newName)).toBeVisible()
    expect(new URL(page.url()).searchParams.get('q')).toBe(q)
    expect(tarjetaMenuUsaRow(fx.usaNoState.id).name).toBe(newName)
  })

  test('USA: Enviar a papelera lo saca del listado y lo deja en la papelera', async ({
    page,
  }) => {
    const q = `${TARJETA_MENU_PREFIX} usa nombre largo`
    await gotoList(page, q)
    await trashFromMenu(page, fx.usaLong.name)
    expect(tarjetaMenuUsaRow(fx.usaLong.id).trashed).toBe(true)
    expect(new URL(page.url()).searchParams.get('q')).toBe(q)
  })

  test('USA: todo el menú se maneja con teclado', async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, 'sin teclado en el celular')
    await gotoList(page, fx.usaPagedQ)
    const name = `${fx.usaPagedQ} 002`
    const trigger = menuButton(page, name)
    await trigger.focus()
    await page.keyboard.press('Enter')
    await expect(menuItem(page, /^Ver ficha/)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(menuItem(page, /^Ver ficha/)).toBeHidden()
    await expect(trigger).toBeFocused()

    await page.keyboard.press('Enter')
    for (let i = 0; i < 6; i += 1) {
      const focused = await page.evaluate(
        () => document.activeElement?.textContent ?? '',
      )
      if (/^Habilitar para web/.test(focused)) {
        break
      }
      await page.keyboard.press('ArrowDown')
    }
    await expect(menuItem(page, /^Habilitar para web/)).toBeFocused()
    await page.keyboard.press('Enter')
    const confirm = page.getByRole('button', { name: 'Publicar', exact: true })
    await expect(confirm).toBeVisible()
    await confirm.focus()
    await page.keyboard.press('Enter')
    await expect(toast(page, 'Publicado en el sitio')).toBeVisible()
    await unpublishFromMenu(page, name)
  })

  test('China: menú completo, publicar refresca la tarjeta, Editar y papelera', async ({
    page,
  }) => {
    await gotoList(page, fx.china.name, 'china')
    await openMenu(page, fx.china.name)
    for (const label of [
      /^Cotizar/,
      /^Editar/,
      /^Habilitar para web/,
      /^Enviar a papelera/,
    ]) {
      await expect(menuItem(page, label)).toBeVisible()
    }
    await page.keyboard.press('Escape')
    await publishFromMenu(page, fx.china.name)
    expect(showcaseRow('catalog_vehicles', fx.china.id).is_public).toBe(true)
    await openMenu(page, fx.china.name)
    await expect(menuItem(page, /^Quitar de la web/)).toBeVisible()
    await menuItem(page, /^Editar/).click()
    await expect(
      page.getByRole('heading', { name: 'Editar vehículo' }),
    ).toBeVisible()
    await page.keyboard.press('Escape')
    await trashFromMenu(page, fx.china.name)
    expect(rootTrashed('catalog_vehicles', fx.china.id)).toBe(true)
  })

  test('Oficina: publicar y mandar a la papelera desde la tarjeta', async ({
    page,
  }) => {
    await gotoList(page, fx.office.name, 'oficina')
    await publishFromMenu(page, fx.office.name)
    expect(showcaseRow('office_vehicles', fx.office.id).is_public).toBe(true)
    await trashFromMenu(page, fx.office.name)
    expect(rootTrashed('office_vehicles', fx.office.id)).toBe(true)
  })

  test('dealer: archiva y desarchiva desde el ☰, sin web ni papelera', async ({
    page,
  }) => {
    await gotoList(page, fx.dealer.name, 'dealer', '&estado=all')
    await openMenu(page, fx.dealer.name)
    await expect(menuItem(page, /^Habilitar para web/)).toHaveCount(0)
    await expect(menuItem(page, /^Enviar a papelera/)).toHaveCount(0)
    await menuItem(page, /^Archivar/).click()
    await expect(card(page, fx.dealer.name)).toContainText('Archivada')
    expect(dealerIsActive(fx.dealer.id)).toBe(false)
    await openMenu(page, fx.dealer.name)
    await menuItem(page, /^Desarchivar/).click()
    await expect(card(page, fx.dealer.name)).not.toContainText('Archivada')
    expect(dealerIsActive(fx.dealer.id)).toBe(true)
  })
})

test.describe('como asesor', { tag: '@movil' }, () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  test.beforeAll(() => {
    fx = createTarjetaMenuFixture()
  })
  test.afterAll(() => {
    setAdvisorShowcaseKey(true)
    cleanupTarjetaMenu()
  })
  test.beforeEach(async ({ page }) => {
    await loginAs(page, 'asesor1@importadora.bo')
  })

  test('en un vehículo ajeno no hay Editar ni papelera, y sin estado sí lo mueve', async ({
    page,
  }) => {
    await gotoList(page, fx.usaNoState.name)
    await openMenu(page, fx.usaNoState.name)
    await expect(menuItem(page, /^Cotizar/)).toBeVisible()
    await expect(menuItem(page, /^Habilitar para web/)).toBeVisible()
    await expect(menuItem(page, /^Editar/)).toHaveCount(0)
    await expect(menuItem(page, /^Enviar a papelera/)).toHaveCount(0)
    await page.keyboard.press('Escape')

    await changeState(page, fx.usaNoState.name, 'En subasta')
    await expect(card(page, fx.usaNoState.name)).toContainText('En subasta')
    expect(tarjetaMenuUsaRow(fx.usaNoState.id).state).toBe('En subasta')
    // Desde «En subasta» el asesor no tiene destinos: la píldora se ve, sin clic.
    await expect(
      card(page, fx.usaNoState.name).getByRole('button', {
        name: 'Cambiar estado',
      }),
    ).toHaveCount(0)
  })

  test('en su propio vehículo sí edita y manda a la papelera', async ({
    page,
  }) => {
    await gotoList(page, fx.usaAdvisor.name)
    await openMenu(page, fx.usaAdvisor.name)
    await expect(menuItem(page, /^Editar/)).toBeVisible()
    await expect(menuItem(page, /^Enviar a papelera/)).toBeVisible()
    await page.keyboard.press('Escape')
    await publishFromMenu(page, fx.usaAdvisor.name)
    expect(tarjetaMenuUsaRow(fx.usaAdvisor.id).isPublic).toBe(true)
    await unpublishFromMenu(page, fx.usaAdvisor.name)
    await trashFromMenu(page, fx.usaAdvisor.name)
    expect(tarjetaMenuUsaRow(fx.usaAdvisor.id).trashed).toBe(true)
  })

  test('sin la clave de vitrina no hay «Habilitar» y el estado en la web no lleva clic', async ({
    page,
  }) => {
    setAdvisorShowcaseKey(false)
    try {
      await gotoList(page, fx.usaOwner.name)
      await openMenu(page, fx.usaOwner.name)
      await expect(menuItem(page, /^Habilitar para web/)).toHaveCount(0)
      await expect(menuItem(page, /^Quitar de la web/)).toHaveCount(0)
      await page.keyboard.press('Escape')
      await expect(
        card(page, fx.usaOwner.name).getByRole('link', {
          name: /^Ir a la Vitrina de /,
        }),
      ).toHaveCount(0)
    } finally {
      setAdvisorShowcaseKey(true)
    }
  })

  test('en una ficha ajena en «En subasta» el estado se ve sin clic', async ({
    page,
  }) => {
    await gotoList(page, fx.usaOwner.name)
    await expect(card(page, fx.usaOwner.name)).toContainText('En subasta')
    await expect(
      card(page, fx.usaOwner.name).getByRole('button', {
        name: 'Cambiar estado',
      }),
    ).toHaveCount(0)
  })
})
