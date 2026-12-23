import { describe, expect, it } from 'vitest'

import {
  columnUpdateGrants,
  readMigration,
  ruedaWebProbe,
  sqlFunction,
  tablePoliciesWithoutLock,
} from './catalog'

/**
 * La rueda de contactos web por rol y por persona (docs/DECISIONES.md, 2026-12-22; migración
 * `20261223121000_rueda_web_por_rol_y_persona.sql`).
 *
 * El comportamiento sale de la sonda (`rueda-web-probe.ts`): corre en `gen:sql-snapshot` como `postgres` y deshace cada caso.
 * Acá se lee el resultado congelado, así que `pnpm test` no necesita docker. El espejo en TypeScript de la regla
 * (`resolveMembership`) se fija contra estas mismas celdas en `src/features/configuracion/lib/web-queue.sql-parity.test.ts`.
 */
const cells = ruedaWebProbe().cells
const cell = (key: string): string => {
  const value = cells[key]
  if (value == null) {
    throw new Error(`la sonda de la rueda web no midió «${key}»`)
  }
  return value
}

describe('la regla: excepción, y si no, alguno de sus roles marcado', () => {
  it('con el seed sólo Asesor está marcado: el asesor (aun bloqueado) dentro por su rol; dueño y admin, fuera', () => {
    expect(cell('seed/roles-marcados')).toBe('advisor')
    expect(cell('seed/asesor')).toBe('dentro:role:Asesor')
    expect(cell('seed/bloqueado')).toBe('dentro:role:Asesor')
    expect(cell('seed/admin')).toBe('fuera:no_role:-')
    expect(cell('seed/dueno')).toBe('fuera:no_role:-')
  })

  it('marcar Admin mete a los dos admins, y a nadie más', () => {
    expect(cell('marca-admin/admin')).toBe('dentro:role:Admin')
    expect(cell('marca-admin/admin2')).toBe('dentro:role:Admin')
    expect(cell('marca-admin/dueno')).toBe('fuera:no_role:-')
  })

  it('desmarcar Asesor saca al asesor', () => {
    expect(cell('desmarca-asesor/asesor')).toBe('fuera:no_role:-')
  })

  it('«Siempre dentro» y «Siempre fuera» mandan sobre el rol (y el rol marcado se sigue informando)', () => {
    expect(cell('siempre-dentro/dueno')).toBe('dentro:manual_in:-')
    expect(cell('siempre-fuera/asesor')).toBe('fuera:manual_out:Asesor')
  })

  it('un rol adicional marcado lo mete aunque su rol base no esté marcado; con los dos, informa el base; al perderlo, sale', () => {
    expect(cell('rol-adicional/admin2')).toBe('dentro:role:Vendedor sonda')
    expect(cell('rol-adicional/los-dos-marcados')).toBe('dentro:role:Admin')
    expect(cell('rol-adicional/lo-pierde')).toBe('fuera:no_role:-')
  })

  it('en pausa sigue dentro; bloqueado con «Siempre dentro» conserva su excepción', () => {
    expect(cell('no-puede/en-pausa-sigue-dentro')).toBe('dentro:role:Asesor')
    expect(cell('bloqueado/pertenencia')).toBe('dentro:manual_in:Asesor')
  })

  it('borrar un rol marcado se lleva la marca (ON DELETE CASCADE)', () => {
    expect(cell('borrar-rol/marcas')).toBe('0')
  })

  it('ningún perfil queda sin fila en la cola', () => {
    expect(cell('filas/perfiles-sin-fila')).toBe('0')
  })
})

describe('el turno de web.solicitar_asesor (como anon) sigue a la regla', () => {
  it('con el seed, el asesor con WhatsApp recibe el turno', () => {
    expect(cell('seed/turno')).toBe('asesor')
  })

  it('un admin con WhatsApp recibe turno sólo si su rol está marcado', () => {
    expect(cell('marca-admin/turno')).toBe('admin')
    expect(cell('sin-marca-admin/turno')).toBe('respaldo')
  })

  it('un asesor fuera (rol desmarcado o «Siempre fuera») no recibe; el dueño con «Siempre dentro» sí', () => {
    expect(cell('desmarca-asesor/turno')).toBe('respaldo')
    expect(cell('siempre-fuera/turno')).toBe('respaldo')
    expect(cell('siempre-dentro/turno')).toBe('dueno')
  })

  it('el rol adicional marcado da turno, y perderlo lo quita', () => {
    expect(cell('rol-adicional/turno')).toBe('admin2')
    expect(cell('rol-adicional/lo-pierde-turno')).toBe('respaldo')
  })

  it('dentro pero sin WhatsApp, en pausa o bloqueado: el número de respaldo', () => {
    expect(cell('no-puede/sin-whatsapp')).toBe('respaldo')
    expect(cell('no-puede/en-pausa')).toBe('respaldo')
    expect(cell('bloqueado/turno')).toBe('respaldo')
  })

  it('pegajosidad: vuelve con su asesor aunque la rotación diga otro; si su asesor salió de la rueda, no', () => {
    expect(cell('pegajoso/rotacion')).toBe('asesor')
    expect(cell('pegajoso/vuelve')).toBe('asesor2')
    expect(cell('pegajoso/su-asesor-salio')).toBe('asesor')
  })
})

describe('la reasignación de un contacto vencido (web_expire_stale_requests) sigue a la regla', () => {
  it('pasa al siguiente de la rueda', () => {
    expect(cell('reasigna/a-otro')).toBe('asesor2')
  })

  it('si el siguiente está «Siempre fuera», no se reasigna (y el vencido queda vencido)', () => {
    expect(cell('reasigna/otro-fuera')).toBe('nadie')
    expect(cell('reasigna/otro-fuera-vencido')).toBe('expired')
  })

  it('un rol recién marcado también recibe reasignaciones', () => {
    expect(cell('reasigna/rol-marcado')).toBe('admin')
  })
})

describe('la vista web_queue_status', () => {
  it('muestra al bloqueado dentro, con su excepción, y sin poder recibir', () => {
    expect(cell('bloqueado/vista')).toBe('t|manual_in|f')
  })
})

describe('set_web_queue_role y set_web_queue_person: sólo dueño o admin, con PT409 y bitácora', () => {
  it('un asesor, anon o un admin bloqueado: 42501, y nada en la bitácora', () => {
    expect(cell('rpc/asesor-marca-rol')).toBe('err:42501')
    expect(cell('rpc/asesor-cambia-persona')).toBe('err:42501')
    expect(cell('rpc/anon-marca-rol')).toBe('err:42501')
    expect(cell('rpc/admin-bloqueado')).toBe('err:42501')
    expect(cell('rpc/sin-permiso-bitacora')).toBe('0')
  })

  it('un admin marca un rol: el admin entra y queda una fila en la bitácora (actor, roles, antes y después)', () => {
    expect(cell('rpc/admin-marca-rol')).toBe('ok')
    expect(cell('rpc/admin-marca-rol-pertenencia')).toBe('dentro:role:Admin')
    expect(cell('rpc/admin-marca-rol-bitacora')).toBe('1|t|roles|false|true')
  })

  it('pedir lo que ya está no es conflicto ni se anota; un valor esperado viejo es PT409', () => {
    expect(cell('rpc/admin-marca-rol-otra-vez')).toBe('ok')
    expect(cell('rpc/rol-esperado-viejo')).toBe('err:PT409')
    expect(cell('rpc/rol-bitacora-final')).toBe('1')
    expect(cell('rpc/persona-sin-cambio')).toBe('ok')
    expect(cell('rpc/persona-esperado-viejo')).toBe('err:PT409')
    expect(cell('rpc/persona-bitacora-final')).toBe('1')
  })

  it('rol o persona que ya no existen: 23503; argumentos nulos: 22023', () => {
    expect(cell('rpc/rol-inexistente')).toBe('err:23503')
    expect(cell('rpc/persona-inexistente')).toBe('err:23503')
    expect(cell('rpc/rol-args-nulos')).toBe('err:22023')
  })

  it('un admin no toca la excepción del dueño; el dueño sí la suya', () => {
    expect(cell('rpc/admin-sobre-dueno')).toBe('err:42501')
    expect(cell('rpc/dueno-sobre-si')).toBe('ok')
    expect(cell('rpc/dueno-sobre-si-pertenencia')).toBe('dentro:manual_in:-')
  })

  it('un admin saca a un asesor y lo devuelve a «Según su rol»; la bitácora guarda el antes y el después', () => {
    expect(cell('rpc/admin-saca-asesor')).toBe('ok')
    expect(cell('rpc/admin-saca-asesor-pertenencia')).toBe(
      'fuera:manual_out:Asesor',
    )
    expect(cell('rpc/persona-bitacora')).toBe('1|t|profiles|null|false')
    expect(cell('rpc/admin-vuelve-a-su-rol')).toBe('ok')
    expect(cell('rpc/admin-vuelve-a-su-rol-pertenencia')).toBe(
      'dentro:role:Asesor',
    )
  })

  it('se le puede poner una excepción a una persona bloqueada, y a quien no tenía fila', () => {
    expect(cell('rpc/persona-bloqueada')).toBe('ok')
    expect(cell('rpc/persona-bloqueada-pertenencia')).toBe(
      'fuera:manual_out:Asesor',
    )
    expect(cell('rpc/persona-sin-fila')).toBe('ok')
    expect(cell('rpc/persona-sin-fila-pertenencia')).toBe('dentro:manual_in:-')
  })

  it.each(['set_web_queue_role', 'set_web_queue_person'])(
    '%s es SECURITY DEFINER con search_path vacío y levanta PT409, nunca 40001',
    (name) => {
      const fn = sqlFunction(name)
      expect(fn.securityDefiner).toBe(true)
      expect(fn.config).toEqual(['search_path=""'])
      expect(fn.src).toMatch(/assert_not_blocked\(\)/)
      expect(fn.src).toMatch(/using errcode = 'PT409'/)
      expect(fn.src).not.toMatch(/40001/)
    },
  )
})

describe('web_advisor_queue y web_queue_roles: por la API, cada uno sólo su disponibilidad', () => {
  it('un asesor cambia su is_available, pero no su is_enabled ni la fila de otro', () => {
    expect(cell('tabla/asesor-su-disponibilidad')).toBe('ok')
    expect(cell('tabla/asesor-su-is-enabled')).toBe('err:42501')
    expect(cell('tabla/asesor-disponibilidad-de-otro')).toBe('null')
  })

  it('nadie inserta ni borra filas de la cola por la API', () => {
    expect(cell('tabla/asesor-inserta')).toBe('err:42501')
    expect(cell('tabla/asesor-borra')).toBe('err:42501')
  })

  it('un admin tampoco escribe is_enabled ni marca un rol por PATCH: va por la RPC', () => {
    expect(cell('tabla/admin-is-enabled')).toBe('err:42501')
    expect(cell('tabla/admin-disponibilidad-de-otro')).toBe('null')
    expect(cell('tabla/admin-marca-rol-directo')).toBe('err:42501')
  })

  it('los roles marcados se leen autenticado y sin bloquear; anon no lee nada', () => {
    expect(cell('tabla/asesor-lee-roles-marcados')).toBe('1')
    expect(cell('tabla/bloqueado-lee-roles-marcados')).toBe('0')
    expect(cell('tabla/anon-lee-roles-marcados')).toBe('err:42501')
  })

  it('web_queue_membership: authenticated sí, anon y un bloqueado no', () => {
    expect(cell('tabla/asesor-su-pertenencia')).toBe('true')
    expect(cell('tabla/anon-pertenencia')).toBe('err:42501')
    expect(cell('tabla/bloqueado-pertenencia')).toBe('err:42501')
  })

  it('el único GRANT UPDATE de authenticated sobre la cola es is_available', () => {
    expect(columnUpdateGrants('web_advisor_queue')).toEqual(['is_available'])
  })

  it('las políticas de negocio: la cola, leer y «su disponibilidad»; los roles marcados, sólo leer', () => {
    expect(
      tablePoliciesWithoutLock('web_advisor_queue').map(
        (p) => `${p.name}|${p.command}|${p.permissive}`,
      ),
    ).toEqual([
      'web_advisor_queue: asesor cambia su disponibilidad|UPDATE|PERMISSIVE',
      'web_advisor_queue: leer autenticado|SELECT|PERMISSIVE',
    ])
    expect(
      tablePoliciesWithoutLock('web_queue_roles').map(
        (p) => `${p.name}|${p.command}|${p.permissive}`,
      ),
    ).toEqual(['web_queue_roles: leer autenticado|SELECT|PERMISSIVE'])
  })
})

describe('web_queue_membership: una sola regla, de conjuntos', () => {
  const fn = sqlFunction('web_queue_membership')

  it('es SECURITY DEFINER con search_path vacío y la guarda del bloqueo primero', () => {
    expect(fn.securityDefiner).toBe(true)
    expect(fn.config).toEqual(['search_path=""'])
    expect(fn.src.trim()).toMatch(
      /^begin\s+perform public\.assert_not_blocked\(\);/,
    )
  })

  it('un solo return query, sin bucles: no hay una consulta por persona', () => {
    expect(fn.src.match(/return query/g)).toHaveLength(1)
    expect(fn.src).not.toMatch(/\bloop\b/i)
  })

  it.each(['web_expire_stale_requests'])(
    '%s reparte con la regla y no con el rol fijo',
    (name) => {
      const src = sqlFunction(name).src
      expect(src).toContain('join public.web_queue_membership() m')
      expect(src).not.toMatch(/'advisor'::public\.user_role/)
      expect(src).not.toMatch(/q\.is_enabled/)
    },
  )
})

describe('la migración', () => {
  const migration = readMigration(
    '20261223121000_rueda_web_por_rol_y_persona.sql',
  )
  const code = migration
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n')

  it('es un solo BEGIN … COMMIT', () => {
    expect(migration.match(/^BEGIN;$/gm)).toHaveLength(1)
    expect(migration.match(/^COMMIT;$/gm)).toHaveLength(1)
  })

  it('el rol fijo advisor sólo queda en la foto de antes', () => {
    const foto = code.slice(
      code.indexOf('CREATE TEMP TABLE _rueda_antes'),
      code.indexOf(';', code.indexOf('CREATE TEMP TABLE _rueda_antes')),
    )
    expect(foto).not.toBe('')
    const total = code.match(/'advisor'::public\.user_role/g) ?? []
    const enFoto = foto.match(/'advisor'::public\.user_role/g) ?? []
    expect(enFoto.length).toBeGreaterThan(0)
    expect(total).toHaveLength(enFoto.length)
  })

  it('comprueba al final que la rueda de antes y la de después son la misma', () => {
    expect(code).toMatch(/DO \$comprobacion\$/)
    expect(code).toContain('La rueda web cambiaría al aplicar 20261223121000')
    expect(code.indexOf('DO $comprobacion$')).toBeGreaterThan(
      code.lastIndexOf('CREATE FUNCTION'),
    )
  })

  it('web.solicitar_asesor reparte con la regla en la pegajosidad y en el turno', () => {
    const body = code.slice(
      code.indexOf('CREATE OR REPLACE FUNCTION web.solicitar_asesor'),
      code.indexOf(
        '$function$;',
        code.indexOf('CREATE OR REPLACE FUNCTION web.solicitar_asesor'),
      ),
    )
    expect(
      body.match(
        /join public\.web_queue_membership\(\) m on m\.user_id = q\.advisor_id and m\.is_member/g,
      ),
    ).toHaveLength(2)
    expect(body).not.toMatch(/q\.is_enabled/)
  })
})
