import { expect, type Page, test } from '@playwright/test'
import { SITE_BASE } from './site'
import { CAPACITY, fill, timed, TODAY } from './measure'

const LIMIT_SECONDS = 2.5 // requirements 7.2, for public pages on 4G

const listed = (page: Page) =>
  expect(page.getByRole('link', { name: /^Troll 001 / }).first()).toBeVisible({ timeout: 60_000 })

/** The public pages, usable once their text is shown. */
const publicPages = (root: string, visit: string) => ({
  gallery: async (page: Page) => {
    await page.goto(root)
    await listed(page)
  },
  visit: async (page: Page) => {
    await page.goto(`${root}gallery/${visit}`)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 60_000 })
    await expect(page.getByRole('button', { name: /^Photo 1 of / })).toBeAttached()
  },
  map: async (page: Page) => {
    await page.goto(`${root}gallery/map`)
    await expect(page.getByRole('list', { name: 'Trolls' })).toBeVisible({ timeout: 60_000 })
    await expect(page.locator('.leaflet-marker-icon').first()).toBeVisible()
  },
})

for (const [size, name] of [
  [TODAY, 'today'],
  [CAPACITY, 'capacity'],
] as const) {
  test(`public pages on 4G, ${name}`, async ({ browser, page }) => {
    await fill(page, size)
    expect((await page.request.post('/__test__/export')).status()).toBe(204)
    for (const [where, root] of [
      ['site', SITE_BASE],
      ['application', '/'],
    ]) {
      // The site is measured at today's size only (plan 0005)
      if (where === 'site' && name === 'capacity') continue
      for (const [what, open] of Object.entries(publicPages(root, 'capacityvisit00000'))) {
        const result = await timed(browser, { open, slow: true })
        console.log(
          'RESULT',
          JSON.stringify({ group: `4G ${name}`, page: `${where} ${what}`, ...result }),
        )
        // The static site is what visitors on a phone connection reach
        if (where === 'site') expect.soft(result.seconds, what).toBeLessThanOrEqual(LIMIT_SECONDS)
      }
    }
  })
}

test('every page that shows every troll, at capacity', async ({ browser, page }) => {
  await fill(page, CAPACITY)
  const everything = {
    ...publicPages('/', 'capacityvisit00000'),
    'manage trolls': async (p: Page) => {
      await p.goto('/trolls')
      await expect(p.getByRole('button', { name: /^Move / })).toHaveCount(200, { timeout: 60_000 })
    },
    'my map': async (p: Page) => {
      await p.goto('/map')
      await expect(p.getByRole('list', { name: 'Trolls' }).getByRole('listitem')).toHaveCount(200, {
        timeout: 60_000,
      })
    },
    visits: async (p: Page) => {
      await p.goto('/visits')
      await expect(p.getByRole('row')).toHaveCount(201, { timeout: 60_000 })
    },
    troll: async (p: Page) => {
      await p.goto('/')
      await p.goto('/trolls')
      await p.getByRole('link', { name: /^Troll 001 / }).click()
      await expect(p.getByRole('button', { name: 'Unpublish' })).toBeVisible({ timeout: 60_000 })
    },
  }
  for (const [what, open] of Object.entries(everything)) {
    const result = await timed(browser, { open, owner: true })
    console.log('RESULT', JSON.stringify({ group: 'no throttle, capacity', page: what, ...result }))
  }
})

test('reordering 200 trolls', async ({ page }) => {
  await fill(page, CAPACITY)
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/trolls')
  const handles = page.getByRole('button', { name: /^Move / })
  await expect(handles).toHaveCount(200)
  const from = (await handles.nth(1).boundingBox())!
  // The longest gaps between frames while a row is dragged down the screen and back
  await page.evaluate(() => {
    const gaps: number[] = []
    let last = performance.now()
    const frame = (now: number) => {
      gaps.push(now - last)
      last = now
      requestAnimationFrame(frame)
    }
    requestAnimationFrame(frame)
    ;(window as unknown as { gaps: number[] }).gaps = gaps
  })
  const x = from.x + from.width / 2
  await page.mouse.move(x, from.y + from.height / 2)
  await page.mouse.down()
  await page.evaluate(() => (window as unknown as { gaps: number[] }).gaps.splice(0))
  await page.mouse.move(x, 700, { steps: 60 })
  await page.mouse.move(x, 500, { steps: 40 })
  const gaps = await page.evaluate(() =>
    [...(window as unknown as { gaps: number[] }).gaps].sort((a, b) => a - b),
  )
  const started = Date.now()
  await page.mouse.up()
  await expect(page.getByRole('status').filter({ hasText: 'Order saved' })).toBeVisible()
  console.log(
    'RESULT',
    JSON.stringify({
      group: 'drag, capacity',
      page: 'manage trolls',
      frames: gaps.length,
      middleFrameMs: Math.round(gaps[Math.floor(gaps.length / 2)]),
      slowestTenthMs: Math.round(gaps[Math.floor(gaps.length * 0.9)]),
      worstFrameMs: Math.round(gaps[gaps.length - 1]),
      saveSeconds: (Date.now() - started) / 1000,
    }),
  )
})
