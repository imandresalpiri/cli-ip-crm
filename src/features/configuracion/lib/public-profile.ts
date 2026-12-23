/**
 * Perfil público de una persona del equipo, de cualquier rol
 * (`profiles.public_*`) — sin I/O, para que el drawer del equipo,
 * `actions/equipo-actions.ts` y sus tests compartan una sola definición de las
 * reglas.
 *
 * Cuatro cosas viven acá:
 *  1. La **normalización y validación** de lo que se carga (WhatsApp, usuario,
 *     especialidades, «desde», orden). El cargo no: el sitio dice siempre
 *     «Asesor».
 *  2. La lista de **checks «aparece en el sitio»**: las condiciones de
 *     `web.asesores`.
 *  3. Lo que **falta para poder prender** el interruptor (sólo a un asesor).
 *  4. **Quién puede cambiarlo**: el espejo de la RLS de `profiles`.
 *
 * La base sólo manda dos CHECK sobre estas columnas — `handle_format` y
 * `profiles_public_whatsapp_chk` — y la unicidad del handle. El resto de los
 * topes (largos, cantidad de especialidades) son de UX: el sitio imprime estos
 * textos tal cual en una tarjeta.
 */

import { boliviaToday } from '@/lib/dates'
import { validateHandle } from '@/features/perfil/lib/handle'
import type { Profile } from '@/types/database'

// ---------------------------------------------------------------------------
// WhatsApp público
// ---------------------------------------------------------------------------

/** Espeja `profiles_public_whatsapp_chk`. */
export const PUBLIC_WHATSAPP_RE = /^\+?[0-9]{8,15}$/

export const PUBLIC_WHATSAPP_MESSAGE =
  'El WhatsApp debe ser un número con código de país, de 8 a 15 dígitos (ej. +59171234567)'

/**
 * Quita lo que la gente escribe por costumbre y la base no acepta: espacios
 * (incluido el no separable), guiones de cualquier tipo y paréntesis. No toca
 * nada más: una letra o un punto no se «arreglan», se rechazan.
 */
export function normalizePublicWhatsapp(raw: string): string {
  return raw.replace(/[\s \-‐-―()]/g, '')
}

export type PublicWhatsappValidation =
  { ok: true; value: string | null } | { ok: false; error: string }

/** Vacío = «sin WhatsApp público» (`null`). */
export function validatePublicWhatsapp(raw: string): PublicWhatsappValidation {
  const value = normalizePublicWhatsapp(raw)
  if (value === '') {
    return { ok: true, value: null }
  }
  if (!PUBLIC_WHATSAPP_RE.test(value)) {
    return { ok: false, error: PUBLIC_WHATSAPP_MESSAGE }
  }
  return { ok: true, value }
}

// ---------------------------------------------------------------------------
// Entrada completa del formulario
// ---------------------------------------------------------------------------

export const PUBLIC_SPECIALTY_MAX = 40
export const PUBLIC_SPECIALTIES_MAX_COUNT = 10
export const PUBLIC_SORT_ORDER_MAX = 100000
const PUBLIC_STARTED_AT_MIN_YEAR = 1950

export interface PublicProfileInput {
  handle: string
  whatsapp: string
  specialties: string[]
  /** `YYYY-MM-DD`, o vacío. */
  startedAt: string
  /** Entero como texto (viene de un `<input>`), o vacío = 0. */
  sortOrder: string
}

export type PublicProfileField = keyof PublicProfileInput

export type PublicProfileFieldErrors = Partial<
  Record<PublicProfileField, string>
>

/** Lo que se escribe en `profiles`, ya normalizado. */
export interface PublicProfilePayload {
  handle: string | null
  public_whatsapp: string | null
  public_specialties: string[]
  public_started_at: string | null
  public_sort_order: number
}

export type PublicProfileValidation =
  | { ok: true; data: PublicProfilePayload }
  | { ok: false; errors: PublicProfileFieldErrors }

function asText(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

/** `s` es una fecha de calendario real con forma `YYYY-MM-DD` (no `2026-02-31`). */
function isCalendarDate(s: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s)
  if (!m) {
    return false
  }
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const date = new Date(Date.UTC(y, mo - 1, d))
  return (
    date.getUTCFullYear() === y &&
    date.getUTCMonth() === mo - 1 &&
    date.getUTCDate() === d
  )
}

/**
 * El campo de texto del form → la lista que valida el servidor. Sólo parte por
 * comas: vacíos y repetidos los descarta `validatePublicProfileInput`.
 */
export function parseSpecialties(text: string): string[] {
  return text.split(',')
}

/**
 * Valida y normaliza. Recibe `unknown` por campo porque el servidor no puede
 * suponer que quien llamó a la action respetó los tipos: un campo que no es
 * texto se trata como vacío, no rompe.
 */
export function validatePublicProfileInput(
  input: Partial<Record<PublicProfileField, unknown>>,
  options: { today?: string } = {},
): PublicProfileValidation {
  const errors: PublicProfileFieldErrors = {}

  const handle = validateHandle(asText(input.handle))
  if (!handle.ok) {
    errors.handle = handle.error
  }

  const whatsapp = validatePublicWhatsapp(asText(input.whatsapp))
  if (!whatsapp.ok) {
    errors.whatsapp = whatsapp.error
  }

  const rawSpecialties = Array.isArray(input.specialties)
    ? input.specialties.map(asText)
    : []
  const specialties: string[] = []
  const seen = new Set<string>()
  for (const raw of rawSpecialties) {
    const item = raw.trim()
    const key = item.toLocaleLowerCase('es')
    if (item === '' || seen.has(key)) {
      continue
    }
    seen.add(key)
    specialties.push(item)
  }
  if (specialties.length > PUBLIC_SPECIALTIES_MAX_COUNT) {
    errors.specialties = `Máximo ${PUBLIC_SPECIALTIES_MAX_COUNT} especialidades`
  } else if (specialties.some((s) => s.length > PUBLIC_SPECIALTY_MAX)) {
    errors.specialties = `Cada especialidad puede tener hasta ${PUBLIC_SPECIALTY_MAX} caracteres`
  }

  const startedAt = asText(input.startedAt).trim()
  if (startedAt !== '') {
    const today = options.today ?? boliviaToday()
    if (!isCalendarDate(startedAt)) {
      errors.startedAt = 'La fecha no es válida'
    } else if (startedAt > today) {
      errors.startedAt = 'La fecha «desde» no puede ser futura'
    } else if (Number(startedAt.slice(0, 4)) < PUBLIC_STARTED_AT_MIN_YEAR) {
      errors.startedAt = `La fecha «desde» no puede ser anterior a ${PUBLIC_STARTED_AT_MIN_YEAR}`
    }
  }

  const sortRaw = asText(input.sortOrder).trim()
  let sortOrder = 0
  if (sortRaw !== '') {
    sortOrder = Number(sortRaw)
    if (
      !/^-?\d+$/.test(sortRaw) ||
      Math.abs(sortOrder) > PUBLIC_SORT_ORDER_MAX
    ) {
      errors.sortOrder = `El orden debe ser un número entero (hasta ±${PUBLIC_SORT_ORDER_MAX})`
    }
  }

  if (Object.keys(errors).length > 0 || !handle.ok || !whatsapp.ok) {
    return { ok: false, errors }
  }

  return {
    ok: true,
    data: {
      handle: handle.value,
      public_whatsapp: whatsapp.value,
      public_specialties: specialties,
      public_started_at: startedAt === '' ? null : startedAt,
      public_sort_order: sortOrder,
    },
  }
}

/** Los mensajes de un resultado inválido, en una línea (para el toast/alert). */
export function describeFieldErrors(errors: PublicProfileFieldErrors): string {
  return Object.values(errors).join(' · ')
}

// ---------------------------------------------------------------------------
// «Aparece en el sitio»
// ---------------------------------------------------------------------------

export type PublicProfileSubject = Pick<
  Profile,
  | 'is_public_profile'
  | 'is_active'
  | 'is_blocked'
  | 'handle'
  | 'public_whatsapp'
>

export type SiteCheckKey =
  'is_public_profile' | 'is_active' | 'not_blocked' | 'handle' | 'whatsapp'

export interface SiteCheck {
  key: SiteCheckKey
  ok: boolean
  /** Lo que se le muestra a la persona: lo cumplido o lo que falta. */
  label: string
}

export interface SiteAppearance {
  checks: SiteCheck[]
  /** Todas las condiciones de la vista se cumplen. */
  appears: boolean
  /** Las que fallan, en el mismo orden. */
  failing: SiteCheck[]
}

/**
 * `web.asesores`: `is_public_profile AND is_active AND NOT is_blocked AND
 * handle IS NOT NULL AND public_whatsapp IS NOT NULL`, para cualquier rol. Lo
 * fija la sonda `test/sql-parity/perfil-publico-probe.ts`: negar cada una de
 * estas condiciones (`vista/falta/<key>`) saca a la persona de la vista.
 */
export function publicProfileSiteChecks(
  p: PublicProfileSubject,
): SiteAppearance {
  const checks: SiteCheck[] = [
    {
      key: 'is_public_profile',
      ok: p.is_public_profile,
      label: p.is_public_profile
        ? 'Perfil público activado'
        : 'El interruptor «Perfil público» está apagado',
    },
    {
      key: 'is_active',
      ok: p.is_active,
      label: p.is_active ? 'Cuenta activa' : 'La cuenta está inactiva',
    },
    {
      key: 'not_blocked',
      ok: !p.is_blocked,
      label: p.is_blocked ? 'La cuenta está bloqueada' : 'Cuenta no bloqueada',
    },
    {
      key: 'handle',
      ok: p.handle != null,
      label:
        p.handle != null
          ? 'Tiene usuario (handle)'
          : 'Falta el usuario (handle)',
    },
    {
      key: 'whatsapp',
      ok: p.public_whatsapp != null,
      label:
        p.public_whatsapp != null
          ? 'Tiene WhatsApp público'
          : 'Falta el WhatsApp público',
    },
  ]
  const failing = checks.filter((c) => !c.ok)
  return { checks, appears: failing.length === 0, failing }
}

// ---------------------------------------------------------------------------
// Poder prender el interruptor
// ---------------------------------------------------------------------------

export type PublishSubject = Pick<
  Profile,
  'role' | 'handle' | 'public_whatsapp'
>

/**
 * Los datos que le faltan a cualquier rol para salir en la página de asesores
 * (además del interruptor y de la cuenta activa y sin bloquear).
 */
export function missingToAppear(
  p: Pick<Profile, 'handle' | 'public_whatsapp'>,
): string[] {
  const missing: string[] = []
  if (p.handle == null) {
    missing.push('el usuario (handle)')
  }
  if (p.public_whatsapp == null) {
    missing.push('el WhatsApp público')
  }
  return missing
}

/**
 * Lo que le falta a un **asesor** para poder prender «Perfil público». Para
 * cualquier otro rol devuelve `[]`: el interruptor también habilita firmar
 * guías del blog, y eso no necesita WhatsApp; no aparece en la página de
 * asesores hasta cargarlos (ver `docs/DECISIONES.md`, «Firmar una guía y
 * aparecer como asesor»).
 */
export function missingToPublish(p: PublishSubject): string[] {
  return p.role === 'advisor' ? missingToAppear(p) : []
}

/** Una lista en castellano: «a», «a y b», «a, b y c». */
export function joinSpanish(items: string[]): string {
  if (items.length <= 1) {
    return items.join('')
  }
  return `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`
}

/** Mensaje para el que intenta prender sin tener todo; `null` = puede. */
export function publishBlockReason(p: PublishSubject): string | null {
  const missing = missingToPublish(p)
  if (missing.length === 0) {
    return null
  }
  return `Para activar el perfil público falta cargar ${joinSpanish(missing)}. Guardalo primero y después activá el interruptor.`
}

/**
 * Guardar datos no puede dejar activo a un asesor sin handle o sin WhatsApp:
 * quien quiera quitarlos apaga primero el interruptor (apagar nunca se
 * bloquea). `null` = se puede guardar.
 */
export function saveBlockReason(
  current: Pick<Profile, 'role' | 'is_public_profile'>,
  next: Pick<PublicProfilePayload, 'handle' | 'public_whatsapp'>,
): string | null {
  if (!current.is_public_profile || current.role !== 'advisor') {
    return null
  }
  const missing = missingToPublish({
    role: current.role,
    handle: next.handle,
    public_whatsapp: next.public_whatsapp,
  })
  if (missing.length === 0) {
    return null
  }
  return `El perfil público está activo, así que no se puede dejar sin ${joinSpanish(missing)}. Apagá primero el interruptor «Perfil público» si querés quitarlo.`
}

// ---------------------------------------------------------------------------
// Quién puede cambiarlo
// ---------------------------------------------------------------------------

/**
 * El espejo de la RLS de `profiles` para el perfil público: «admin editar»
 * excluye las filas del dueño, así que un admin no cambia el del dueño (el
 * UPDATE no toca ninguna fila). El dueño cambia el de todos y un admin el de
 * los demás y el propio. `viewerRole` es el rol real de quien mira (la RLS usa
 * `get_my_role()`), no la perspectiva. `null` = puede. Lo fija la sonda
 * (`rls/admin-sobre-dueno`).
 */
export function publicProfileEditLock(
  viewerRole: Profile['role'],
  targetRole: Profile['role'],
): string | null {
  if (viewerRole === 'admin' && targetRole === 'owner') {
    return 'El perfil público del dueño lo cambia sólo el dueño.'
  }
  return null
}
