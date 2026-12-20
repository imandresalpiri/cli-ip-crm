// La forma de un JSON, con la parte de la superficie de zod que usan `esquemas.ts` e `introspeccion.ts` (el kit los escribe con zod;
// ip no lo tiene y una dependencia la decide la persona). Así esos dos archivos sólo cambian su `import` y siguen mezclándose con los
// del kit. Se importa entero: `import * as z from './forma'`. No hace nada más que eso: sin transformaciones, sin mensajes por
// configuración y sin coerción. Puro; se prueba en `forma.test.ts`.

type Ruta = readonly (string | number)[]
export interface Problema {
  path: Ruta
  message: string
}
export type Resultado<T> =
  { success: true; data: T } | { success: false; error: ErrorDeForma }

export class ErrorDeForma extends Error {
  constructor(readonly issues: Problema[]) {
    super(
      issues
        .map((i) => `${i.path.join('.') || '(raíz)'}: ${i.message}`)
        .join('\n'),
    )
  }
}

// Lo que no calza. Distinto de `undefined`, que es un valor posible de un campo opcional.
const MAL = Symbol('mal')
type Revisado<T> = T | typeof MAL
type Anotar = (ruta: Ruta, mensaje: string) => typeof MAL
type Revisar<T> = (v: unknown, ruta: Ruta, anotar: Anotar) => Revisado<T>
interface ConMensaje {
  error: string
}

export class ZodType<T = unknown> {
  constructor(readonly revisar: Revisar<T>) {}

  safeParse(v: unknown): Resultado<T> {
    const issues: Problema[] = []
    const data = this.revisar(v, [], (path, message) => {
      issues.push({ path, message })
      return MAL
    })
    return data === MAL || issues.length
      ? { success: false, error: new ErrorDeForma(issues) }
      : { success: true, data }
  }

  parse(v: unknown): T {
    const r = this.safeParse(v)
    if (!r.success) {
      throw r.error
    }
    return r.data
  }

  nullable(): ZodType<T | null> {
    return new ZodType<T | null>((v, ruta, anotar) =>
      v === null ? null : this.revisar(v, ruta, anotar),
    )
  }

  optional(): ZodType<T | undefined> {
    return new ZodType<T | undefined>((v, ruta, anotar) =>
      v === undefined ? undefined : this.revisar(v, ruta, anotar),
    )
  }

  // Una condición más sobre un valor que ya calza.
  protected ademas(
    cumple: (v: T) => boolean,
    mensaje: string,
  ): (v: unknown, ruta: Ruta, anotar: Anotar) => Revisado<T> {
    return (v, ruta, anotar) => {
      const r = this.revisar(v, ruta, anotar)
      return r === MAL || cumple(r) ? r : anotar(ruta, mensaje)
    }
  }
}

type Salida<F> = F extends ZodType<infer T> ? T : never
export type { Salida as infer }

const queEs = (v: unknown) =>
  v === undefined
    ? 'falta'
    : v === null
      ? 'es null'
      : Array.isArray(v)
        ? 'es una lista'
        : `es ${typeof v}`

class FormaDeTexto extends ZodType<string> {
  min(n: number, m?: ConMensaje) {
    return new FormaDeTexto(
      this.ademas(
        (v) => v.length >= n,
        m?.error ?? `lleva al menos ${String(n)} caracteres`,
      ),
    )
  }

  regex(patron: RegExp, m?: ConMensaje) {
    return new FormaDeTexto(
      this.ademas(
        (v) => patron.test(v),
        m?.error ?? `no calza con ${String(patron)}`,
      ),
    )
  }
}

class FormaDeNumero extends ZodType<number> {
  positive() {
    return new FormaDeNumero(
      this.ademas((v) => v > 0, 'va un número mayor que 0'),
    )
  }
}

class FormaDeLista<T> extends ZodType<T[]> {
  min(n: number, m?: ConMensaje) {
    return new FormaDeLista<T>(
      this.ademas(
        (v) => v.length >= n,
        m?.error ?? `lleva al menos ${String(n)} elementos`,
      ),
    )
  }
}

export const string = () =>
  new FormaDeTexto((v, ruta, anotar) =>
    typeof v === 'string' ? v : anotar(ruta, `va un texto (${queEs(v)})`),
  )

export const number = () =>
  new FormaDeNumero((v, ruta, anotar) =>
    typeof v === 'number' && Number.isFinite(v)
      ? v
      : anotar(ruta, `va un número (${queEs(v)})`),
  )

export const int = () =>
  new FormaDeNumero((v, ruta, anotar) =>
    Number.isSafeInteger(v)
      ? (v as number)
      : anotar(ruta, `va un número entero (${queEs(v)})`),
  )

export const boolean = () =>
  new ZodType<boolean>((v, ruta, anotar) =>
    typeof v === 'boolean' ? v : anotar(ruta, `va true o false (${queEs(v)})`),
  )

export const literal = <const T extends string>(valor: T) =>
  new ZodType<T>((v, ruta, anotar) =>
    v === valor ? valor : anotar(ruta, `va «${valor}»`),
  )

const deLaLista = <const T extends readonly string[]>(valores: T) =>
  new ZodType<T[number]>((v, ruta, anotar) =>
    (valores as readonly unknown[]).includes(v)
      ? (v as T[number])
      : anotar(ruta, `va uno de: ${valores.join(', ')}`),
  )
export { deLaLista as enum }

// Genérica sobre la forma del elemento (no sobre su salida): así una función genérica que la envuelve conserva el tipo.
export const array = <F extends ZodType<unknown>>(elemento: F) =>
  new FormaDeLista<Salida<F>>((v, ruta, anotar) => {
    if (!Array.isArray(v)) {
      return anotar(ruta, `va una lista (${queEs(v)})`)
    }
    const todos = v.map((x, i) => elemento.revisar(x, [...ruta, i], anotar))
    return todos.includes(MAL) ? MAL : (todos as Salida<F>[])
  })

type Mapa = Record<string, unknown>
const esMapa = (v: unknown): v is Mapa =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

export const record = <T>(clave: ZodType<string>, valor: ZodType<T>) =>
  new ZodType<Record<string, T>>((v, ruta, anotar) => {
    if (!esMapa(v)) {
      return anotar(ruta, `va un objeto (${queEs(v)})`)
    }
    const pares = Object.entries(v).map(
      ([k, x]) =>
        [
          clave.revisar(k, [...ruta, k], anotar),
          valor.revisar(x, [...ruta, k], anotar),
        ] as const,
    )
    return pares.some(([k, x]) => k === MAL || x === MAL)
      ? MAL
      : (Object.fromEntries(pares) as Record<string, T>)
  })

type Campos = Record<string, ZodType<unknown>>
type Opcionales<C extends Campos> = {
  [K in keyof C]: undefined extends Salida<C[K]> ? K : never
}[keyof C]
type SalidaDeObjeto<C extends Campos> = {
  [K in Exclude<keyof C, Opcionales<C>>]: Salida<C[K]>
} & { [K in Opcionales<C>]?: Salida<C[K]> }

class FormaDeObjeto<C extends Campos> extends ZodType<SalidaDeObjeto<C>> {
  constructor(
    readonly shape: C,
    estricto: boolean,
  ) {
    super((v, ruta, anotar) => {
      if (!esMapa(v)) {
        return anotar(ruta, `va un objeto (${queEs(v)})`)
      }
      let mal = false
      const salida: Mapa = {}
      for (const [k, forma] of Object.entries(shape)) {
        const r = forma.revisar(v[k], [...ruta, k], anotar)
        if (r === MAL) {
          mal = true
        } else if (r !== undefined) {
          salida[k] = r
        }
      }
      const deMas = estricto
        ? Object.keys(v).filter((k) => !Object.hasOwn(shape, k))
        : []
      if (deMas.length) {
        return anotar(ruta, `claves que no van: ${deMas.join(', ')}`)
      }
      return mal ? MAL : (salida as SalidaDeObjeto<C>)
    })
  }
}

/** Un objeto: las claves de más se ignoran (y no salen). */
export const object = <C extends Campos>(campos: C) =>
  new FormaDeObjeto(campos, false)

/** Un objeto sin claves de más. */
export const strictObject = <C extends Campos>(campos: C) =>
  new FormaDeObjeto(campos, true)

/** Una de varias formas de objeto, elegida por el literal de `clave`. */
export const discriminatedUnion = <
  const K extends string,
  const O extends readonly FormaDeObjeto<Campos & Record<K, ZodType<string>>>[],
>(
  clave: K,
  opciones: O,
) =>
  new ZodType<Salida<O[number]>>((v, ruta, anotar) => {
    if (!esMapa(v)) {
      return anotar(ruta, `va un objeto (${queEs(v)})`)
    }
    const elegida = opciones.find(
      (o) => o.shape[clave].safeParse(v[clave]).success,
    )
    return elegida
      ? (elegida.revisar(v, ruta, anotar) as Revisado<Salida<O[number]>>)
      : anotar([...ruta, clave], `«${String(v[clave])}» no es una clase`)
  })
