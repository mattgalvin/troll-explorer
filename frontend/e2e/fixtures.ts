import { type BrowserContext, expect, type Page, test as base } from '@playwright/test'

/** Fails a test whose page reaches outside this computer, breaks its policy or crashes. */
export async function watch(context: BrowserContext, problems: string[]) {
  await context.route(
    (url) => url.hostname !== 'localhost',
    (route) => {
      problems.push(`request outside this computer: ${route.request().url()}`)
      return route.abort()
    },
  )
  const follow = (page: Page) => {
    page.on('pageerror', (error) => problems.push(`page error: ${error.message}`))
    page.on('console', (message) => {
      if (message.text().includes('Content Security Policy')) problems.push(message.text())
    })
  }
  context.pages().forEach(follow)
  context.on('page', follow)
}

/** Signs in without loading a page, whose requests the first test step would cut short. */
export async function signIn(page: Page) {
  await page.request.get('/__test__/sign-in', { maxRedirects: 0 })
}

interface Fixtures {
  /** A signed-in browser window */
  owner: Page
  /** A separate browser that has never signed in */
  visitor: Page
}

export const test = base.extend<Fixtures>({
  owner: async ({ browser, contextOptions }, provide) => {
    const context = await browser.newContext(contextOptions)
    const problems: string[] = []
    await watch(context, problems)
    const page = await context.newPage()
    await signIn(page)
    await provide(page)
    await context.close()
    expect(problems).toEqual([])
  },
  visitor: async ({ browser, contextOptions }, provide) => {
    const context = await browser.newContext(contextOptions)
    const problems: string[] = []
    await watch(context, problems)
    await provide(await context.newPage())
    await context.close()
    expect(problems).toEqual([])
  },
})

/** Whether the browser has drawn the picture, rather than only made a place for it. */
export async function expectDrawn(page: Page, name: string) {
  const picture = page.getByRole('img', { name, exact: true })
  await picture.scrollIntoViewIfNeeded()
  await expect
    .poll(() => picture.evaluate((image: HTMLImageElement) => image.naturalWidth))
    .toBeGreaterThan(0)
}
