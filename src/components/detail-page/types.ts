/** Una sección de la columna central de un detalle: su título va en la tira y sobre su contenido. */
export interface DetailSectionItem {
  key: string
  label: string
  icon: React.ReactNode
  content: React.ReactNode
  /**
   * Su contenido se monta (y pide sus datos) recién al acercarse a la vista. Para listas que traen datos por su cuenta: abrir
   * la página no paga lo que nadie ha mirado todavía.
   */
  lazy?: boolean
}
