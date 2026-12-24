'use client'

import {
  Archive,
  ArchiveRestore,
  Eye,
  FileText,
  Globe,
  GlobeLock,
  Pencil,
  Trash2,
} from 'lucide-react'
import { DetailMenu, type DetailMenuItem } from '@/components/detail-page'
import type { CardMenuEntry, CardMenuKey } from './menu-entries'

const ICONS: Record<CardMenuKey, React.ReactNode> = {
  quote: <FileText size={14} />,
  'quote-new': <FileText size={14} />,
  'quote-used': <FileText size={14} />,
  ficha: <Eye size={14} />,
  edit: <Pencil size={14} />,
  publish: <Globe size={14} />,
  unpublish: <GlobeLock size={14} />,
  trash: <Trash2 size={14} />,
  archive: <Archive size={14} />,
  unarchive: <ArchiveRestore size={14} />,
}

/**
 * El ☰ de una tarjeta de vehículo: el mismo `DetailMenu` de la ficha, con el panel fuera de la tarjeta (ella recorta lo que
 * sobresale) y por encima del enlace que la cubre. Cada origen dice qué opciones lleva (`buildCardMenuEntries`) y qué hace
 * cada una (`handlers`; las que son enlace no lo necesitan).
 */
export function CardMenu({
  name,
  entries,
  handlers,
}: {
  /** El nombre del vehículo: el botón se llama «Acciones de …». */
  name: string
  entries: CardMenuEntry[]
  handlers: Partial<Record<CardMenuKey, () => void>>
}) {
  const items: DetailMenuItem[] = entries.map((e) => ({
    key: e.key,
    label: e.label,
    icon: ICONS[e.key],
    ...(e.href != null ? { href: e.href } : {}),
    ...(handlers[e.key] != null ? { onSelect: handlers[e.key]! } : {}),
    ...(e.primary ? { primary: true } : {}),
    ...(e.disabledReason != null ? { disabledReason: e.disabledReason } : {}),
    ...(e.tone != null ? { tone: e.tone } : {}),
    ...(e.separatorBefore ? { separatorBefore: true } : {}),
  }))
  return (
    <div className="relative z-10 shrink-0">
      <DetailMenu
        portal
        label={`Acciones de ${name}`}
        items={items}
        triggerClassName="-mr-1.5 -mt-0.5"
      />
    </div>
  )
}
