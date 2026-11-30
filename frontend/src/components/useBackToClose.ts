import { useEffect, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router'

/**
 * Makes Back close something that covers the page, instead of leaving the page. While
 * `open`, the history holds an extra entry for the same address; going back from it closes.
 * The name marks that entry. It must differ between the things on one page, and be the same
 * after a reload.
 */
export function useBackToClose(open: boolean, onClose: () => void, name: string) {
  const location = useLocation()
  const navigate = useNavigate()
  const state = location.state as { covering?: string } | null
  const onEntry = state?.covering === name
  // Where things stand with the extra entry. Refs, because acting twice on one change
  // would go back, or add an entry, once too often.
  const entry = useRef<'none' | 'asked' | 'reached'>('none')
  const started = useRef(false)

  useEffect(() => {
    const first = !started.current
    started.current = true
    if (open) {
      if (onEntry) entry.current = 'reached'
      else if (entry.current === 'reached') {
        entry.current = 'none'
        onClose() // Back was used
      } else if (entry.current === 'none') {
        entry.current = 'asked'
        void navigate(location, { state: { ...state, covering: name } })
      }
    } else if (onEntry && (entry.current === 'reached' || first)) {
      // Closed some other way, or the page was reloaded while open: remove the entry
      entry.current = 'none'
      void navigate(-1)
    } else if (!onEntry) {
      entry.current = 'none'
    }
  }, [open, onEntry, onClose, navigate, location, state, name])
}
