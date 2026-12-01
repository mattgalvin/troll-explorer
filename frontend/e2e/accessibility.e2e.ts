import AxeBuilder from '@axe-core/playwright'
import { expect, type Locator, type Page } from '@playwright/test'
import { ALBUM, withSample } from './data'
import { test } from './fixtures'
import { APPLICATION_PAGES, type Case, OWNER_PAGES, SITE_PAGES } from './pages'

const RULES = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']

const sample = withSample(test)

/** What automated rules find wrong with the page as it now stands. */
async function faults(page: Page) {
  // A dialog or menu part way into view has the wrong colours. It may not have started to
  // fade in yet, so its opacity is checked as well as any animation under way.
  await page.waitForFunction(
    () =>
      document.getAnimations().every((animation) => animation.playState !== 'running') &&
      [...document.querySelectorAll('[role=dialog], [role=menu]')].every(
        (shown) => getComputedStyle(shown).opacity === '1',
      ),
  )
  const result = await new AxeBuilder({ page }).withTags(RULES).analyze()
  // The first few places are enough to find the cause
  return result.violations.flatMap(({ id, impact, nodes }) =>
    nodes
      .slice(0, 4)
      .map((node) => `${id} (${impact}): ${node.target.join(' ')} ${node.any[0]?.message ?? ''}`),
  )
}

/** The contrast between an element's border and the page behind everything. */
const borderContrast = (element: Locator) =>
  element.evaluate((found) => {
    const light = (colour: string) => {
      const [r, g, b] = colour
        .match(/[\d.]+/g)!
        .slice(0, 3)
        .map((part) => {
          const share = Number(part) / 255
          return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4
        })
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    const [low, high] = [
      light(getComputedStyle(found).borderTopColor),
      light(getComputedStyle(document.body).backgroundColor),
    ].sort((a, b) => a - b)
    return (high + 0.05) / (low + 0.05)
  })

const SIZES = {
  desktop: { width: 1280, height: 800 },
  phone: { width: 360, height: 740 },
}

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(colorScheme, () => {
    test.use({ colorScheme })

    // The automated rules do not look at borders
    test('field and checkbox borders stand out from the page', async ({ owner }) => {
      await owner.goto(`/trolls/new/albums/${ALBUM.daddy}`)
      await expect(owner.getByText('0 of 3 photos selected')).toBeVisible()
      const fields = [
        owner.getByLabel('Name'),
        owner.getByLabel('Story'),
        owner.getByRole('combobox').first(),
        owner.getByRole('checkbox').first(),
      ]
      for (const field of fields) {
        await expect.poll(() => borderContrast(field)).toBeGreaterThanOrEqual(3)
      }
    })

    for (const [size, viewport] of Object.entries(SIZES)) {
      for (const { name, open } of [...APPLICATION_PAGES, ...SITE_PAGES] as Case[]) {
        test(`${name}, ${size}`, async ({ visitor }) => {
          await visitor.setViewportSize(viewport)
          await open(visitor, sample())
          expect(await faults(visitor)).toEqual([])
        })
      }
    }

    for (const { name, open } of OWNER_PAGES) {
      test(name, async ({ owner }) => {
        await open(owner, sample())
        expect(await faults(owner)).toEqual([])
      })
    }
  })
}
