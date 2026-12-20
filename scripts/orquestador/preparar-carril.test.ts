import { execFileSync } from 'node:child_process'
import { existsSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import {
  estado,
  leer,
  type Maquina,
  maquina,
  matarTodo,
  orq,
  repo,
  type Repo,
  tarea,
  TIEMPO,
} from './prueba/maquina'

// Un preparar.sh que cae a mitad deja `.env.carril` en el worktree: esa letra seguiría contando como usada y las demás tareas verían
// «los tres carriles ocupados» sin que nadie los use. El orquestador suelta el carril (quitar.sh) antes de volver a la cola. Con el
// guion real y stubs de preparar.sh y quitar.sh (prueba/maquina.ts).
let m: Maquina | undefined
afterEach(() => {
  if (m) {
    matarTodo(m)
  }
  m = undefined
})

const AUTOR = ['-c', 'user.name=prueba', '-c', 'user.email=prueba@ejemplo.test']

/** Reemplaza los guiones de carril de `r` y los publica: el worktree de la tarea sale de origin/main. */
function guiones(r: Repo, preparar: string, quitar: string) {
  writeFileSync(join(r.ruta, 'scripts/worktree/preparar.sh'), preparar)
  writeFileSync(join(r.ruta, 'scripts/worktree/quitar.sh'), quitar)
  execFileSync('git', [...AUTOR, 'commit', '-q', '-am', 'guiones de carril'], {
    cwd: r.ruta,
  })
  execFileSync('git', ['push', '-q', 'origin', 'main'], { cwd: r.ruta })
}

it(
  'si preparar.sh cae después de escribir .env.carril, se suelta el carril y la tarea vuelve a la cola',
  () => {
    m = maquina()
    const r = repo(m, 'uno')
    const quitado = join(m.raiz, 'quitado.log')
    guiones(
      r,
      'printf "CARRIL=a\\n" > .env.carril\nexit 1\n',
      `rm -f .env.carril\necho quitado >> ${quitado}\n`,
    )
    tarea(r, 'T1')
    orq(r, {}, 'correr', 'T1')
    expect(estado(r, 'T1')).toBe('pendiente')
    expect(estado(r, 'T1', 'fallos_carril')).toBe('1')
    expect(existsSync(join(r.datos, 'worktrees/T1/.env.carril'))).toBe(false)
    expect(leer(quitado)).toBe('quitado\n')
  },
  TIEMPO,
)

it(
  'guarda la letra del carril y la pide al retomar; el prompt dice el de ahora y avisa si cambió',
  () => {
    m = maquina()
    const r = repo(m, 'uno')
    const pedidas = join(m.raiz, 'pedidas.log')
    // Da la letra que diga el archivo `da` y anota la que le pidieron.
    const da = join(m.raiz, 'da')
    const prompt = join(m.raiz, 'prompt.md')
    guiones(
      r,
      `echo "\${CARRIL_PREFERIDO:-ninguna}" >> ${pedidas}
printf 'CARRIL=%s\\nSUPABASE_PROJECT_ID=cli-ip-crm-%s\\nSUPABASE_DB_PORT=%s\\nSECRETO=no\\n' "$(cat ${da})" "$(cat ${da})" "5-$(cat ${da})" > .env.carril
`,
      'rm -f .env.carril\n',
    )
    tarea(r, 'T1')
    const correr = (letra: string) => {
      writeFileSync(da, letra)
      // La sesión del claude falso termina trabada: reintentar la deja por retomar, con su worktree.
      if (estado(r, 'T1') === 'trabada') {
        orq(r, {}, 'reintentar', 'T1')
        writeFileSync(join(r.datos, 'estado/T1/previo'), 'por_retomar\n')
      }
      orq(r, { CLAUDE_FALSO_PROMPT: prompt }, 'correr', 'T1')
      expect(estado(r, 'T1')).toBe('trabada')
      return leer(prompt)
    }

    expect(correr('b')).not.toContain('Tu carril ahora')
    expect(estado(r, 'T1', 'carril')).toBe('b')

    const igual = correr('b')
    expect(igual).toContain('Tu carril ahora es el b')
    expect(igual).toContain('SUPABASE_PROJECT_ID=cli-ip-crm-b')
    expect(igual).toContain('SUPABASE_DB_PORT=5-b')
    expect(igual).not.toContain('SECRETO')
    expect(igual).not.toContain('La letra cambió')

    const otra = correr('a')
    expect(otra).toContain('Tu carril ahora es el a')
    expect(otra).toContain('La letra cambió: esta tarea tuvo el carril b.')
    expect(estado(r, 'T1', 'carril')).toBe('a')

    // El arreglo de un PR también lo dice.
    orq(r, {}, 'reintentar', 'T1')
    writeFileSync(join(r.datos, 'estado/T1/previo'), 'por_arreglar\n')
    writeFileSync(join(r.datos, 'estado/T1/motivo.md'), 'El CI cayó.\n')
    writeFileSync(da, 'c')
    orq(r, { CLAUDE_FALSO_PROMPT: prompt }, 'correr', 'T1')
    expect(leer(prompt)).toContain('# Arreglar el PR')
    expect(leer(prompt)).toContain('Tu carril ahora es el c')
    expect(leer(prompt)).toContain('tuvo el carril a.')

    expect(leer(pedidas)).toBe('ninguna\nb\nb\na\n')
  },
  TIEMPO,
)
