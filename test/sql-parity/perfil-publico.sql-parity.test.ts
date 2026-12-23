import { describe, expect, it } from 'vitest'

import { perfilPublicoProbe, readMigration } from './catalog'

/**
 * Cualquier rol aparece como asesor en la web, y nadie se publica solo (docs/DECISIONES.md, 2026-12-22; migración
 * `20261222130000_perfil_publico_cualquier_rol.sql`).
 *
 * El comportamiento sale de la sonda (`perfil-publico-probe.ts`): corre en `gen:sql-snapshot` como `postgres` y deshace cada
 * caso. Acá se lee el resultado congelado, así que `pnpm test` no necesita docker. Las condiciones de la vista se fijan contra
 * `publicProfileSiteChecks` en `src/features/configuracion/lib/public-profile.test.ts`, con estas mismas celdas.
 */
const cells = perfilPublicoProbe().cells
const cell = (key: string): string => {
  const value = cells[key]
  if (value == null) {
    throw new Error(`la sonda del perfil público no midió «${key}»`)
  }
  return value
}

const ROLES = ['owner', 'admin', 'advisor'] as const

describe('web.asesores: cualquier rol, siempre «Asesor»', () => {
  it.each(ROLES)('%s con el perfil completo sale como Asesor', (rol) => {
    expect(cell(`vista/${rol}`)).toBe('sale:Asesor')
  })

  it.each([
    'is_public_profile',
    'is_active',
    'not_blocked',
    'handle',
    'whatsapp',
  ])('sin %s no sale', (key) => {
    expect(cell(`vista/falta/${key}`)).toBe('no sale')
  })

  it('cambiar de rol con el perfil prendido no lo saca', () => {
    expect(cell('vista/cambia-rol')).toBe('sale:Asesor')
  })
})

describe('web.solicitar_asesor: el contacto directo atiende a cualquier rol publicado', () => {
  it.each(ROLES)(
    '%s publicado: directo, con cargo Asesor y su handle',
    (rol) => {
      expect(cell(`directo/${rol}`)).toBe(
        'directo:true cargo:Asesor mismo-handle:true',
      )
    },
  )

  it('un bloqueado o alguien sin WhatsApp no es contacto directo', () => {
    expect(cell('directo/bloqueado')).toMatch(/^directo:false /)
    expect(cell('directo/sin-whatsapp')).toMatch(/^directo:false /)
  })
})

describe('web.portal_snapshot: el asesor del cliente dice «Asesor»', () => {
  it('aunque sea un admin', () => {
    expect(cell('portal/es-el-admin')).toBe('true')
    expect(cell('portal/cargo')).toBe('Asesor')
  })
})

describe('RLS de profiles: nadie se publica solo', () => {
  it('un asesor no se prende ni se apaga el perfil público: 42501', () => {
    expect(cell('rls/asesor-se-prende')).toBe('err:42501')
    expect(cell('rls/asesor-se-apaga')).toBe('err:42501')
  })

  it('un asesor sigue editando su propio perfil (sin 42P17)', () => {
    expect(cell('rls/asesor-edita-su-bio')).toBe('ok')
  })

  it('un admin se prende a sí mismo y a un asesor, pero no toca al dueño (cero filas)', () => {
    expect(cell('rls/admin-se-prende')).toBe('ok')
    expect(cell('rls/admin-prende-asesor')).toBe('ok')
    expect(cell('rls/admin-sobre-dueno')).toBe('null')
  })

  it('el dueño se prende a sí mismo y a un admin', () => {
    expect(cell('rls/dueno-se-prende')).toBe('ok')
    expect(cell('rls/dueno-prende-admin')).toBe('ok')
  })
})

describe('la migración', () => {
  const migration = readMigration(
    '20261222130000_perfil_publico_cualquier_rol.sql',
  )
  const code = migration
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n')

  it('es un solo BEGIN … COMMIT', () => {
    expect(migration.match(/^BEGIN;$/gm)).toHaveLength(1)
    expect(migration.match(/^COMMIT;$/gm)).toHaveLength(1)
  })

  it('la única política es «editar propio», para authenticated', () => {
    expect(code.match(/CREATE POLICY/g)).toHaveLength(1)
    expect(code).toMatch(
      /CREATE POLICY "profiles: editar propio" ON public\.profiles FOR UPDATE TO authenticated\b/,
    )
  })

  it('no lee public_title: sólo lo nombran los comentarios', () => {
    const sinComentarios = code.replace(/^COMMENT ON [^\n]*$/gm, '')
    expect(sinComentarios).not.toContain('public_title')
  })

  it('en esta migración la rueda de turnos seguía pidiendo advisor: un solo filtro de rol (lo quitó 20261223121000)', () => {
    expect(code.match(/'advisor'::public\.user_role/g)).toHaveLength(1)
  })
})
