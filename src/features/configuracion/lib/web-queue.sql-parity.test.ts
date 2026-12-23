import { describe, expect, it } from 'vitest'

import { ruedaWebProbe } from '../../../../test/sql-parity/catalog'
import {
  resolveMembership,
  type PersonRoleRef,
  type QueueOverride,
  type QueueRoleRef,
} from './web-queue'

/**
 * `resolveMembership` dice lo mismo que `public.web_queue_membership()` (20261223121000; DECISIONES
 * 2026-12-22 «La rueda web por rol y por persona»). Cada caso es una celda de pertenencia de la sonda
 * (`test/sql-parity/rueda-web-probe.ts`, como la deja `pnpm gen:sql-snapshot`), con la persona, sus
 * roles y los roles marcados de ese momento de la sonda escritos acá. Cada bloque de la sonda arranca
 * del seed: sólo Asesor marcado, y cada persona con su rol base y nada más.
 */

const probe = ruedaWebProbe()

const ROLES: Record<string, QueueRoleRef> = {
  owner: { id: 'r-owner', name: 'Dueño', sortOrder: 30 },
  admin: { id: 'r-admin', name: 'Admin', sortOrder: 20 },
  advisor: { id: 'r-advisor', name: 'Asesor', sortOrder: 10 },
  // El rol adicional que la sonda crea en su bloque 5.
  extra: { id: 'r-extra', name: 'Vendedor sonda', sortOrder: 50 },
}
const ROLES_BY_ID = new Map(Object.values(ROLES).map((r) => [r.id, r]))

type RoleKey = keyof typeof ROLES

function base(key: RoleKey): PersonRoleRef[] {
  return [{ roleId: ROLES[key]!.id, isPrimary: true }]
}

interface Case {
  override: QueueOverride
  roles: PersonRoleRef[]
  marked: RoleKey[]
}

const SEED: RoleKey[] = ['advisor']

const CASES: Record<string, Case> = {
  'seed/dueno': { override: 'role', roles: base('owner'), marked: SEED },
  'seed/admin': { override: 'role', roles: base('admin'), marked: SEED },
  'seed/asesor': { override: 'role', roles: base('advisor'), marked: SEED },
  'seed/bloqueado': { override: 'role', roles: base('advisor'), marked: SEED },
  'marca-admin/admin': {
    override: 'role',
    roles: base('admin'),
    marked: ['advisor', 'admin'],
  },
  'marca-admin/admin2': {
    override: 'role',
    roles: base('admin'),
    marked: ['advisor', 'admin'],
  },
  'marca-admin/dueno': {
    override: 'role',
    roles: base('owner'),
    marked: ['advisor', 'admin'],
  },
  'desmarca-asesor/asesor': {
    override: 'role',
    roles: base('advisor'),
    marked: [],
  },
  'siempre-dentro/dueno': {
    override: 'in',
    roles: base('owner'),
    marked: SEED,
  },
  'siempre-fuera/asesor': {
    override: 'out',
    roles: base('advisor'),
    marked: SEED,
  },
  // Dos roles, sólo el adicional marcado: entra por él.
  'rol-adicional/admin2': {
    override: 'role',
    roles: [...base('admin'), { roleId: ROLES.extra!.id, isPrimary: false }],
    marked: ['advisor', 'extra'],
  },
  // Los dos marcados: informa el base aunque el adicional tenga más sort_order.
  'rol-adicional/los-dos-marcados': {
    override: 'role',
    roles: [...base('admin'), { roleId: ROLES.extra!.id, isPrimary: false }],
    marked: ['advisor', 'extra', 'admin'],
  },
  'rol-adicional/lo-pierde': {
    override: 'role',
    roles: base('admin'),
    marked: ['advisor', 'extra'],
  },
  'no-puede/en-pausa-sigue-dentro': {
    override: 'role',
    roles: base('advisor'),
    marked: SEED,
  },
  'bloqueado/pertenencia': {
    override: 'in',
    roles: base('advisor'),
    marked: SEED,
  },
  'rpc/admin-marca-rol-pertenencia': {
    override: 'role',
    roles: base('admin'),
    marked: ['advisor', 'admin'],
  },
  'rpc/dueno-sobre-si-pertenencia': {
    override: 'in',
    roles: base('owner'),
    marked: SEED,
  },
  'rpc/admin-saca-asesor-pertenencia': {
    override: 'out',
    roles: base('advisor'),
    marked: SEED,
  },
  'rpc/admin-vuelve-a-su-rol-pertenencia': {
    override: 'role',
    roles: base('advisor'),
    marked: SEED,
  },
  'rpc/persona-bloqueada-pertenencia': {
    override: 'out',
    roles: base('advisor'),
    marked: SEED,
  },
  'rpc/persona-sin-fila-pertenencia': {
    override: 'in',
    roles: base('admin'),
    marked: SEED,
  },
}

/** El formato de `pg_temp.m()` en la sonda: 'dentro|fuera:<reason>:<rol o ->'. */
function asCell(c: Case): string {
  const m = resolveMembership(
    c.override,
    c.roles,
    ROLES_BY_ID,
    new Set(c.marked.map((k) => ROLES[k]!.id)),
  )
  const via = m.viaRoleId != null ? ROLES_BY_ID.get(m.viaRoleId)!.name : '-'
  return `${m.isMember ? 'dentro' : 'fuera'}:${m.reason}:${via}`
}

describe('resolveMembership ≡ web_queue_membership() (sonda de la rueda web)', () => {
  it('cubre todas las celdas de pertenencia de la sonda, ni una más ni una menos', () => {
    const fromProbe = Object.entries(probe.cells)
      .filter(([, v]) => /^(dentro|fuera):/.test(v))
      .map(([k]) => k)
      .sort()
    expect(Object.keys(CASES).sort()).toEqual(fromProbe)
  })

  it.each(Object.entries(CASES))('%s', (cell, c) => {
    expect(asCell(c)).toBe(probe.cells[cell])
  })
})
