import { TriangleAlert } from 'lucide-react'
import {
  queueNoticeText,
  type QueueSummary,
} from '@/features/configuracion/lib/web-queue'

/** El aviso cuando ningún visitante nuevo va a llegar a una persona. */
export function QueueStatusNotice({ summary }: { summary: QueueSummary }) {
  const text = queueNoticeText(summary)
  if (text == null) {
    return null
  }
  return (
    <p
      role="status"
      data-testid="cola-web-aviso"
      className="m-0 flex items-start gap-2 rounded-xl border border-(--color-rust-ink)/30 bg-(--color-rust-soft) px-3.5 py-2.5 text-[13px] text-(--color-rust-ink)"
    >
      <TriangleAlert size={15} className="mt-0.5 flex-none" />
      <span>{text}</span>
    </p>
  )
}
