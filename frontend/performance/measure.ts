import type { Browser, BrowserContext, Page } from '@playwright/test'
import { signIn } from '../e2e/fixtures'

export const CAPACITY = { trolls: 200, photos: 10 }
/** The owner's collection when this was written: 7 visits and 64 photos. */
export const TODAY = { trolls: 7, photos: 9 }
/** "A typical 4G connection", as agreed in plan 0005. Bytes a second. */
const FOUR_G = {
  offline: false,
  latency: 150,
  downloadThroughput: 9_000_000 / 8,
  uploadThroughput: 1_500_000 / 8,
}

export async function fill(page: Page, size: { trolls: number; photos: number }) {
  await signIn(page)
  const query = `trolls=${size.trolls}&photos=${size.photos}`
  const response = await page.request.post(`/__test__/fill?${query}`)
  if (!response.ok()) throw new Error(`Filling failed: ${response.status()}`)
}

export const median = (values: number[]) =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]

interface Visit {
  /** Resolve once the page's text and layout can be used */
  open: (page: Page) => Promise<void>
  owner?: boolean
  /** On the simulated phone connection */
  slow?: boolean
}

export interface Measured {
  seconds: number
  /** Received before the page could be used, as sent over the connection */
  kilobytes: number
  images: number
}

/** A signed-in session, obtained apart so that the measured browser starts empty. */
async function ownerCookies(browser: Browser) {
  const context = await browser.newContext()
  await signIn(await context.newPage())
  const cookies = await context.cookies()
  await context.close()
  return cookies
}

/** Open a page three times, each in a new browser with nothing kept, and take the middle. */
export async function timed(browser: Browser, { open, owner, slow }: Visit): Promise<Measured> {
  const runs: Measured[] = []
  for (let run = 0; run < 3; run++) {
    // The browser accepts the test certificate itself; see the performance configuration
    const context: BrowserContext = await browser.newContext({ ignoreHTTPSErrors: false })
    const page = await context.newPage()
    if (owner) await context.addCookies(await ownerCookies(browser))
    const session = await context.newCDPSession(page)
    await session.send('Network.enable')
    if (slow) await session.send('Network.emulateNetworkConditions', FOUR_G)
    let bytes = 0
    let images = 0
    session.on('Network.dataReceived', (event) => (bytes += event.encodedDataLength))
    session.on('Network.responseReceived', (event) => {
      if (event.type === 'Image' && !event.response.url.includes('/tiles/')) images++
    })
    const started = Date.now()
    await open(page)
    const seconds = (Date.now() - started) / 1000
    await page.waitForTimeout(1000) // for the count of images the page goes on to ask for
    runs.push({ seconds, kilobytes: Math.round(bytes / 1000), images })
    await context.close()
  }
  const middle = median(runs.map((r) => r.seconds))
  return runs.find((r) => r.seconds === middle)!
}
