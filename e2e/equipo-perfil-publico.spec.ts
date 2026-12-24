import { expect, test, type Page } from '@playwright/test'
import {
  profileRoleOf,
  profileWhatsappFacts,
  restoreProfiles,
  setProfileWhatsapp,
  snapshotProfiles,
  webAsesorOf,
} from './fixtures/db'
import { loginAs } from './fixtures/login'

test.describe('', { tag: '@movil' }, () => {
  /**
   * El perfil público de cualquier rol (`docs/DECISIONES.md`, 2026-12-22): el dueño o un admin
   * cargan los datos públicos de una persona de cualquier rol y la publican; con usuario y WhatsApp
   * público aparece en `web.asesores`, siempre como «Asesor». Un admin no cambia el del dueño.
   *
   * Lo que se mide es lo que lee el SITIO (`web.asesores`, como postgres) y lo que ve Equipo.
   */
  test.use({ storageState: { cookies: [], origins: [] } })

  const OWNER = 'owner@importadora.bo'
  const ADMIN = 'admin@importadora.bo'
  /** Andrea Peñaloza: administradora, con handle, perfil público apagado. */
  const ADMIN2 = 'admin2@importadora.bo'
  const NUMERO = '+59170078901'

  let snapshot: string

  test.beforeAll(() => {
    snapshot = snapshotProfiles([ADMIN2, ADMIN, OWNER])
  })

  test.afterEach(() => {
    restoreProfiles(snapshot)
  })

  /** El drawer de una persona en `/configuracion/equipo`, abierto por su fila. */
  async function openDrawer(page: Page, email: string) {
    await page.goto('/configuracion/equipo')
    await page
      .getByText(email, { exact: true })
      .filter({ visible: true })
      .first()
      .click()
    const dialog = page
      .getByRole('dialog')
      .filter({ has: page.getByTestId('public-profile-checklist') })
    await expect(dialog).toBeVisible()
    return dialog
  }

  function publicSwitch(dialog: ReturnType<Page['getByRole']>) {
    return dialog.getByRole('checkbox', { name: /Puede firmar guías del blog/ })
  }

  function appearsBadge(dialog: ReturnType<Page['getByRole']>) {
    return dialog.getByTestId('public-profile-checklist').locator('.badge')
  }

  /** Carga el WhatsApp como lo escribe la gente y guarda los datos públicos. */
  async function saveWhatsapp(
    dialog: ReturnType<Page['getByRole']>,
    specialties?: string,
  ) {
    await dialog.getByPlaceholder('+591 7123 4567').fill('+591 7007 8901')
    if (specialties != null) {
      await dialog
        .getByPlaceholder('SUVs, Pickups, Eléctricos')
        .fill(specialties)
    }
    await dialog.getByRole('button', { name: 'Guardar datos públicos' }).click()
    await expect(dialog.getByText('Guardado', { exact: true })).toBeVisible()
  }

  /** Prende el interruptor y acepta la confirmación. */
  async function turnOn(page: Page, dialog: ReturnType<Page['getByRole']>) {
    await publicSwitch(dialog).click()
    await page.getByRole('button', { name: 'Confirmar', exact: true }).click()
    await expect(publicSwitch(dialog)).toBeChecked()
  }

  test('el dueño carga los datos de una administradora, la publica, la vista la devuelve como Asesor, y al apagar deja de salir', async ({
    page,
  }) => {
    setProfileWhatsapp(ADMIN2, {
      publicWhatsapp: null,
      socialWa: null,
      isPublicProfile: false,
    })
    await loginAs(page, OWNER)
    const dialog = await openDrawer(page, ADMIN2)

    // Sin «Cargo»: el sitio dice siempre «Asesor». Y nada de «sólo para asesores».
    await expect(dialog.getByText('Cargo', { exact: true })).toHaveCount(0)
    await expect(dialog.getByText(/sólo para asesores/)).toHaveCount(0)

    await saveWhatsapp(dialog, 'Logística, Aduana')
    await expect(dialog.getByText('Tiene WhatsApp público')).toBeVisible()

    await turnOn(page, dialog)
    await expect(appearsBadge(dialog)).toHaveText('Sí')
    await expect
      .poll(() => webAsesorOf(ADMIN2))
      .toEqual({ cargo: 'Asesor', handle: 'andrea-penaloza', whatsapp: NUMERO })
    // Publicarla no la vuelve asesora.
    expect(profileRoleOf(ADMIN2)).toBe('admin')

    // Apagar nunca pide confirmación y la saca del sitio.
    await publicSwitch(dialog).click()
    await expect(publicSwitch(dialog)).not.toBeChecked()
    await expect(appearsBadge(dialog)).toHaveText('No')
    await expect.poll(() => webAsesorOf(ADMIN2)).toBeNull()
    expect(profileWhatsappFacts(ADMIN2).isPublicProfile).toBe(false)
  })

  test('a otro rol se le deja prender sin WhatsApp: firma guías y la pantalla dice que no aparece', async ({
    page,
  }) => {
    setProfileWhatsapp(ADMIN2, {
      publicWhatsapp: null,
      socialWa: null,
      isPublicProfile: false,
    })
    await loginAs(page, OWNER)
    const dialog = await openDrawer(page, ADMIN2)

    await expect(dialog.getByText('Falta el WhatsApp público')).toBeVisible()
    await expect(publicSwitch(dialog)).toBeEnabled()
    await expect(dialog.getByText(/Todavía no se puede activar/)).toHaveCount(0)

    await turnOn(page, dialog)
    await expect(
      dialog.getByText(
        'No aparece en la página de asesores hasta tener el WhatsApp público',
      ),
    ).toBeVisible()
    await expect(appearsBadge(dialog)).toHaveText('No')
    await expect
      .poll(() => profileWhatsappFacts(ADMIN2).isPublicProfile)
      .toBe(true)
    expect(webAsesorOf(ADMIN2)).toBeNull()
  })

  test('una administradora se publica a sí misma', async ({ page }) => {
    setProfileWhatsapp(ADMIN2, {
      publicWhatsapp: null,
      socialWa: null,
      isPublicProfile: false,
    })
    await loginAs(page, ADMIN2)
    const dialog = await openDrawer(page, ADMIN2)

    await saveWhatsapp(dialog)
    await turnOn(page, dialog)
    await expect(appearsBadge(dialog)).toHaveText('Sí')
    await expect
      .poll(() => webAsesorOf(ADMIN2))
      .toEqual({ cargo: 'Asesor', handle: 'andrea-penaloza', whatsapp: NUMERO })
  })

  test('un admin no puede cambiar el perfil público del dueño', async ({
    page,
  }) => {
    const before = profileWhatsappFacts(OWNER)
    await loginAs(page, ADMIN)
    const dialog = await openDrawer(page, OWNER)

    await expect(publicSwitch(dialog)).toBeDisabled()
    await expect(
      dialog.getByText('El perfil público del dueño lo cambia sólo el dueño.'),
    ).toBeVisible()
    await expect(dialog.getByPlaceholder('+591 7123 4567')).toBeDisabled()
    await expect(
      dialog.getByRole('button', { name: 'Guardar datos públicos' }),
    ).toBeDisabled()
    expect(profileWhatsappFacts(OWNER)).toEqual(before)
  })
})
