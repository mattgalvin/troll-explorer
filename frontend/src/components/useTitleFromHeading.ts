import { type RefObject, useEffect } from 'react'

const SITE = 'Troll Explorer'

/** Names the browser's tab and history entry after the page's main heading. */
export function useTitleFromHeading(page: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const element = page.current
    if (!element) return
    const name = () => {
      const heading = element.querySelector('h1')?.textContent
      document.title = heading ? `${heading} · ${SITE}` : SITE
    }
    name()
    // The heading often arrives after the page, once its data has loaded
    const observer = new MutationObserver(name)
    observer.observe(element, { childList: true, subtree: true, characterData: true })
    return () => observer.disconnect()
  }, [page])
}
