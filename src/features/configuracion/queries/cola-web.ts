import 'server-only'
import { createClient } from '@/lib/supabase/server'
import {
  readWithRetry,
  type SupabaseReadFailure,
} from '@/lib/supabase/read-retry'
import {
  overrideFromIsEnabled,
  type PersonRoleRef,
  type QueueOverride,
  type QueueReason,
} from '@/features/configuracion/lib/web-queue'
import type { UserRole } from '@/types/database'

/**
 * Medianoche de Bolivia del día en que `confirm_web_contact`/
 * `link_web_contact_to_lead` quedaron alcanzables desde la UI (commit
 * `45c253f`, `WebContactActions`/`LinkWebContactLeadModal`). Antes de este
 * instante ninguna solicitud podía cerrarse como contactada — las RPC ya
 * existían en SQL desde el 1 de septiembre, pero sin policy de `UPDATE` para
 * el asesor sobre `web_contact_requests` (son `SECURITY DEFINER`) no había
 * forma de invocarlas. Toda solicitud `assigned` anterior venció y se
 * reasignó por fuerza. `web_advisor_queue.contacted_total`/`expired_total`
 * (y por lo tanto `web_queue_status.tasa_contacto_pct`) son contadores de por
 * vida que nunca se resetean, así que arrastran esa ventana rota para
 * siempre — no se usan acá. Ver docs/DECISIONES.md.
 */
const CONTACT_RATE_MEASURABLE_SINCE = '2026-09-11T04:00:00Z'

/** Un rol del catálogo, con su marca de la rueda. */
export interface QueueRoleRow {
  id: string
  key: string
  name: string
  /** Hex `#rrggbb`, o NULL en los roles de sistema (usan tokens CSS). */
  color: string | null
  isSystem: boolean
  sortOrder: number
  /** Está en `web_queue_roles`: quien lo tiene, sin excepción, está en la rueda. */
  inQueue: boolean
  /** Personas activas que lo tienen, como base o adicional. */
  peopleCount: number
}

/** Una persona activa del equipo (bloqueadas incluidas) y su lugar en la rueda. */
export interface QueuePersonRow {
  userId: string
  fullName: string
  email: string
  avatarUrl: string | null
  /** `profiles.role`: decide si un admin puede cambiarla (no al dueño). */
  role: UserRole
  /** Sus roles para la regla: `user_roles` más el de sistema de `profiles.role`, que cuenta como base. */
  roles: PersonRoleRef[]
  /** Sus roles para pintarlos: el base primero, después por `sort_order`. */
  roleTags: { id: string; key: string; name: string; color: string | null }[]
  /** La excepción: `web_advisor_queue.is_enabled`. */
  override: QueueOverride
  /** De `web_queue_membership()`, por `web_queue_status`. */
  isMember: boolean
  reason: QueueReason
  viaRoleName: string | null
  isBlocked: boolean
  isAvailable: boolean
  hasPublicWhatsapp: boolean
  /** En la rueda, sin bloquear, con WhatsApp público y disponible (sin contar el cupo). */
  canReceive: boolean
  lastAssignedAt: string | null
  /** Solicitudes `assigned` (no directas) con el reloj corriendo ahora mismo. */
  abiertas: number
  cupo: number | null
  /** Contadas desde CONTACT_RATE_MEASURABLE_SINCE, no de por vida. */
  contactedPeriod: number
  expiredPeriod: number
  totalPeriod: number
  /** null = sin solicitudes en el período medible (no 0 — no es lo mismo "nunca contactó" que "no hay con qué medirlo"). */
  tasaContactoPeriodoPct: number | null
}

export interface ColaWebDashboardData {
  /** Los de sistema primero, después por `sort_order` y nombre. */
  roles: QueueRoleRow[]
  /** Todo el equipo activo: los de la rueda primero, después por nombre. */
  people: QueuePersonRow[]
  /**
   * Visitantes que tocaron «Contactar asesor» y no había nadie con cupo: se
   * quedaron con el WhatsApp general en vez de una persona. No se acota al
   * corte de arriba — es un problema de disponibilidad/cupo, no de
   * confirmación, y `status = 'unassigned'` se registra bien desde el 1 de
   * septiembre.
   */
  unassignedLast30Days: number
  unassignedTotal: number
  measurableSinceISO: string
}

interface QueueStatusRow {
  advisor_id: string | null
  full_name: string | null
  avatar_url: string | null
  is_enabled: boolean | null
  is_available: boolean | null
  tiene_whatsapp_publico: boolean | null
  last_assigned_at: string | null
  abiertas: number | null
  cupo: number | null
  is_blocked: boolean | null
  en_rueda: boolean | null
  motivo: string | null
  rol_rueda: string | null
  puede_recibir: boolean | null
}

interface CountedResult<T> {
  data: T[] | null
  count: number | null
  error: SupabaseReadFailure | null
  status: number
}

/**
 * Una lectura sin `.range()` de una tabla acotada por diseño (el equipo o su catálogo de roles: decenas
 * de filas). Pide `count: 'exact'` y, si PostgREST cortó (1000 filas), lanza en vez de seguir con una
 * lista incompleta.
 */
async function readWhole<T>(
  label: string,
  run: () => PromiseLike<CountedResult<T>>,
): Promise<T[]> {
  const res = await readWithRetry(label, async () => {
    const r = await run()
    return {
      data: { rows: r.data ?? [], count: r.count },
      error: r.error,
      status: r.status,
    }
  })
  const rows = res?.rows ?? []
  const count = res?.count ?? null
  if (count != null && count > rows.length) {
    throw new Error(
      `${label}: hay ${count} filas y llegaron ${rows.length}. La pantalla no sigue con una lista incompleta.`,
    )
  }
  return rows
}

async function readCount(
  label: string,
  run: () => PromiseLike<CountedResult<unknown>>,
): Promise<number> {
  const res = await readWithRetry(label, async () => {
    const r = await run()
    return { data: { count: r.count }, error: r.error, status: r.status }
  })
  return res?.count ?? 0
}

const PAGE = 1000

const QUEUE_REASONS: readonly QueueReason[] = [
  'manual_in',
  'manual_out',
  'role',
  'no_role',
]

function asReason(v: string | null): QueueReason {
  const found = QUEUE_REASONS.find((r) => r === v)
  if (!found) {
    throw new Error(
      `web_queue_status.motivo «${String(v)}» no es uno de los que conoce la pantalla.`,
    )
  }
  return found
}

export async function getColaWebDashboardData(): Promise<ColaWebDashboardData> {
  const supabase = await createClient()

  // Las solicitudes del período crecen sin tope: se paginan por id hasta agotarlas. Una página pedida
  // de más (`PGRST103`, el total era múltiplo de PAGE) es «no hay más».
  async function readPeriodRequests() {
    const all: { advisor_id: string | null; status: string }[] = []
    for (let from = 0; ; from += PAGE) {
      const page = await readWithRetry(
        'cola-web: solicitudes del período',
        () =>
          supabase
            .from('web_contact_requests')
            .select('advisor_id, status')
            .eq('is_direct', false)
            .not('advisor_id', 'is', null)
            .gte('created_at', CONTACT_RATE_MEASURABLE_SINCE)
            .order('id')
            .range(from, from + PAGE - 1)
            .returns<{ advisor_id: string | null; status: string }[]>(),
        { tolerate: (e) => e.code === 'PGRST103' },
      )
      const rows = page ?? []
      all.push(...rows)
      if (rows.length < PAGE) {
        return all
      }
    }
  }

  const [
    queueRows,
    profiles,
    roles,
    markedRows,
    userRoles,
    periodRequests,
    unassignedTotal,
    unassignedLast30Days,
  ] = await Promise.all([
    // Una fila por persona activa: el equipo (decenas).
    readWhole('cola-web: web_queue_status', () =>
      supabase
        .from('web_queue_status')
        .select(
          'advisor_id, full_name, avatar_url, is_enabled, is_available, tiene_whatsapp_publico, last_assigned_at, abiertas, cupo, is_blocked, en_rueda, motivo, rol_rueda, puede_recibir',
          { count: 'exact' },
        )
        .returns<QueueStatusRow[]>(),
    ),
    // El equipo activo (decenas): el correo para el buscador y el rol de sistema.
    readWhole('cola-web: profiles', () =>
      supabase
        .from('profiles')
        .select('id, email, role', { count: 'exact' })
        .eq('is_active', true)
        .returns<{ id: string; email: string; role: UserRole }[]>(),
    ),
    // El catálogo de roles (decenas).
    readWhole('cola-web: roles', () =>
      supabase
        .from('roles')
        .select('id, key, name, color, is_system, sort_order', {
          count: 'exact',
        })
        .returns<
          {
            id: string
            key: string
            name: string
            color: string | null
            is_system: boolean
            sort_order: number
          }[]
        >(),
    ),
    // Los roles marcados: un subconjunto del catálogo.
    readWhole('cola-web: web_queue_roles', () =>
      supabase
        .from('web_queue_roles')
        .select('role_id', { count: 'exact' })
        .returns<{ role_id: string }[]>(),
    ),
    // Las asignaciones: unas pocas por persona del equipo.
    readWhole('cola-web: user_roles', () =>
      supabase
        .from('user_roles')
        .select('user_id, role_id, is_primary', { count: 'exact' })
        .returns<{ user_id: string; role_id: string; is_primary: boolean }[]>(),
    ),
    readPeriodRequests(),
    readCount('cola-web: sin asignar', () =>
      supabase
        .from('web_contact_requests')
        .select('id', { count: 'exact' })
        .limit(0)
        .eq('status', 'unassigned'),
    ),
    readCount('cola-web: sin asignar (30 días)', () =>
      supabase
        .from('web_contact_requests')
        .select('id', { count: 'exact' })
        .limit(0)
        .eq('status', 'unassigned')
        .gte(
          'created_at',
          new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString(),
        ),
    ),
  ])

  const periodStats = new Map<
    string,
    { contacted: number; expired: number; total: number }
  >()
  for (const r of periodRequests) {
    if (r.advisor_id == null) {
      continue
    }
    const stats = periodStats.get(r.advisor_id) ?? {
      contacted: 0,
      expired: 0,
      total: 0,
    }
    stats.total += 1
    if (r.status === 'contacted') {
      stats.contacted += 1
    } else if (r.status === 'expired') {
      stats.expired += 1
    }
    periodStats.set(r.advisor_id, stats)
  }

  const roleById = new Map(roles.map((r) => [r.id, r]))
  const systemRoleByKey = new Map(
    roles.filter((r) => r.is_system).map((r) => [r.key, r]),
  )
  const marked = new Set(markedRows.map((m) => m.role_id))
  const profileById = new Map(profiles.map((p) => [p.id, p]))

  // Los roles de cada persona activa, como los junta `web_queue_membership()`: los de `user_roles` y el
  // de sistema de `profiles.role` (base, aunque le faltara su fila).
  const rolesOf = new Map<string, Map<string, boolean>>()
  function addRole(userId: string, roleId: string, isPrimary: boolean) {
    const mine = rolesOf.get(userId) ?? new Map<string, boolean>()
    mine.set(roleId, (mine.get(roleId) ?? false) || isPrimary)
    rolesOf.set(userId, mine)
  }
  for (const ur of userRoles) {
    if (profileById.has(ur.user_id)) {
      addRole(ur.user_id, ur.role_id, ur.is_primary)
    }
  }
  for (const p of profiles) {
    const system = systemRoleByKey.get(p.role)
    if (system) {
      addRole(p.id, system.id, true)
    }
  }

  const people: QueuePersonRow[] = []
  for (const q of queueRows) {
    const profile = q.advisor_id != null ? profileById.get(q.advisor_id) : null
    if (q.advisor_id == null || !profile) {
      continue
    }
    const mine = rolesOf.get(q.advisor_id) ?? new Map<string, boolean>()
    const personRoles: PersonRoleRef[] = [...mine].map(
      ([roleId, isPrimary]) => ({ roleId, isPrimary }),
    )
    const roleTags = personRoles
      .map((pr) => ({ pr, role: roleById.get(pr.roleId) }))
      .filter((x) => x.role != null)
      .sort(
        (a, b) =>
          Number(b.pr.isPrimary) - Number(a.pr.isPrimary) ||
          b.role!.sort_order - a.role!.sort_order ||
          a.role!.name.localeCompare(b.role!.name),
      )
      .map((x) => ({
        id: x.role!.id,
        key: x.role!.key,
        name: x.role!.name,
        color: x.role!.color,
      }))
    const stats = periodStats.get(q.advisor_id) ?? {
      contacted: 0,
      expired: 0,
      total: 0,
    }

    people.push({
      userId: q.advisor_id,
      fullName: q.full_name ?? profile.email,
      email: profile.email,
      avatarUrl: q.avatar_url,
      role: profile.role,
      roles: personRoles,
      roleTags,
      override: overrideFromIsEnabled(q.is_enabled),
      isMember: q.en_rueda === true,
      reason: asReason(q.motivo),
      viaRoleName: q.rol_rueda,
      isBlocked: q.is_blocked === true,
      isAvailable: q.is_available !== false,
      hasPublicWhatsapp: q.tiene_whatsapp_publico === true,
      canReceive: q.puede_recibir === true,
      lastAssignedAt: q.last_assigned_at,
      abiertas: q.abiertas ?? 0,
      cupo: q.cupo,
      contactedPeriod: stats.contacted,
      expiredPeriod: stats.expired,
      totalPeriod: stats.total,
      tasaContactoPeriodoPct:
        stats.total === 0
          ? null
          : Math.round((1000 * stats.contacted) / stats.total) / 10,
    })
  }

  people.sort(
    (a, b) =>
      Number(b.isMember) - Number(a.isMember) ||
      a.fullName.localeCompare(b.fullName),
  )

  const peopleCount = new Map<string, number>()
  for (const mine of rolesOf.values()) {
    for (const roleId of mine.keys()) {
      peopleCount.set(roleId, (peopleCount.get(roleId) ?? 0) + 1)
    }
  }

  const queueRoles: QueueRoleRow[] = roles
    .map((r) => ({
      id: r.id,
      key: r.key,
      name: r.name,
      color: r.color,
      isSystem: r.is_system,
      sortOrder: r.sort_order,
      inQueue: marked.has(r.id),
      peopleCount: peopleCount.get(r.id) ?? 0,
    }))
    .sort(
      (a, b) =>
        Number(b.isSystem) - Number(a.isSystem) ||
        b.sortOrder - a.sortOrder ||
        a.name.localeCompare(b.name),
    )

  return {
    roles: queueRoles,
    people,
    unassignedTotal,
    unassignedLast30Days,
    measurableSinceISO: CONTACT_RATE_MEASURABLE_SINCE,
  }
}
