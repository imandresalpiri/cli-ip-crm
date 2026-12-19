// @vitest-environment jsdom
import { act } from 'react'
import { createPortal } from 'react-dom'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { toLeadCardVM } from '@/features/leads/lib/lead-card-vm'
import type { LeadSafe } from '@/types/database'
import { LeadListCard } from './lead-list-card'

// El modal real vive en un portal, pero React hace subir sus eventos por el
// árbol de componentes hasta la card: este stub reproduce eso sin el editor.
vi.mock('@/features/leads/components/lead-detail', () => ({
  AddFollowUp: () => (
    <>
      <button type="button" data-testid="inner-button">
        Registrar seguimiento
      </button>
      {createPortal(<input data-testid="modal-input" />, document.body)}
    </>
  ),
}))
vi.mock('@/features/leads/actions', () => ({ addFollowUp: vi.fn() }))
vi.mock('@/features/leads/components/lead-favorite-button', () => ({
  LeadFavoriteButton: () => null,
}))
vi.mock('@/features/leads/components/lead-stage-button', () => ({
  LeadStageButton: () => null,
}))
vi.mock('@/features/leads/components/lead-strikethrough-button', () => ({
  LeadStrikethroughButton: () => null,
}))

const lead = {
  id: 'lead-1',
  full_name: 'Juana Pérez',
  type: 'lead',
  created_by: 'advisor-1',
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
  is_struck_by_me: false,
  is_favorite_by_me: false,
  last_follow_up_at: null,
  last_follow_up_summary: null,
  last_follow_up_type: null,
  phone_visible: true,
  primary_phone: '70000000',
} as unknown as LeadSafe

describe('LeadListCard — enlace a la ficha', () => {
  let container: HTMLDivElement
  let root: Root
  const onOpen = vi.fn()

  // jsdom no navega: se corta el default para que no lo intente.
  const stopNavigation = (e: Event) => e.preventDefault()

  beforeEach(() => {
    onOpen.mockClear()
    container = document.createElement('div')
    document.body.appendChild(container)
    document.addEventListener('click', stopNavigation)
    root = createRoot(container)
    const vm = toLeadCardVM(lead, {
      openOpportunities: 0,
      lastQuoteAmountUsd: null,
      creatorName: null,
      tags: [],
      isVisited: false,
      visitedAt: null,
      isLastVisited: false,
      isAdmin: true,
      currentProfileId: 'advisor-1',
      now: new Date('2026-08-28T12:00:00.000Z'),
    })
    act(() => {
      root.render(
        <LeadListCard
          vm={vm}
          onOpen={onOpen}
          onStrikeToggled={vi.fn()}
          onFollowUpAdded={vi.fn()}
        />,
      )
    })
  })

  afterEach(() => {
    act(() => root.unmount())
    document.removeEventListener('click', stopNavigation)
    container.remove()
    document.body.innerHTML = ''
  })

  function click(el: Element, init: MouseEventInit = {}) {
    act(() => {
      el.dispatchEvent(
        new MouseEvent('click', { bubbles: true, cancelable: true, ...init }),
      )
    })
  }

  const link = () => container.querySelector('a')!

  it('el nombre es un enlace a la página del lead', () => {
    expect(link().getAttribute('href')).toBe('/leads/lead-1')
    expect(link().textContent).toBe('Juana Pérez')
  })

  it('avisa al salir en esta pestaña, con la card', () => {
    click(link())
    expect(onOpen).toHaveBeenCalledExactlyOnceWith(
      container.querySelector('[data-lead-id="lead-1"]'),
    )
  })

  it('no avisa al abrir en otra pestaña o ventana', () => {
    click(link(), { ctrlKey: true })
    click(link(), { metaKey: true })
    click(link(), { shiftKey: true })
    expect(onOpen).not.toHaveBeenCalled()
  })

  it('los controles y sus modales quedan fuera del enlace', () => {
    const btn = container.querySelector('[data-testid="inner-button"]')!
    const input = document.querySelector('[data-testid="modal-input"]')!
    click(btn)
    click(input)
    expect(btn.closest('a')).toBeNull()
    expect(onOpen).not.toHaveBeenCalled()
  })
})
