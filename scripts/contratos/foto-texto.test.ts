import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { MIGRATIONS_DIR, migrationsDigest } from '../../test/sql-parity/catalog'
import {
  CUBOS_DE_LA_WEB,
  FotoInvalida,
  TABLAS_DE_REFERENCIA,
  armarFoto,
  bloquesDelVolcado,
  datosDeReferencia,
  digestDeLaFoto,
  esquemaDeLaFoto,
  politicaDeLaWeb,
  primerasDiferencias,
  storageDeLaFoto,
  type Cubo,
  type Politica,
} from './foto-texto'

const RAIZ = join(import.meta.dirname, '../..')
const FOTO = readFileSync(join(RAIZ, 'contratos/web-base.sql'), 'utf8')
const REFERENCIA = readFileSync(
  join(MIGRATIONS_DIR, '20261007120001_datos_de_referencia.sql'),
  'utf8',
)

/** Un objeto como lo escribe `pg_dump`. */
const objeto = (
  nombre: string,
  tipo: string,
  cuerpo: string,
  { esquema = 'public', dueno = 'postgres' } = {},
) =>
  `--\n-- Name: ${nombre}; Type: ${tipo}; Schema: ${esquema}; Owner: ${dueno}\n--\n\n${cuerpo}\n\n\n`

const volcado = (...objetos: string[]) =>
  [
    '--\n-- PostgreSQL database dump\n--\n\n\\restrict aB3\n\n-- Dumped by pg_dump version 17.6\n\nSET statement_timeout = 0;\n\n',
    ...objetos,
    '--\n-- PostgreSQL database dump complete\n--\n\n\\unrestrict aB3\n\n',
  ].join('')

const TABLA = objeto('avisos', 'TABLE', 'CREATE TABLE public.avisos (id int);')

const cubo = (id: string, mas: Partial<Cubo> = {}): Cubo => ({
  id,
  name: id,
  public: true,
  file_size_limit: 5,
  allowed_mime_types: ['image/webp', 'image/png'],
  ...mas,
})
const CUBOS = [...CUBOS_DE_LA_WEB, 'catalog-files', 'quote-files'].map((id) =>
  cubo(id),
)
const politica = (mas: Partial<Politica> = {}): Politica => ({
  nombre: 'p',
  restrictiva: false,
  comando: 'SELECT',
  roles: ['authenticated'],
  using: "(bucket_id = 'catalog'::text)",
  check: null,
  ...mas,
})

describe('esquemaDeLaFoto', () => {
  it('deja los objetos en su orden, sin la sesión de pg_dump ni sus metacomandos', () => {
    const texto = esquemaDeLaFoto(
      volcado(
        TABLA,
        objeto('v', 'VIEW', 'CREATE VIEW web.v AS SELECT 1;', {
          esquema: 'web',
        }),
      ),
    )
    expect(texto.indexOf('public.avisos')).toBeLessThan(texto.indexOf('web.v'))
    expect(texto).not.toMatch(/restrict|Dumped|dump complete|statement_timeout/)
  })

  it('quita lo que ya trae la pila: el schema public, sus permisos y lo de supabase_admin', () => {
    const pila = { esquema: '-', dueno: 'pg_database_owner' }
    const texto = esquemaDeLaFoto(
      volcado(
        objeto('public', 'SCHEMA', 'CREATE SCHEMA public;', pila),
        objeto('SCHEMA public', 'ACL', 'GRANT USAGE ON SCHEMA public;', pila),
        objeto('web', 'SCHEMA', 'CREATE SCHEMA web;', { esquema: '-' }),
        objeto(
          'DEFAULT PRIVILEGES FOR TABLES',
          'DEFAULT ACL',
          'ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin GRANT ALL;',
          { dueno: 'supabase_admin' },
        ),
      ),
    )
    expect(texto).toContain('CREATE SCHEMA web;')
    expect(texto).not.toMatch(/SCHEMA public|supabase_admin/)
  })

  it('un SET que pg_dump intercala vale sólo para la transacción', () => {
    const texto = esquemaDeLaFoto(
      volcado(
        objeto(
          'f()',
          'FUNCTION',
          "ALTER FUNCTION public.f() OWNER TO postgres;\n\nSET default_tablespace = '';\n\nSET default_table_access_method = heap;",
        ),
      ),
    )
    expect(texto).toContain("SET LOCAL default_tablespace = '';")
    expect(texto).toContain('SET LOCAL default_table_access_method = heap;')
  })

  it('escribe el TO public que pg_dump calla, y no toca un rol que ya está', () => {
    const pol = (cuerpo: string) =>
      esquemaDeLaFoto(volcado(objeto('avisos p', 'POLICY', cuerpo)))
    expect(
      pol(
        'CREATE POLICY "leer: todos TO nadie" ON public.avisos AS RESTRICTIVE FOR SELECT USING (true);',
      ),
    ).toContain('AS RESTRICTIVE FOR SELECT TO public USING (true);')
    expect(
      pol('CREATE POLICY p ON public.avisos FOR INSERT WITH CHECK (true);'),
    ).toContain('FOR INSERT TO public WITH CHECK (true);')
    const conRol =
      'CREATE POLICY p ON public.avisos TO authenticated USING (true);'
    expect(pol(conRol)).toContain(conRol)
  })

  it('una política que no entiende es un error, no una política sin rol', () => {
    expect(() =>
      esquemaDeLaFoto(
        volcado(objeto('avisos p', 'POLICY', 'CREATE POLICY p ON avisos;')),
      ),
    ).toThrow(/No entiendo la política «avisos p»/)
  })

  it('un texto que no es un volcado de esquema es un error', () => {
    expect(() => bloquesDelVolcado('')).toThrow(FotoInvalida)
  })
})

describe('los triggers que llaman a una dirección fija', () => {
  const funcion = (nombre: string, cuerpo: string, esquema = 'public') =>
    objeto(
      `${nombre}()`,
      'FUNCTION',
      `CREATE FUNCTION ${esquema}.${nombre}() RETURNS trigger AS $$ ${cuerpo} $$;`,
      { esquema },
    )
  const trigger = (nombre: string, llama: string, esquema = 'public') =>
    objeto(
      `avisos ${nombre}`,
      'TRIGGER',
      `CREATE TRIGGER ${nombre} AFTER INSERT ON public.avisos FOR EACH ROW EXECUTE FUNCTION ${esquema}.${llama}();`,
    )
  const texto = esquemaDeLaFoto(
    volcado(
      funcion(
        'empujar',
        `perform "net"."http_post"('https://app.ejemplo.com/x');`,
      ),
      funcion(
        'revalidar',
        'select s into v_url from vault.x; perform net.http_post(v_url);',
      ),
      funcion('anotar', `-- ver 'https://ejemplo.com'\nnull;`),
      TABLA,
      trigger('t_empujar', 'empujar'),
      trigger('t_revalidar', 'revalidar'),
      trigger('t_anotar', 'anotar'),
    ),
  )

  it('quedan apagados; el que lee la suya del vault y el que no llama a nadie, no', () => {
    expect(texto.match(/DISABLE TRIGGER \w+/g)).toEqual([
      'DISABLE TRIGGER t_empujar',
    ])
  })

  it('la función se mira con su esquema: una de web cuenta, y no arrastra a su homónima de public', () => {
    const conWeb = esquemaDeLaFoto(
      volcado(
        funcion(
          'empujar',
          `perform net.http_post('https://app.ejemplo.com/x');`,
          'web',
        ),
        funcion('empujar', 'null;'),
        TABLA,
        trigger('t_web', 'empujar', 'web'),
        trigger('t_public', 'empujar'),
      ),
    )
    expect(conWeb.match(/DISABLE TRIGGER \w+/g)).toEqual([
      'DISABLE TRIGGER t_web',
    ])
  })

  it('volcar la foto ya cargada no repite el apagado', () => {
    expect(esquemaDeLaFoto(texto)).toBe(texto)
  })
})

describe('storageDeLaFoto', () => {
  it('lleva sólo los buckets del sitio', () => {
    const texto = storageDeLaFoto({ cubos: CUBOS, politicas: [] })
    expect([...texto.matchAll(/^ {2}\('([\w-]+)'/gm)].map((m) => m[1])).toEqual(
      CUBOS_DE_LA_WEB,
    )
  })

  it('un límite o unos tipos sin poner son NULL', () => {
    const texto = storageDeLaFoto({
      cubos: CUBOS.map((c) => ({
        ...c,
        file_size_limit: null,
        allowed_mime_types: null,
      })),
      politicas: [],
    })
    expect(texto).toContain("('avatars', 'avatars', true, NULL, NULL)")
  })

  it('si falta un bucket del sitio, lo nombra', () => {
    expect(() =>
      storageDeLaFoto({
        cubos: CUBOS.filter((c) => c.id !== 'office'),
        politicas: [],
      }),
    ).toThrow(/no tiene los buckets que usa el sitio: office/)
  })

  it('catalog no es catalog-files, y una política sin bucket vale para todos', () => {
    const va = (using: string) =>
      politicaDeLaWeb(politica({ using, nombre: 'x' }), CUBOS)
    expect(va("(bucket_id = 'catalog'::text)")).toBe(true)
    expect(va("(bucket_id = 'catalog-files'::text)")).toBe(false)
    expect(va("(bucket_id = ANY (ARRAY['catalog-files'::text]))")).toBe(false)
    expect(
      va("(bucket_id = ANY (ARRAY['catalog-files'::text, 'office'::text]))"),
    ).toBe(true)
    expect(va('(NOT public.caller_is_blocked())')).toBe(true)
  })

  it('escribe la política entera, con su rol', () => {
    const texto = storageDeLaFoto({
      cubos: CUBOS,
      politicas: [
        politica({ nombre: 'leer', roles: ['public'] }),
        politica({
          nombre: '"no bloqueado"',
          restrictiva: true,
          comando: 'ALL',
          roles: ['anon', 'authenticated'],
          using: 'true',
          check: 'false',
        }),
      ],
    })
    expect(texto).toContain(
      "CREATE POLICY leer ON storage.objects FOR SELECT TO public USING ((bucket_id = 'catalog'::text));",
    )
    expect(texto).toContain(
      'CREATE POLICY "no bloqueado" ON storage.objects AS RESTRICTIVE TO anon, authenticated USING (true) WITH CHECK (false);',
    )
  })
})

describe('datosDeReferencia', () => {
  it('son los INSERT de la migración, de sus diez tablas', () => {
    const filas = datosDeReferencia(REFERENCIA)
    expect(filas.startsWith('INSERT INTO public.permissions ')).toBe(true)
    expect(filas).not.toMatch(/^(BEGIN|COMMIT);/m)
  })

  it('una tabla nueva obliga a mirarla antes de publicarla', () => {
    expect(() =>
      datosDeReferencia(
        REFERENCIA.replace(
          '\nCOMMIT;',
          "\nINSERT INTO public.leads (name) VALUES ('x');\n\nCOMMIT;",
        ),
      ),
    ).toThrow(/otras tablas.*public\.leads/)
  })

  it('sin las marcas de la migración falla en vez de publicar una foto sin filas', () => {
    expect(() => datosDeReferencia('INSERT INTO public.roles …')).toThrow(
      FotoInvalida,
    )
  })
})

describe('armarFoto', () => {
  const entrada = {
    volcado: volcado(TABLA),
    storage: { cubos: CUBOS, politicas: [politica()] },
    referencia: REFERENCIA,
    digest: `sha256:${'a'.repeat(64)}`,
  }

  it('la misma entrada da el mismo texto, con su digest', () => {
    const foto = armarFoto(entrada)
    expect(armarFoto(entrada)).toBe(foto)
    expect(digestDeLaFoto(foto)).toBe(entrada.digest)
  })

  it('la clave al azar de \\restrict no la cambia', () => {
    expect(
      armarFoto({
        ...entrada,
        volcado: entrada.volcado.replaceAll('aB3', 'Zz9'),
      }),
    ).toBe(armarFoto(entrada))
  })
})

describe('primerasDiferencias', () => {
  it('dos textos iguales no tienen; si no, dice la línea y los dos lados', () => {
    expect(primerasDiferencias('a\nb', 'a\nb')).toEqual([])
    expect(primerasDiferencias('a\nb\nc', 'a\nx\nc', 1)).toEqual([
      '− 2: b',
      '+ 2: x',
    ])
    expect(primerasDiferencias('a', 'a\nb')).toEqual(['+ 2: b'])
  })
})

describe('contratos/web-base.sql, la foto publicada', () => {
  // Las sentencias de la foto, sin los cuerpos de las funciones ni los comentarios.
  const sentencias = FOTO.replace(/(\$\w*\$)[\s\S]*?\1/g, '$1$1').replace(
    /^--.*$/gm,
    '',
  )

  it('es de las migraciones del disco', () => {
    expect(
      digestDeLaFoto(FOTO),
      'contratos/web-base.sql quedó vieja: corre `pnpm db:reset` y `pnpm contrato:foto`',
    ).toBe(migrationsDigest())
  })

  it('quita los privilegios por defecto antes de crear el primer objeto', () => {
    const primero = FOTO.search(
      /^CREATE (TABLE|VIEW|FUNCTION|SEQUENCE|SCHEMA) /m,
    )
    for (const que of ['TABLES', 'SEQUENCES', 'FUNCTIONS']) {
      const en = FOTO.indexOf(
        `IN SCHEMA public REVOKE ALL ON ${que} FROM anon, authenticated, service_role;`,
      )
      expect(en).toBeGreaterThan(-1)
      expect(en).toBeLessThan(primero)
    }
  })

  it('no le da a anon nada que lea o escriba en public', () => {
    const otorga = [
      ...sentencias.matchAll(
        /^GRANT (.+) ON (?:TABLE )?(public\.\w+) TO (?:anon|PUBLIC);$/gm,
      ),
    ]
    expect(otorga.length).toBeGreaterThan(0)
    expect(
      otorga.filter((m) => /SELECT|INSERT|UPDATE|DELETE|ALL/.test(m[1] ?? '')),
    ).toEqual([])
  })

  it('sólo inserta datos de referencia y buckets', () => {
    expect(
      [...sentencias.matchAll(/^\s*INSERT INTO (\S+)/gm)].map((m) => m[1]),
    ).toEqual([
      'storage.buckets',
      ...TABLAS_DE_REFERENCIA.map((t) => `public.${t}`),
    ])
    expect(sentencias).not.toMatch(/^COPY /m)
  })

  it('los documentos de los vehículos siguen en un bucket privado', () => {
    expect(FOTO).toContain("('vehicle-files', 'vehicle-files', false, ")
  })

  it('no lleva metacomandos, cron, vault, realtime ni triggers sobre auth.users', () => {
    expect(FOTO).not.toMatch(/^\\/m)
    expect(sentencias).not.toMatch(
      /supabase_admin|cron\.(schedule|alter_job)|vault\.create_secret|PUBLICATION/,
    )
    expect(sentencias).not.toMatch(
      /^CREATE (CONSTRAINT )?TRIGGER .* ON auth\./m,
    )
  })

  it('no lleva correos, tokens ni claves', () => {
    expect(FOTO).not.toMatch(/[\w.%+-]+@[\w-]+\.[a-z]{2,}/i)
    expect(FOTO).not.toMatch(
      /eyJ[\w-]{10,}|sb_secret_|sk_(live|test)_|PRIVATE KEY/,
    )
  })

  it('el push, que va a una dirección fija de producción, queda apagado', () => {
    expect(FOTO).toContain(
      'ALTER TABLE public.notifications DISABLE TRIGGER my_notifications;',
    )
  })
})
