const VISIBLES = 4

/**
 * El VIN como se muestra en pantalla. Con el Modo Live encendido quedan a la vista sólo los últimos 4 caracteres y el resto va
 * con un «•» por carácter; uno de 4 o menos se tapa entero. Sin VIN, «—».
 */
export function censurarVin(
  vin: string | null | undefined,
  live: boolean,
): string {
  if (!vin) {
    return '—'
  }
  if (!live) {
    return vin
  }
  const tail = vin.length > VISIBLES ? vin.slice(-VISIBLES) : ''
  return '•'.repeat(vin.length - tail.length) + tail
}
