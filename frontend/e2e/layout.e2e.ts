import { expect, type Page } from '@playwright/test'
import { withSample } from './data'
import { test } from './fixtures'
import { APPLICATION_PAGES, OWNER_PAGES, SITE_PAGES } from './pages'

const sample = withSample(test)

/** How far the page itself scrolls sideways. A map or table may scroll within it. */
const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

// 360 px is the narrowest phone the public pages must fit (requirements 7.3)
for (const { name, open } of [...APPLICATION_PAGES, ...SITE_PAGES]) {
  for (const width of [360, 320]) {
    test(`${name} fits ${width} px`, async ({ visitor }) => {
      await visitor.setViewportSize({ width, height: 700 })
      await open(visitor, sample())
      expect(await sideways(visitor)).toBe(0)
    })
  }
}

// A 1280 px window zoomed to 200% lays out as 640 px
for (const { name, open } of OWNER_PAGES) {
  test(`${name} fits a desktop window zoomed to 200%`, async ({ owner }) => {
    await owner.setViewportSize({ width: 640, height: 400 })
    await open(owner, sample())
    expect(await sideways(owner)).toBe(0)
  })
}
