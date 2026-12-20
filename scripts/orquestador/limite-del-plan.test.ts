import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import {
  esperar,
  estado,
  lanzarGuion,
  leer,
  logDe,
  type Maquina,
  maquina,
  matarTodo,
  orq,
  repo,
  type Repo,
  sesiones,
  tarea,
  TIEMPO,
} from './prueba/maquina'

// El límite del plan (orquestador.sh › pausar_por_limite, maquina.sh): la pausa dura hasta la hora en que el límite se renueva, un
// solo aviso por pausa, y con la cuenta al borde del límite semanal no se lanzan planes ni sesiones del nivel capaz. Con el guion
// real y el `claude` falso (prueba/claude-falso.sh, prueba/maquina.ts).
let m: Maquina | undefined
afterEach(() => {
  if (m) {
    matarTodo(m)
  }
  m = undefined
})

const ahora = () => Math.floor(Date.now() / 1000)
const MARGEN = 120
const estadoDeLaMaquina = (mm: Maquina, f: string) =>
  join(mm.home, '.local/state/orquestador', f)
const pausaDe = (mm: Maquina) =>
  Number(leer(estadoDeLaMaquina(mm, 'pausa-hasta')).trim())
const avisos = (r: Repo, titulo: string) =>
  logDe(r)
    .split('\n')
    .filter((l) => l.includes(`AVISO · ${titulo}`)).length

/** Corre T1 de `r` con el claude falso en ese modo y espera a que quede para retomar con la pausa escrita. */
async function cortarPorLimite(
  mm: Maquina,
  r: Repo,
  extra: Record<string, string>,
) {
  lanzarGuion(r, extra, 'correr', 'T1')
  expect(
    await esperar(() => estado(r, 'T1') === 'por_retomar' && pausaDe(mm) > 0),
  ).toBe(true)
  return pausaDe(mm)
}

it(
  'la pausa dura hasta el resetsAt del rate_limit_event rejected, más 2 minutos',
  async () => {
    m = maquina()
    const a = repo(m, 'uno')
    tarea(a, 'T1')
    const resets = ahora() + 3 * 3600
    const hasta = await cortarPorLimite(m, a, {
      CLAUDE_FALSO_MODO: 'limite-evento',
      CLAUDE_FALSO_RESETS: String(resets),
      // El texto trae otra hora: manda el evento.
      CLAUDE_FALSO_TEXTO: "You've hit your weekly limit · resets 11pm (UTC)",
    })
    expect(hasta).toBe(resets + MARGEN)
    expect(estado(a, 'T1', 'retomas')).toBe('')
    expect(avisos(a, 'Pausa: límite del plan')).toBe(1)
  },
  TIEMPO,
)

it(
  'la tarea cortada queda por_retomar recién con la pausa escrita',
  async () => {
    m = maquina()
    const a = repo(m, 'uno')
    tarea(a, 'T1')
    // Con el candado de la pausa tomado por la prueba, el guion no puede escribirla (espera hasta 5 s).
    const lock = estadoDeLaMaquina(m, 'pausa.lock')
    mkdirSync(dirname(lock), { recursive: true })
    const candado = spawn('flock', [lock, 'sh', '-c', 'echo tomado; read _'])
    await once(candado.stdout, 'data')
    lanzarGuion(
      a,
      {
        CLAUDE_FALSO_MODO: 'limite-texto',
        CLAUDE_FALSO_TEXTO: 'You hit your limit',
      },
      'correr',
      'T1',
    )
    // La línea de marcar_para_seguir: lo último antes de pausar.
    expect(await esperar(() => logDe(a).includes('al volver sigo'))).toBe(true)
    await new Promise((r) => setTimeout(r, 1000))
    expect(estado(a, 'T1')).not.toBe('por_retomar')
    candado.stdin.end()
    expect(await esperar(() => estado(a, 'T1') === 'por_retomar')).toBe(true)
    expect(pausaDe(m)).toBeGreaterThan(ahora())
  },
  TIEMPO,
)

it(
  'sin evento lee «resets 11pm (UTC)» del result: la próxima vez que ese huso marque esa hora',
  async () => {
    m = maquina()
    const a = repo(m, 'uno')
    tarea(a, 'T1')
    const hasta = await cortarPorLimite(m, a, {
      CLAUDE_FALSO_MODO: 'limite-texto',
      CLAUDE_FALSO_TEXTO: "You've hit your weekly limit · resets 11pm (UTC)",
    })
    const hoy = new Date()
    let esperado =
      Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth(), hoy.getUTCDate(), 23) /
      1000
    if (esperado <= ahora()) {
      esperado += 24 * 3600
    }
    expect(hasta).toBe(esperado + MARGEN)
  },
  TIEMPO,
)

it(
  'sin hora (ni evento ni texto), una hora ya pasada o a más de 8 días: queda PAUSA_POR_LIMITE_MIN',
  async () => {
    const casos: Record<string, string>[] = [
      { CLAUDE_FALSO_MODO: 'limite' },
      {
        CLAUDE_FALSO_MODO: 'limite-texto',
        CLAUDE_FALSO_TEXTO: 'You hit your limit',
      },
      {
        CLAUDE_FALSO_MODO: 'limite-evento',
        CLAUDE_FALSO_RESETS: String(ahora() - 100),
      },
      {
        CLAUDE_FALSO_MODO: 'limite-evento',
        CLAUDE_FALSO_RESETS: String(ahora() + 9 * 86400),
      },
    ]
    for (const extra of casos) {
      m = maquina()
      const a = repo(m, 'uno', 'PAUSA_POR_LIMITE_MIN=30\n')
      tarea(a, 'T1')
      const hasta = await cortarPorLimite(m, a, extra)
      expect(hasta, JSON.stringify(extra)).toBeGreaterThan(ahora() + 29 * 60)
      expect(hasta, JSON.stringify(extra)).toBeLessThanOrEqual(
        ahora() + 30 * 60,
      )
      matarTodo(m)
    }
    m = undefined
  },
  TIEMPO * 2,
)

it(
  'el límite de 5 horas también pausa hasta su resetsAt',
  async () => {
    m = maquina()
    const a = repo(m, 'uno')
    tarea(a, 'T1')
    const resets = ahora() + 4 * 3600
    const hasta = await cortarPorLimite(m, a, {
      CLAUDE_FALSO_MODO: 'limite-evento',
      CLAUDE_FALSO_TIPO: 'five_hour',
      CLAUDE_FALSO_RESETS: String(resets),
    })
    expect(hasta).toBe(resets + MARGEN)
  },
  TIEMPO,
)

it(
  'dos tareas que se cortan a la vez dejan una pausa, un solo aviso y un solo comentario por racha; una sesión buena borra la marca',
  async () => {
    m = maquina()
    const a = repo(m, 'uno')
    tarea(a, 'T1')
    tarea(a, 'T2')
    const resets = ahora() + 2 * 3600
    const extra = {
      CLAUDE_FALSO_MODO: 'limite-evento',
      CLAUDE_FALSO_RESETS: String(resets),
      CLAUDE_FALSO_DUERME: '2',
    }
    lanzarGuion(a, extra, 'correr', 'T1')
    lanzarGuion(a, extra, 'correr', 'T2')
    expect(
      await esperar(
        () =>
          ['T1', 'T2'].every((id) => estado(a, id) === 'por_retomar') &&
          pausaDe(m!) > 0,
      ),
    ).toBe(true)
    expect(pausaDe(m)).toBe(resets + MARGEN)
    // Una avisa y la otra sólo lo anota: se esperan las dos líneas antes de contar.
    expect(
      await esperar(() =>
        logDe(a).includes('también se cortó por el límite del plan'),
      ),
    ).toBe(true)
    expect(avisos(a, 'Pausa: límite del plan')).toBe(1)

    // La retoma sale cuando la pausa vence; la marca del comentario queda mientras se siga cortando.
    const pausa = estadoDeLaMaquina(m, 'pausa-hasta')
    writeFileSync(pausa, `${ahora() - 60}\n`)
    // `correr` a mano no pasa por el bucle, que es quien deja el estado previo.
    writeFileSync(join(a.datos, 'estado/T1/previo'), 'por_retomar\n')
    lanzarGuion(a, extra, 'correr', 'T1')
    expect(
      await esperar(
        () => leer(join(a.datos, 'estado/T1/limite_comentado')).trim() === '1',
      ),
    ).toBe(true)
    expect(
      await esperar(
        () => estado(a, 'T1') === 'por_retomar' && pausaDe(m!) > ahora(),
      ),
    ).toBe(true)

    writeFileSync(pausa, `${ahora() - 60}\n`)
    lanzarGuion(a, { CLAUDE_FALSO_DUERME: '1' }, 'correr', 'T1')
    expect(await esperar(() => estado(a, 'T1') === 'trabada')).toBe(true)
    expect(existsSync(join(a.datos, 'estado/T1/limite_comentado'))).toBe(false)
  },
  TIEMPO,
)

it(
  'con la utilización semanal en el umbral no lanza planes ni sesiones del nivel capaz; las normales sí; vencida la semana, vuelve',
  async () => {
    m = maquina()
    // El umbral va fijo: el de config.env lo elige la persona.
    const a = repo(m, 'uno', 'UMBRAL_USO_SEMANAL=0.95\n')
    tarea(a, 'T1', 'nivel: capaz\n')
    tarea(a, 'T2', 'planificar: si\n')
    tarea(a, 'T3')
    const resets = ahora() + 3 * 3600
    // Una sesión normal que ve 0,96 de uso lo deja anotado para toda la máquina.
    tarea(a, 'T9')
    lanzarGuion(
      a,
      {
        CLAUDE_FALSO_MODO: 'uso',
        CLAUDE_FALSO_USO: '0.96',
        CLAUDE_FALSO_RESETS: String(resets),
      },
      'correr',
      'T9',
    )
    expect(await esperar(() => estado(a, 'T9') === 'trabada')).toBe(true)
    expect(leer(estadoDeLaMaquina(m, 'uso-semanal')).trim()).toBe(
      `0.96 ${resets}`,
    )
    const plan = orq(a, {}, 'plan').salida
    expect(plan).toContain('uso semanal de la cuenta al límite')

    lanzarGuion(a, {}, 'bucle')
    expect(await esperar(() => estado(a, 'T3') === 'trabada')).toBe(true)
    await new Promise((r) => setTimeout(r, 3000))
    expect(estado(a, 'T1')).toBe('')
    expect(estado(a, 'T2')).toBe('')
    expect(
      sesiones(m).filter((s) => s.pwd.endsWith('/T1') || s.pwd.endsWith('/T2')),
    ).toHaveLength(0)
    expect(avisos(a, 'Pausa: uso semanal')).toBe(1)

    // Pasada la renovación el uso ya no cuenta: las dos esperando se lanzan.
    writeFileSync(estadoDeLaMaquina(m, 'uso-semanal'), `0.96 ${ahora() - 10}\n`)
    expect(
      await esperar(() => estado(a, 'T1') !== '' && estado(a, 'T2') !== ''),
    ).toBe(true)
  },
  TIEMPO,
)

it(
  'por debajo del umbral, o con UMBRAL_USO_SEMANAL=0, una sesión capaz se lanza',
  async () => {
    for (const [uso, umbral] of [
      ['0.90', 'UMBRAL_USO_SEMANAL=0.95\n'],
      ['0.99', 'UMBRAL_USO_SEMANAL=0\n'],
    ] as const) {
      m = maquina()
      const a = repo(m, 'uno', umbral)
      tarea(a, 'T1', 'nivel: capaz\n')
      const f = estadoDeLaMaquina(m, 'uso-semanal')
      mkdirSync(dirname(f), { recursive: true })
      writeFileSync(f, `${uso} ${ahora() + 3600}\n`)
      lanzarGuion(a, {}, 'correr', 'T1')
      expect(
        await esperar(() => estado(a, 'T1') === 'trabada'),
        `${uso} ${umbral}`,
      ).toBe(true)
      matarTodo(m)
    }
    m = undefined
  },
  TIEMPO * 2,
)

// Los guiones de carril de verdad en el repo de prueba. Falsos: pnpm (su `install` arma node_modules con los dos paquetes que usan
// y una CLI de Supabase que no arranca nada) y docker (quitar.sh lo consulta: nunca el de la máquina).
function conCarrilesDeVerdad(mm: Maquina, r: Repo) {
  const raiz = resolve(import.meta.dirname, '../..')
  for (const f of [
    'scripts/worktree/preparar.sh',
    'scripts/worktree/quitar.sh',
    'scripts/lib/carril.sh',
    'scripts/lib/stack-local.mjs',
    'scripts/lib/env-de-prueba.mjs',
    'scripts/proyecto/manifiesto.mjs',
    '.proyecto/proyecto.yaml',
    'supabase/config.toml',
  ]) {
    mkdirSync(dirname(join(r.ruta, f)), { recursive: true })
    copyFileSync(join(raiz, f), join(r.ruta, f))
  }
  const { devDependencies } = JSON.parse(
    readFileSync(join(raiz, 'package.json'), 'utf8'),
  ) as { devDependencies: Record<string, string> }
  writeFileSync(
    join(r.ruta, 'package.json'),
    JSON.stringify({
      devDependencies: { supabase: devDependencies['supabase'] },
    }),
  )
  writeFileSync(
    join(r.ruta, '.gitignore'),
    '.orquestador/\n.env*\nnode_modules\n',
  )
  writeFileSync(
    join(mm.bin, 'supabase-falsa'),
    `#!/usr/bin/env bash
case "$*" in
  --version) echo "${devDependencies['supabase']}" ;;
  "status -o env") printf 'API_URL="http://127.0.0.1:%s"\\nANON_KEY="anon"\\nSERVICE_ROLE_KEY="servicio"\\n' "$SUPABASE_API_PORT" ;;
esac
`,
    { mode: 0o755 },
  )
  writeFileSync(
    join(mm.bin, 'pnpm'),
    `#!/usr/bin/env bash
case " $* " in
  *" install "*)
    mkdir -p node_modules/.bin
    ln -s ${raiz}/node_modules/yaml ${raiz}/node_modules/web-push node_modules/
    cp ${join(mm.bin, 'supabase-falsa')} node_modules/.bin/supabase ;;
esac
`,
    { mode: 0o755 },
  )
  writeFileSync(join(mm.bin, 'docker'), '#!/usr/bin/env bash\nexit 0\n', {
    mode: 0o755,
  })
  const git = (...args: string[]) =>
    execFileSync(
      'git',
      [
        '-c',
        'user.name=prueba',
        '-c',
        'user.email=prueba@ejemplo.test',
        ...args,
      ],
      { cwd: r.ruta, stdio: 'pipe' },
    )
  // El manifiesto tiene dos repos: el propio se elige por el nombre del remoto.
  const origen = join(mm.raiz, 'cli-ip-crm.git')
  symlinkSync(r.origen, origen)
  git('remote', 'set-url', 'origin', origen)
  git('add', '-A')
  git('commit', '-q', '-m', 'carriles de verdad')
  git('push', '-q', 'origin', 'main')
}

it(
  'dos tareas que se pausan y vuelven en otro orden conservan su letra; si otro la tiene, el prompt lo avisa',
  async () => {
    m = maquina()
    const a = repo(m, 'uno')
    conCarrilesDeVerdad(m, a)
    tarea(a, 'T1')
    tarea(a, 'T2')
    const carrilDe = (id: string) =>
      /^CARRIL=(.*)$/m.exec(
        leer(join(a.datos, 'worktrees', id, '.env.carril')),
      )?.[1]
    const extra = {
      CLAUDE_FALSO_MODO: 'limite-evento',
      CLAUDE_FALSO_RESETS: String(ahora() + 3600),
      CLAUDE_FALSO_DUERME: '4',
    }
    lanzarGuion(a, extra, 'correr', 'T1')
    expect(await esperar(() => carrilDe('T1') === 'a')).toBe(true)
    lanzarGuion(a, extra, 'correr', 'T2')
    expect(await esperar(() => carrilDe('T2') === 'b')).toBe(true)
    expect(
      await esperar(() =>
        ['T1', 'T2'].every(
          (id) => estado(a, id) === 'por_retomar' && carrilDe(id) === undefined,
        ),
      ),
    ).toBe(true)

    const prompt = join(m.raiz, 'prompt.md')
    const volver = (id: string) => {
      writeFileSync(estadoDeLaMaquina(m!, 'pausa-hasta'), `${ahora() - 60}\n`)
      writeFileSync(join(a.datos, 'estado', id, 'previo'), 'por_retomar\n')
      orq(a, { CLAUDE_FALSO_PROMPT: prompt }, 'correr', id)
      expect(estado(a, id), logDe(a)).toBe('trabada')
      return leer(prompt)
    }
    // T2 vuelve primero, con la «a» libre: igual toma la suya.
    const deT2 = volver('T2')
    expect(estado(a, 'T2', 'carril')).toBe('b')
    expect(deT2).toContain('Sigue donde quedaste')
    expect(deT2).toContain('SUPABASE_PROJECT_ID=cli-ip-crm-b')
    expect(deT2).toContain('SUPABASE_DB_PORT=54542')
    expect(deT2).not.toContain('La letra cambió')

    // Otro worktree se quedó con la «a» de T1.
    const ajeno = join(m.raiz, 'ajeno')
    execFileSync('git', ['worktree', 'add', '-q', '-b', 'ajeno', ajeno], {
      cwd: a.ruta,
      stdio: 'pipe',
    })
    writeFileSync(join(ajeno, '.env.carril'), 'CARRIL=a\n')
    const deT1 = volver('T1')
    expect(estado(a, 'T1', 'carril')).toBe('b')
    expect(deT1).toContain('SUPABASE_PROJECT_ID=cli-ip-crm-b')
    expect(deT1).toContain('La letra cambió: esta tarea tuvo el carril a.')
  },
  TIEMPO,
)
