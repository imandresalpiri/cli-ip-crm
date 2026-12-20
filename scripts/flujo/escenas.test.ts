import { spawnSync } from 'node:child_process'
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'

import {
  archivoDe,
  correoDe,
  escenasSinTomar,
  NOMBRE,
  revisarEscenas,
} from './escenas.mjs'

describe('revisarEscenas', () => {
  it('acepta ruta fija o calculada, rol, correo y pasos', () => {
    expect(
      revisarEscenas([
        { nombre: 'inventario', ruta: '/vehiculos' },
        { nombre: 'ficha-2', ruta: () => '/x', rol: 'asesor1' },
        {
          nombre: 'publica',
          ruta: '/compartir/x',
          rol: 'anonimo',
          nueva: true,
        },
        {
          nombre: 'propia',
          ruta: '/leads',
          rol: 'e2e@ejemplo.test',
          pasos: () => {},
        },
      ]),
    ).toEqual([])
  })

  it('pide una lista con algo', () => {
    expect(revisarEscenas([])).toHaveLength(1)
    expect(revisarEscenas(undefined)).toHaveLength(1)
  })

  it('dice qué escena y qué está mal', () => {
    expect(
      revisarEscenas([
        { nombre: 'Mi Pantalla', ruta: '/a' },
        { nombre: 'a', ruta: 'leads' },
        { nombre: 'a', ruta: '/b', rol: 'el jefe', pasos: 'clic' },
      ]),
    ).toEqual([
      expect.stringContaining('«Mi Pantalla»: el nombre'),
      expect.stringContaining('«a»: la ruta'),
      expect.stringContaining('«a»: el nombre está repetido'),
      expect.stringContaining('«a»: el rol'),
      expect.stringContaining('«a»: los pasos'),
    ])
  })
})

describe('nombres', () => {
  it('cada imagen lleva el nombre que acepta capturas.mjs', () => {
    expect(archivoDe('antes', 'ficha-dealer', '390')).toBe(
      'antes-ficha-dealer-390.png',
    )
    expect(NOMBRE.test(archivoDe('despues', 'ficha-dealer', '1280'))).toBe(true)
  })

  it('el rol del seed, un correo tal cual o nadie', () => {
    expect(correoDe()).toBe('owner@importadora.bo')
    expect(correoDe('asesor2')).toBe('asesor2@importadora.bo')
    expect(correoDe('x@ejemplo.test')).toBe('x@ejemplo.test')
    expect(correoDe('anonimo')).toBeNull()
  })

  it('una escena sin su «después» en los dos anchos no está tomada; sin «antes» sí', () => {
    expect(
      escenasSinTomar(
        ['a', 'b', 'c'],
        ['despues-a-1280.png', 'despues-a-390.png', 'despues-b-1280.png'],
      ),
    ).toEqual(['b', 'c'])
  })
})

describe('tomar-capturas.mjs', () => {
  const raiz = mkdtempSync(join(tmpdir(), 'tomar-'))
  afterAll(() => rmSync(raiz, { recursive: true, force: true }))

  it('fuera de un carril se niega y no compila ni toca nada', () => {
    for (const archivo of [
      'scripts/flujo/tomar-capturas.mjs',
      'scripts/flujo/capturas.mjs',
      'scripts/flujo/escenas.mjs',
      'scripts/worktree/solo-carril.sh',
      'scripts/lib/carril.sh',
    ]) {
      mkdirSync(join(raiz, archivo, '..'), { recursive: true })
      copyFileSync(resolve(archivo), join(raiz, archivo))
    }
    spawnSync('git', ['init', '-q', raiz])
    writeFileSync(join(raiz, 'escenas.ts'), 'export default []\n')
    const r = spawnSync(
      process.execPath,
      ['scripts/flujo/tomar-capturas.mjs', 'escenas.ts'],
      {
        cwd: raiz,
        encoding: 'utf8',
        env: { NODE_ENV: 'test', PATH: process.env['PATH'] ?? '' },
      },
    )
    expect(r.status, r.stderr).toBe(64)
    expect(r.stderr).toContain('sólo en un carril')
    expect(r.stdout).toBe('')
  })
})
