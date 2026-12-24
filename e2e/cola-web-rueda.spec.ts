import {
  expect,
  test,
  type APIRequestContext,
  type Page,
} from '@playwright/test'
import {
  restoreWebQueue,
  snapshotWebQueue,
  webQueueAuditCount,
  webQueueMembership,
} from './fixtures/db'
import { loginAs } from './fixtures/login'

test.describe('', { tag: '@movil' }, () => {
  /**
   * La rueda de contactos web por rol y por persona (`docs/DECISIONES.md`, 2026-12-22): desde
   * `/configuracion/cola-web` el dueño o un admin marcan qué roles entran y la excepción de cada
   * persona; la regla vive en la base (`web_queue_membership()`) y cada cambio queda en la bitácora.
   * Un asesor sólo cambia su propia disponibilidad.
   *
   * Lo que se mide es lo que dice la BASE (como postgres) y lo que ve la pantalla. Al terminar, los
   * roles marcados y la cola vuelven a como estaban.
   */
  test.use({ storageState: { cookies: [], origins: [] } })

  const OWNER = 'owner@importadora.bo'
  /** Andrea Peñaloza: admin, fuera de la rueda en el seed (sólo Asesor está marcado). */
  const ADMIN2 = 'admin2@importadora.bo'
  /** Miguel Torrez: asesor, dentro por su rol. */
  const ASESOR1 = 'asesor1@importadora.bo'
  /** Sofía Ramos: asesor, dentro por su rol. */
  const ASESOR2 = 'asesor2@importadora.bo'
  const ASESOR2_ID = '00000000-0000-0000-0000-000000000004'

  const AUTH_URL = process.env['NEXT_PUBLIC_SUPABASE_URL'] ?? ''
  const API_KEY = process.env['NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'] ?? ''

  let snapshot: string

  test.beforeAll(() => {
    snapshot = snapshotWebQueue()
  })

  test.afterEach(() => {
    restoreWebQueue(snapshot)
  })

  async function openColaWeb(page: Page) {
    await loginAs(page, OWNER)
    await page.goto('/configuracion/cola-web')
    await expect(
      page.getByRole('heading', { name: 'Roles en la rueda' }),
    ).toBeVisible()
  }

  function roleSwitch(page: Page, name: string) {
    return page.getByRole('switch', { name: `Rol ${name} en la rueda` })
  }

  function personRow(page: Page, name: string) {
    return page.getByRole('row').filter({ hasText: name })
  }

  test('el dueño prende el rol Admin: los admins entran por su rol y queda en la bitácora', async ({
    page,
  }) => {
    const before = webQueueAuditCount('web_queue_role_changed')
    expect(webQueueMembership(ADMIN2)).toBe('fuera:no_role:-')

    await openColaWeb(page)
    const admin = roleSwitch(page, 'Admin')
    await expect(admin).toHaveAttribute('aria-checked', 'false')
    await admin.click()
    await expect(admin).toHaveAttribute('aria-checked', 'true')

    await expect(
      personRow(page, 'Andrea Peñaloza').getByTestId('cola-web-estado'),
    ).toHaveText('Dentro por su rol Admin')
    expect(webQueueMembership(ADMIN2)).toBe('dentro:role:Admin')
    expect(webQueueAuditCount('web_queue_role_changed')).toBe(before + 1)
  })

  test('«Siempre fuera» saca a un asesor aunque su rol siga marcado', async ({
    page,
  }) => {
    const before = webQueueAuditCount('web_queue_person_changed')
    await openColaWeb(page)
    const row = personRow(page, 'Miguel Torrez')
    await expect(row.getByTestId('cola-web-estado')).toHaveText(
      'Dentro por su rol Asesor',
    )

    await row.getByRole('radio', { name: 'Siempre fuera' }).click()
    await expect(row.getByTestId('cola-web-estado')).toHaveText('Fuera a mano')
    await expect(
      row.getByRole('radio', { name: 'Siempre fuera' }),
    ).toHaveAttribute('aria-checked', 'true')
    expect(webQueueMembership(ASESOR1)).toBe('fuera:manual_out:Asesor')
    expect(webQueueAuditCount('web_queue_person_changed')).toBe(before + 1)
  })

  test('apagar el único rol con gente pide confirmar; cancelar no cambia nada', async ({
    page,
  }) => {
    const before = webQueueAuditCount('web_queue_role_changed')
    await openColaWeb(page)
    const asesor = roleSwitch(page, 'Asesor')
    await expect(asesor).toHaveAttribute('aria-checked', 'true')

    await asesor.click()
    // El diálogo de `useConfirm` (un `Modal` sin rol de diálogo): se lo encuentra por su texto.
    const message = page.getByText(
      'Nadie queda en la rueda. Todo contacto del sitio irá al WhatsApp general de la empresa.',
    )
    await expect(message).toBeVisible()
    await page.getByRole('button', { name: 'Cancelar', exact: true }).click()
    await expect(message).toBeHidden()

    await expect(asesor).toHaveAttribute('aria-checked', 'true')
    expect(webQueueMembership(ASESOR1)).toBe('dentro:role:Asesor')
    expect(webQueueAuditCount('web_queue_role_changed')).toBe(before)
  })

  test('un asesor que abre cola-web no la ve: termina en su inicio', async ({
    page,
  }) => {
    await loginAs(page, ASESOR2)
    await page.goto('/configuracion/cola-web')
    // `requireRole` lo manda a /dashboard, que a un asesor lo lleva a /leads.
    await page.waitForURL((url) => !url.pathname.startsWith('/configuracion'))
    await expect(
      page.getByRole('heading', { name: 'Roles en la rueda' }),
    ).toHaveCount(0)
  })

  async function signIn(request: APIRequestContext, email: string) {
    const res = await request.post(
      `${AUTH_URL}/auth/v1/token?grant_type=password`,
      {
        headers: { apikey: API_KEY },
        data: { email, password: 'password123' },
      },
    )
    expect(res.status(), `iniciar sesión como ${email}`).toBe(200)
    return ((await res.json()) as { access_token: string }).access_token
  }

  test('por la API, el asesor sólo cambia su disponibilidad; al pausarse ve el aviso y se reactiva', async ({
    page,
    request,
    isMobile,
  }) => {
    test.skip(
      isMobile,
      'La API no depende del ancho; el aviso ya se mide en escritorio',
    )
    const jwt = await signIn(request, ASESOR2)
    const headers = {
      apikey: API_KEY,
      Authorization: `Bearer ${jwt}`,
      'Content-Type': 'application/json',
    }
    const ownRow = `${AUTH_URL}/rest/v1/web_advisor_queue?advisor_id=eq.${ASESOR2_ID}`

    const enable = await request.patch(ownRow, {
      headers,
      data: { is_enabled: true },
    })
    expect(enable.status(), 'su propia excepción').toBeGreaterThanOrEqual(400)
    expect(((await enable.json()) as { code: string }).code).toBe('42501')

    const rpc = await request.post(
      `${AUTH_URL}/rest/v1/rpc/set_web_queue_person`,
      {
        headers,
        data: {
          p_user_id: ASESOR2_ID,
          p_is_enabled: true,
          p_expected_is_enabled: null,
        },
      },
    )
    expect(rpc.status(), 'la RPC de la excepción').toBeGreaterThanOrEqual(400)
    expect(((await rpc.json()) as { code: string }).code).toBe('42501')
    expect(webQueueMembership(ASESOR2)).toBe('dentro:role:Asesor')

    const pause = await request.patch(ownRow, {
      headers: { ...headers, Prefer: 'return=representation' },
      data: { is_available: false },
    })
    expect(pause.status(), 'su disponibilidad').toBe(200)
    expect(
      ((await pause.json()) as { is_available: boolean }[]).map(
        (r) => r.is_available,
      ),
    ).toEqual([false])

    await loginAs(page, ASESOR2)
    const banner = page.getByText(
      'Estás desconectado de la cola de contactos web',
    )
    await expect(banner).toBeVisible()
    await page.getByRole('button', { name: 'Reactivar' }).click()
    await expect(banner).toBeHidden()
  })
})
