import { expect, type Page } from '@playwright/test'
import { clear, SITE } from './data'
import { expectDrawn, test } from './fixtures'

// A draft is added, published and withdrawn. Each test starts where the one before ended.
test.describe.configure({ mode: 'serial' })

const NAME = 'Little Sallie'
const STORY = 'We found her behind the reeds.'

let trollPage = ''
let visitId = ''
let photoAddresses: string[] = []

/** The addresses of the visit's photos, as the public pages ask for them. */
async function photos(page: Page) {
  const response = await page.request.get(`/api/public/visits/${visitId}`)
  const visit = (await response.json()) as { photos: { id: string }[] }
  return visit.photos.map((photo) => `/api/public/images/${photo.id}/640`)
}

test('the owner adds a troll from an album and saves a draft', async ({ owner }) => {
  await clear(owner)
  await owner.goto('/trolls/new')
  await owner.getByRole('link', { name: NAME }).click()

  await expect(owner.getByLabel('Name')).toHaveValue(NAME)
  await expect(owner.getByText('0 of 3 photos selected')).toBeVisible()
  const include = owner.getByRole('checkbox', { name: /^Include / })
  await include.nth(0).check()
  await include.nth(1).check()
  await expect(owner.getByText('2 of 3 photos selected')).toBeVisible()
  await owner.getByLabel('Story').fill(STORY)
  await owner.getByRole('button', { name: 'Save troll and draft visit' }).click()

  await expect(owner.getByRole('heading', { level: 1, name: NAME })).toBeVisible()
  await expect(owner.getByText('Draft', { exact: true })).toBeVisible()
  trollPage = new URL(owner.url()).pathname

  const preview = await owner.getByRole('link', { name: 'Preview' }).getAttribute('href')
  visitId = preview!.split('/')[2]
})

test('a signed-out visitor cannot see the draft or its photos', async ({ owner, visitor }) => {
  const detail = await owner.request.get(`/api/visits/${visitId}/preview`)
  const preview = (await detail.json()) as {
    visit: { photos: { id: string }[] }
    assets: Record<string, string>
  }
  photoAddresses = preview.visit.photos.map((photo) => `/api/public/images/${photo.id}/640`)

  await visitor.goto('/')
  await expect(visitor.getByText('No visits published yet.')).toBeVisible()
  await visitor.goto(`/gallery/${visitId}`)
  await expect(visitor.getByText('Visit not found')).toBeVisible()
  for (const address of [
    ...photoAddresses,
    `/api/lightroom/assets/${Object.values(preview.assets)[0]}/640`,
    `/api/visits/${visitId}`,
  ]) {
    expect((await visitor.request.get(address)).ok(), address).toBe(false)
  }
  // An owner page leads a visitor back to the gallery
  await visitor.goto(trollPage)
  await expect(visitor.getByRole('heading', { name: 'Troll visits' })).toBeVisible()
})

test('once published, visitors see it in the gallery, visit page, viewer and map', async ({
  owner,
  visitor,
}) => {
  await owner.goto(trollPage)
  await owner.getByRole('button', { name: 'Publish', exact: true }).click()
  await owner.getByRole('button', { name: 'Yes, publish' }).click()
  await expect(owner.getByText('Published', { exact: true })).toBeVisible()
  expect(await photos(visitor)).toEqual(photoAddresses)

  await visitor.goto('/')
  await expectDrawn(visitor, `Cover photo of ${NAME}`)
  await visitor.getByRole('link', { name: NAME }).click()
  await expect(visitor.getByRole('heading', { level: 1, name: NAME })).toBeVisible()
  await expect(visitor.getByText(STORY)).toBeVisible()
  await expectDrawn(visitor, `Photo 1 of ${NAME}`)

  await visitor.getByRole('button', { name: `Photo 1 of ${NAME}` }).click()
  const viewer = visitor.getByRole('dialog')
  await expect(viewer.getByText('1 of 2')).toBeVisible()
  await visitor.keyboard.press('ArrowRight')
  await expect(viewer.getByText('2 of 2')).toBeVisible()
  await viewer.getByRole('button', { name: 'Close' }).click()
  await expect(viewer).toBeHidden()

  await visitor.getByRole('link', { name: 'Map', exact: true }).click()
  await expect(visitor.getByRole('heading', { name: 'Troll map' })).toBeVisible()
  await visitor.getByTitle(`${NAME} (visited)`).click()
  await expectDrawn(visitor, `Cover photo of ${NAME}`)
  await visitor.getByRole('list', { name: 'Trolls' }).getByRole('link', { name: NAME }).click()
  await expect(visitor.getByText(STORY)).toBeVisible()
})

test('the exported static site shows the published visit', async ({ visitor }) => {
  expect((await visitor.request.post('/__test__/export')).status()).toBe(204)

  await visitor.goto(SITE)
  await expectDrawn(visitor, `Cover photo of ${NAME}`)
  await visitor.getByRole('link', { name: NAME }).click()
  await expect(visitor.getByText(STORY)).toBeVisible()
  await expectDrawn(visitor, `Photo 1 of ${NAME}`)
  // Its address works when opened directly
  await visitor.reload()
  await expect(visitor.getByText(STORY)).toBeVisible()
  await visitor.getByRole('button', { name: `Photo 1 of ${NAME}` }).click()
  await expect(visitor.getByRole('dialog').getByText('1 of 2')).toBeVisible()
  await visitor.keyboard.press('Escape')
  await visitor.getByRole('link', { name: 'Map', exact: true }).click()
  await visitor.getByTitle(`${NAME} (visited)`).click()
  await expectDrawn(visitor, `Cover photo of ${NAME}`)
})

test('unpublishing removes it from the application and the next site', async ({
  owner,
  visitor,
}) => {
  await owner.goto(trollPage)
  await owner.getByRole('button', { name: 'Unpublish' }).click()
  await expect(owner.getByText('Draft', { exact: true })).toBeVisible()

  await visitor.goto('/')
  await expect(visitor.getByText('No visits published yet.')).toBeVisible()
  await visitor.goto(`/gallery/${visitId}`)
  await expect(visitor.getByText('Visit not found')).toBeVisible()
  for (const address of photoAddresses) {
    // Asked for afresh: a browser may keep an image it already has for ten minutes
    expect((await visitor.request.get(address)).status(), address).toBe(404)
  }

  expect((await visitor.request.post('/__test__/export')).status()).toBe(204)
  await visitor.goto(SITE)
  await expect(visitor.getByText('No visits published yet.')).toBeVisible()
  await visitor.goto(`${SITE}gallery/${visitId}`)
  await expect(visitor.getByText('Visit not found')).toBeVisible()

  // Leave nothing for the tests that follow, such as the same ones in another browser
  await clear(owner)
})
