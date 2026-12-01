import { type Browser, expect, type Page } from '@playwright/test'
import { signIn, type test as Test } from './fixtures'

export const ALBUM = {
  sallie: 'e2ealbum00000001',
  pete: 'e2ealbum00000002',
  mother: 'e2ealbum00000003',
  daddy: 'e2ealbum00000004',
}
export const PHOTO = (n: number) => `e2easset0000000${n}`
export const FOLDER = 'e2efolder0000001'
export const SITE = 'http://localhost:4601/troll-explorer/'

interface Saved {
  id: number
  visits: { id: string }[]
}

/** The signed-in owner's own requests, made as the application's pages make them. */
export async function ownerApi(page: Page) {
  const account = (await (await page.request.get('/api/me')).json()) as { csrf_token: string }
  return async (method: string, path: string, data?: unknown) => {
    const response = await page.request.fetch(path, {
      method,
      data,
      headers: { 'X-CSRF-Token': account.csrf_token },
    })
    expect(response.ok(), `${method} ${path}: ${response.status()}`).toBe(true)
    return response
  }
}

/** Remove every visit and troll, so that each file of tests starts from nothing. */
export async function clear(page: Page) {
  const api = await ownerApi(page)
  const list = (await (await api('GET', '/api/visits')).json()) as { visits: { id: string }[] }
  for (const visit of list.visits) await api('DELETE', `/api/visits/${visit.id}`)
  const trolls = (await (await api('GET', '/api/trolls')).json()) as { id: number }[]
  for (const troll of trolls) await api('DELETE', `/api/trolls/${troll.id}`)
}

/**
 * One troll of each kind: published with everything filled in, a draft, and one not yet
 * visited. Returns where each is.
 */
export async function sampleTrolls(page: Page) {
  await clear(page)
  const api = await ownerApi(page)
  const add = async (album: string, name: string, latitude: number, more: object = {}) => {
    const response = await api('POST', '/api/trolls/with-visit', {
      album_id: album,
      name,
      latitude,
      longitude: 12.5683,
      visit_date: '2026-05-01',
      photo_ids: [PHOTO(1), PHOTO(2)],
      ...more,
    })
    return (await response.json()) as Saved
  }
  const published = await add(ALBUM.sallie, 'Little Sallie', 55.6761, {
    country: 'Denmark',
    region: 'Copenhagen',
    year_built: 2019,
    status: 'active',
    official_url: 'https://example.com/sallie',
    description: 'A troll who waits by the water.',
    title: 'A spring walk',
    story:
      'We found her **behind the reeds**. [Her page](https://example.com/story)\n\n- Cold\n- Bright',
  })
  const visit = published.visits[0].id
  await api('PUT', `/api/visits/${visit}/photos`, {
    photos: [
      { asset_id: PHOTO(1), caption: 'From the path' },
      { asset_id: PHOTO(2), caption: null },
    ],
  })
  await api('POST', `/api/visits/${visit}/publish`)
  const draft = await add(ALBUM.pete, 'Big Pete', 56.2)
  const unvisited = await add(ALBUM.mother, 'Mother Strong Tail', 57.1)
  await api('DELETE', `/api/visits/${unvisited.visits[0].id}`)
  return {
    troll: published.id,
    visit,
    draftTroll: draft.id,
    draftVisit: draft.visits[0].id,
    unvisited: unvisited.id,
  }
}

export type Sample = Awaited<ReturnType<typeof sampleTrolls>>

/** Gives a file of tests the sample trolls, and the static site made from them. */
export function withSample(test: typeof Test) {
  let sample: Sample
  const asOwner = async (browser: Browser, work: (page: Page) => Promise<void>) => {
    const context = await browser.newContext()
    const page = await context.newPage()
    await signIn(page)
    await work(page)
    await context.close()
  }
  test.beforeAll(({ browser }) =>
    asOwner(browser, async (page) => {
      sample = await sampleTrolls(page)
      expect((await page.request.post('/__test__/export')).status()).toBe(204)
    }),
  )
  test.afterAll(({ browser }) => asOwner(browser, clear))
  return () => sample
}
