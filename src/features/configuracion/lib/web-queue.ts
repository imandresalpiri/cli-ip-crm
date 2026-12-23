import type { UserRole } from '@/types/database'

/**
 * La rueda de contactos del sitio, del lado de la pantalla (`/configuracion/cola-web`).
 *
 * La regla vive en SQL, en `public.web_queue_membership()` (20261223121000): si la persona tiene una
 * excepción, manda la excepción; si no, está dentro cuando alguno de sus roles, base o adicional, está
 * marcado en `web_queue_roles`. Lo que la pantalla muestra HOY sale de la base (`web_queue_status`);
 * `resolveMembership` sólo predice qué pasaría con un cambio, para pedir confirmación antes de dejar la
 * rueda vacía. Que diga lo mismo que la base lo fija `web-queue.sql-parity.test.ts`.
 */

/** La excepción de una persona: `web_advisor_queue.is_enabled` NULL / true / false. */
export type QueueOverride = 'role' | 'in' | 'out'

/** `web_queue_membership().reason`. */
export type QueueReason = 'manual_in' | 'manual_out' | 'role' | 'no_role'

export const QUEUE_OVERRIDE_LABEL: Record<QueueOverride, string> = {
  role: 'Según su rol',
  in: 'Siempre dentro',
  out: 'Siempre fuera',
}

export function overrideFromIsEnabled(
  isEnabled: boolean | null,
): QueueOverride {
  if (isEnabled == null) {
    return 'role'
  }
  return isEnabled ? 'in' : 'out'
}

export function isEnabledFromOverride(override: QueueOverride): boolean | null {
  if (override === 'role') {
    return null
  }
  return override === 'in'
}

export interface QueueRoleRef {
  id: string
  name: string
  sortOrder: number
}

/** Un rol de la persona: los de `user_roles` más el de sistema de `profiles.role` (que cuenta como base). */
export interface PersonRoleRef {
  roleId: string
  isPrimary: boolean
}

export interface QueueMembership {
  isMember: boolean
  reason: QueueReason
  /** El rol marcado por el que está dentro (o estaría, si no tuviera excepción). */
  viaRoleId: string | null
}

/**
 * El orden de `por_rol` en `web_queue_membership()`: primero el rol base, después el de mayor
 * `sort_order`, después por nombre y por id.
 */
function compareCandidates(
  a: { role: QueueRoleRef; isPrimary: boolean },
  b: { role: QueueRoleRef; isPrimary: boolean },
): number {
  if (a.isPrimary !== b.isPrimary) {
    return a.isPrimary ? -1 : 1
  }
  if (a.role.sortOrder !== b.role.sortOrder) {
    return b.role.sortOrder - a.role.sortOrder
  }
  const byName = a.role.name.localeCompare(b.role.name, 'en-US')
  if (byName !== 0) {
    return byName
  }
  return a.role.id < b.role.id ? -1 : a.role.id > b.role.id ? 1 : 0
}

/** La regla de `web_queue_membership()`, para una persona. */
export function resolveMembership(
  override: QueueOverride,
  personRoles: readonly PersonRoleRef[],
  roles: ReadonlyMap<string, QueueRoleRef>,
  markedRoleIds: ReadonlySet<string>,
): QueueMembership {
  const candidates: { role: QueueRoleRef; isPrimary: boolean }[] = []
  for (const pr of personRoles) {
    const role = roles.get(pr.roleId)
    if (!role || !markedRoleIds.has(pr.roleId)) {
      continue
    }
    candidates.push({ role, isPrimary: pr.isPrimary })
  }
  candidates.sort(compareCandidates)
  const viaRoleId = candidates[0]?.role.id ?? null

  if (override === 'in') {
    return { isMember: true, reason: 'manual_in', viaRoleId }
  }
  if (override === 'out') {
    return { isMember: false, reason: 'manual_out', viaRoleId }
  }
  return viaRoleId != null
    ? { isMember: true, reason: 'role', viaRoleId }
    : { isMember: false, reason: 'no_role', viaRoleId: null }
}

/** Lo que hace falta de una persona para decir cómo está en la rueda. */
export interface QueueStatusInput {
  isMember: boolean
  reason: QueueReason
  viaRoleName: string | null
  isBlocked: boolean
  isAvailable: boolean
  hasPublicWhatsapp: boolean
}

export interface QueueStatusView {
  label: string
  /** Color del badge; `null` = el estado por defecto, sin color. */
  tone: 'pine' | 'copper' | 'rust' | null
  /** Una segunda línea chica: por qué está dentro una persona en pausa, o que un bloqueado conserva su excepción. */
  detail: string | null
  /** Está dentro pero el reparto la saltea porque no tiene WhatsApp público. */
  missingWhatsapp: boolean
}

function insideBy(input: QueueStatusInput): string {
  return input.reason === 'manual_in' || input.viaRoleName == null
    ? 'a mano'
    : `por su rol ${input.viaRoleName}`
}

/** Cómo está la persona en la rueda, en palabras: el badge de la columna «Estado». */
export function queueStatus(input: QueueStatusInput): QueueStatusView {
  if (input.isBlocked) {
    const keeps = input.reason === 'manual_in' || input.reason === 'manual_out'
    return {
      label: 'Fuera: cuenta bloqueada',
      tone: 'rust',
      detail: keeps ? 'conserva su excepción' : null,
      missingWhatsapp: false,
    }
  }
  if (!input.isMember) {
    return {
      label: input.reason === 'manual_out' ? 'Fuera a mano' : 'Fuera',
      tone: null,
      detail: null,
      missingWhatsapp: false,
    }
  }
  const missingWhatsapp = !input.hasPublicWhatsapp
  if (!input.isAvailable) {
    return {
      label: 'En pausa',
      tone: 'copper',
      detail: `dentro ${insideBy(input)}`,
      missingWhatsapp,
    }
  }
  return {
    label: `Dentro ${insideBy(input)}`,
    tone: 'pine',
    detail: null,
    missingWhatsapp,
  }
}

/** La tabla muestra a quien está dentro o tiene una excepción; al resto se lo suma con el buscador. */
export function visibleInTable(person: {
  isMember: boolean
  override: QueueOverride
}): boolean {
  return person.isMember || person.override !== 'role'
}

export interface QueueSummaryInput {
  isMember: boolean
  canReceive: boolean
  isBlocked: boolean
  isAvailable: boolean
  hasPublicWhatsapp: boolean
}

export interface QueueSummary {
  members: number
  canReceive: number
  /** Dentro pero sin poder recibir, por UNA razón cada uno: bloqueo, después WhatsApp, después pausa. */
  blocked: number
  missingWhatsapp: number
  paused: number
}

export function queueSummary(
  people: readonly QueueSummaryInput[],
): QueueSummary {
  const summary: QueueSummary = {
    members: 0,
    canReceive: 0,
    blocked: 0,
    missingWhatsapp: 0,
    paused: 0,
  }
  for (const p of people) {
    if (!p.isMember) {
      continue
    }
    summary.members += 1
    if (p.canReceive) {
      summary.canReceive += 1
    } else if (p.isBlocked) {
      summary.blocked += 1
    } else if (!p.hasPublicWhatsapp) {
      summary.missingWhatsapp += 1
    } else if (!p.isAvailable) {
      summary.paused += 1
    }
  }
  return summary
}

/**
 * El aviso de la pantalla cuando ningún visitante nuevo va a llegar a una persona: nadie en la rueda, o
 * gente dentro que no puede recibir (nombra sólo las razones que hay). `null` = alguien puede recibir.
 */
export function queueNoticeText(summary: QueueSummary): string | null {
  if (summary.canReceive > 0) {
    return null
  }
  if (summary.members === 0) {
    return 'Nadie está en la rueda: todo contacto del sitio va al WhatsApp general.'
  }
  const reasons = [
    summary.paused > 0 ? `${summary.paused} en pausa` : null,
    summary.missingWhatsapp > 0
      ? `${summary.missingWhatsapp} sin WhatsApp`
      : null,
    summary.blocked > 0 ? `${summary.blocked} con la cuenta bloqueada` : null,
  ].filter((r) => r != null)
  return `Hay ${summary.members} en la rueda, pero ninguno puede recibir turnos ahora: ${reasons.join(', ')}.`
}

export interface QueueMemberCandidate {
  userId: string
  override: QueueOverride
  roles: readonly PersonRoleRef[]
}

export type QueueChange =
  | { kind: 'role'; roleId: string; inQueue: boolean }
  | { kind: 'person'; userId: string; override: QueueOverride }

function countMembers(
  people: readonly QueueMemberCandidate[],
  roles: ReadonlyMap<string, QueueRoleRef>,
  marked: ReadonlySet<string>,
  overrideOf: (p: QueueMemberCandidate) => QueueOverride,
): number {
  let n = 0
  for (const p of people) {
    if (resolveMembership(overrideOf(p), p.roles, roles, marked).isMember) {
      n += 1
    }
  }
  return n
}

/**
 * Si el cambio deja la rueda sin nadie que hoy tiene gente: la pantalla pide confirmar, porque desde
 * ese momento todo contacto del sitio va al WhatsApp general.
 */
export function wouldEmptyQueue(
  people: readonly QueueMemberCandidate[],
  roles: ReadonlyMap<string, QueueRoleRef>,
  markedRoleIds: ReadonlySet<string>,
  change: QueueChange,
): boolean {
  const before = countMembers(people, roles, markedRoleIds, (p) => p.override)
  if (before === 0) {
    return false
  }
  if (change.kind === 'role') {
    const marked = new Set(markedRoleIds)
    if (change.inQueue) {
      marked.add(change.roleId)
    } else {
      marked.delete(change.roleId)
    }
    return countMembers(people, roles, marked, (p) => p.override) === 0
  }
  return (
    countMembers(people, roles, markedRoleIds, (p) =>
      p.userId === change.userId ? change.override : p.override,
    ) === 0
  )
}

/** El espejo de `set_web_queue_person`: dueño o admin; un admin no cambia el lugar del dueño. */
export function canEditQueuePerson(
  viewerRole: UserRole,
  targetRole: UserRole,
): boolean {
  if (viewerRole === 'owner') {
    return true
  }
  return viewerRole === 'admin' && targetRole !== 'owner'
}
