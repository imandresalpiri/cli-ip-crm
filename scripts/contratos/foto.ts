// `pnpm contrato:foto`: escribe `contratos/web-base.sql`, la foto del esquema con la que cli-ip-web levanta la base de sus carriles y de su
// CI. Se corre tras `pnpm db:reset`, en un carril o en el CI. Sin cambios de esquema no deja diff.
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  ARCHIVO_DE_LA_FOTO,
  baseDelCarril,
  correrComando,
  exigirBaseAlDia,
  fotoDe,
} from './foto-base'

void correrComando('foto', (raiz) => {
  const base = baseDelCarril(raiz)
  exigirBaseAlDia(base)
  const foto = fotoDe(base)
  writeFileSync(join(raiz, ARCHIVO_DE_LA_FOTO), foto)
  return Promise.resolve(
    `✓ ${ARCHIVO_DE_LA_FOTO}: ${String(foto.split('\n').length)} líneas, ${(foto.length / 1e6).toFixed(1)} MB`,
  )
}).then((codigo) => {
  process.exitCode = codigo
})
