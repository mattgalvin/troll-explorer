import { expect, type Page } from '@playwright/test'
import { ALBUM, FOLDER, type Sample, SITE } from './data'

export interface Case {
  name: string
  /** Opens the page, or the state of a page, and waits until it is shown */
  open: (page: Page, sample: Sample) => Promise<void>
}

const heading = (page: Page, name: string | RegExp) =>
  expect(page.getByRole('heading', { name }).first()).toBeVisible()
const picture = (page: Page) =>
  expect
    .poll(() =>
      page
        .locator('img[src*="/images/"], img[src*="/assets/"]')
        .first()
        .evaluate((image: HTMLImageElement) => image.naturalWidth),
    )
    .toBeGreaterThan(0)

async function visit(page: Page, address: string) {
  await page.goto(address)
  await heading(page, 'Little Sallie')
  await picture(page)
}

async function viewer(page: Page, address: string) {
  await visit(page, address)
  await page.getByRole('button', { name: 'Photo 1 of Little Sallie' }).click()
  await expect(page.getByRole('dialog').getByText('1 of 2')).toBeVisible()
}

/** The troll's map facts, which a narrow screen keeps in sections. */
async function sections(page: Page, address: string) {
  await visit(page, address)
  for (const name of ['Overview', 'Location']) {
    const section = page.getByRole('button', { name, exact: true })
    if (await section.isVisible()) await section.click()
  }
  await expect(page.getByRole('group', { name: 'Location of Little Sallie' })).toBeVisible()
}

async function map(page: Page, address: string) {
  await page.goto(address)
  await expect(page.getByRole('list', { name: 'Trolls' })).toBeVisible()
  await expect(page.getByTitle('Little Sallie (visited)')).toBeVisible()
}

async function popup(page: Page, address: string) {
  await map(page, address)
  await page.getByTitle('Little Sallie (visited)').click()
  await expect(page.getByRole('link', { name: 'Directions' })).toBeVisible()
  await picture(page)
}

/** The public pages, found under the application's address or the static site's. */
function publicPages(where: string, root: string): Case[] {
  return [
    {
      name: `${where} gallery`,
      open: async (page) => {
        await page.goto(root)
        await heading(page, 'Troll visits')
        await picture(page)
      },
    },
    {
      name: `${where} visit`,
      open: (page, sample) => sections(page, `${root}gallery/${sample.visit}`),
    },
    {
      name: `${where} photo viewer`,
      open: (page, sample) => viewer(page, `${root}gallery/${sample.visit}`),
    },
    { name: `${where} map`, open: (page) => map(page, `${root}gallery/map`) },
    { name: `${where} map popup`, open: (page) => popup(page, `${root}gallery/map`) },
    {
      name: `${where} missing visit`,
      open: async (page) => {
        await page.goto(`${root}gallery/nothing`)
        await expect(page.getByText('Visit not found')).toBeVisible()
      },
    },
  ]
}

export const APPLICATION_PAGES = publicPages('application', '/')
export const SITE_PAGES = publicPages('site', SITE)

const owner = (
  name: string,
  address: (sample: Sample) => string,
  shown: (page: Page) => Promise<unknown>,
): Case => ({
  name,
  open: async (page, sample) => {
    await page.goto(address(sample))
    await shown(page)
  },
})
const text = (value: string | RegExp) => (page: Page) =>
  expect(page.getByText(value).first()).toBeVisible()
const button = (name: string | RegExp) => (page: Page) =>
  expect(page.getByRole('button', { name }).first()).toBeVisible()
/** Presses a button and waits for the dialog or menu it opens. */
const pressed = (name: string, role: 'dialog' | 'menu') => async (page: Page) => {
  await page.getByRole('button', { name, exact: true }).click()
  await expect(page.getByRole(role)).toBeVisible()
}

export const OWNER_PAGES: Case[] = [
  owner('manage menu', () => '/', pressed('Manage', 'menu')),
  owner('manage trolls', () => '/trolls', text('Mother Strong Tail')),
  owner('choose album', () => '/trolls/new', text('Thomas Dambo Trolls')),
  owner('folder', () => `/trolls/new/folders/${FOLDER}`, text('Daddy Bird Eye')),
  owner('new troll', () => `/trolls/new/albums/${ALBUM.daddy}`, text('0 of 3 photos selected')),
  {
    name: 'possible duplicate',
    open: async (page) => {
      await page.goto(`/trolls/new/albums/${ALBUM.daddy}`)
      await page.getByLabel('Name').fill('Little Sallie')
      await page
        .getByRole('checkbox', { name: /^Include / })
        .first()
        .check()
      await page.getByRole('button', { name: 'Save troll and draft visit' }).click()
      await expect(page.getByRole('dialog')).toBeVisible()
    },
  },
  {
    name: 'new troll with errors',
    open: async (page) => {
      await page.goto(`/trolls/new/albums/${ALBUM.daddy}`)
      await page.getByLabel('Name').fill('')
      await page.getByRole('button', { name: 'Save troll and draft visit' }).click()
      await expect(page.getByLabel('Name')).toHaveAttribute('aria-invalid', 'true')
    },
  },
  owner('troll', (s) => `/trolls/${s.troll}`, button('Unpublish')),
  owner('draft troll', (s) => `/trolls/${s.draftTroll}`, button('Publish')),
  owner('publish dialog', (s) => `/trolls/${s.draftTroll}`, pressed('Publish', 'dialog')),
  owner('unvisited troll', (s) => `/trolls/${s.unvisited}`, button('Delete troll')),
  owner('delete dialog', (s) => `/trolls/${s.unvisited}`, pressed('Delete troll', 'dialog')),
  {
    name: 'owner photo viewer',
    open: async (page, sample) => {
      await page.goto(`/trolls/${sample.troll}`)
      await page.locator('li button.mantine-focus-auto').first().click()
      await expect(page.getByRole('dialog')).toBeVisible()
    },
  },
  owner('edit troll', (s) => `/trolls/${s.troll}/edit`, button(/Save/)),
  owner('add visit', (s) => `/trolls/${s.unvisited}/visit`, text('Thomas Dambo Trolls')),
  owner(
    'add visit review',
    (s) => `/trolls/${s.unvisited}/visit/albums/${ALBUM.daddy}`,
    text('0 of 3 photos selected'),
  ),
  owner('edit visit', (s) => `/visits/${s.visit}/edit`, button('Delete visit')),
  owner(
    'preview',
    (s) => `/visits/${s.draftVisit}/preview`,
    (p) => heading(p, 'Big Pete'),
  ),
  owner('change album', (s) => `/visits/${s.draftVisit}/album`, text('Thomas Dambo Trolls')),
  owner(
    'confirm album change',
    (s) => `/visits/${s.draftVisit}/album/confirm/${ALBUM.daddy}`,
    (p) => heading(p, /./),
  ),
  owner('my map', () => '/map', text('A tick marks a visited troll')),
  owner('visits', () => '/visits', text('Big Pete')),
  owner('lightroom', () => '/lightroom', text('Thomas Dambo Trolls')),
  owner(
    'lightroom album',
    () => `/lightroom/albums/${ALBUM.sallie}`,
    (p) => heading(p, /./),
  ),
  owner(
    'status',
    () => '/status',
    (p) => heading(p, /./),
  ),
]
