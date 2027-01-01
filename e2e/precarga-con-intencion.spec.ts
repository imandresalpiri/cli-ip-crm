import { expect, test, type Page } from '@playwright/test'

/**
 * Los enlaces de menú y de listado precargan sólo con intención (`components/ui/intent-link.tsx`): abrir una
 * pantalla no ejecuta en el servidor las demás. La precarga sólo existe en la app compilada (`pnpm test:e2e`);
 * sobre `next dev` no sale ninguna.
 *
 * Que algo NO se pida no tiene un estado observable que esperar: aquí `networkidle` es la espera correcta.
 */

/** Las rutas que el navegador pide como precarga, sin query, en el orden en que salen. */
function recordPrefetches(page: Page): string[] {
  const paths: string[] = []
  page.on('request', (request) => {
    const headers = request.headers()
    if (
      headers['next-router-prefetch'] ||
      headers['next-router-segment-prefetch']
    ) {
      paths.push(new URL(request.url()).pathname)
    }
  })
  return paths
}

async function openAndSettle(page: Page, path: string) {
  await page.goto(path)
  await page.waitForLoadState('networkidle')
}

const sideMenu = (page: Page) => page.locator('aside nav')

const menuLink = (page: Page, name: string) =>
  sideMenu(page).getByRole('link', { name, exact: true })

test('abrir el inicio no precarga el menú; el mouse sobre el enlace a Vehículos, sí', async ({
  page,
}) => {
  const prefetched = recordPrefetches(page)
  await openAndSettle(page, '/dashboard')

  // «Vehículos» es un acordeón: abrirlo deja a la vista sus enlaces, que llevan a `/vehiculos`.
  await sideMenu(page).getByText('Vehículos', { exact: true }).click()
  await expect(menuLink(page, 'USA')).toBeVisible()
  await page.waitForLoadState('networkidle')

  const menuPaths = await page
    .locator('aside a[href]')
    .evaluateAll((links) =>
      links.map((a) => new URL((a as HTMLAnchorElement).href).pathname),
    )
  expect(menuPaths).toContain('/vehiculos')
  expect(prefetched.filter((path) => menuPaths.includes(path))).toEqual([])

  await menuLink(page, 'USA').hover()
  await expect.poll(() => prefetched).toContain('/vehiculos')
})

test('un listado no precarga sus enlaces fijos hasta que se les pasa el mouse', async ({
  page,
}) => {
  const prefetched = recordPrefetches(page)
  await openAndSettle(page, '/vehiculos')
  expect(prefetched).toEqual([])

  await page.getByRole('link', { name: 'Papelera' }).hover()
  await expect.poll(() => prefetched).toContain('/vehiculos/papelera')
})

test('con el teclado, enfocar precarga y Enter navega', async ({ page }) => {
  const prefetched = recordPrefetches(page)
  await openAndSettle(page, '/dashboard')

  await menuLink(page, 'Agenda').focus()
  await expect.poll(() => prefetched).toContain('/agenda')

  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/agenda$/)
})

test('con el menú comprimido, el tooltip aparece y desaparece y el enlace precarga', async ({
  page,
}) => {
  const prefetched = recordPrefetches(page)
  await openAndSettle(page, '/dashboard')
  await page.getByRole('button', { name: 'Comprimir menú lateral' }).click()

  const agenda = sideMenu(page).locator('a[href="/agenda"]')
  await agenda.hover()
  await expect(page.getByRole('tooltip')).toHaveText('Agenda')
  await expect.poll(() => prefetched).toContain('/agenda')

  await page.mouse.move(600, 300)
  await expect(page.getByRole('tooltip')).toHaveCount(0)
})

test('Ctrl + clic y el botón del medio abren en otra pestaña', async ({
  page,
  context,
}) => {
  await openAndSettle(page, '/dashboard')

  for (const options of [
    { modifiers: ['ControlOrMeta' as const] },
    { button: 'middle' as const },
  ]) {
    const [tab] = await Promise.all([
      context.waitForEvent('page'),
      menuLink(page, 'Agenda').click(options),
    ])
    await expect(tab).toHaveURL(/\/agenda$/)
    await expect(page).toHaveURL(/\/dashboard$/)
    await tab.close()
  }
})

test('si la precarga falla no se ve ningún error y el clic navega', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  let aborted = 0
  await page.route('**/*', (route) => {
    if (!route.request().headers()['next-router-prefetch']) {
      return route.fallback()
    }
    aborted += 1
    return route.abort('internetdisconnected')
  })
  await openAndSettle(page, '/dashboard')

  await menuLink(page, 'Agenda').hover()
  await expect.poll(() => aborted).toBeGreaterThan(0)
  await expect(page).toHaveURL(/\/dashboard$/)

  await menuLink(page, 'Agenda').click()
  await expect(page).toHaveURL(/\/agenda$/)
  await expect(page.getByRole('heading', { name: 'Agenda' })).toBeVisible()
  expect(errors).toEqual([])
})

test(
  'en el celular, el menú no precarga al abrirse y el primer toque navega',
  { tag: '@movil' },
  async ({ page, isMobile }) => {
    test.skip(!isMobile, 'el menú móvil sólo existe en el celular')
    const prefetched = recordPrefetches(page)
    await openAndSettle(page, '/dashboard')

    await page.getByRole('button', { name: 'Menú', exact: true }).tap()
    const agenda = page.getByRole('link', { name: 'Agenda', exact: true })
    await expect(agenda).toBeVisible()
    await page.waitForLoadState('networkidle')
    expect(prefetched).toEqual([])

    await agenda.tap()
    await expect(page).toHaveURL(/\/agenda$/)
  },
)
