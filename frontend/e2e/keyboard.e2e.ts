import { expect, type Locator } from '@playwright/test'
import { withSample } from './data'
import { test } from './fixtures'

const sample = withSample(test)

const outline = (element: Locator) =>
  element.evaluate((found) => {
    const style = getComputedStyle(found)
    return style.outlineStyle === 'none' ? 0 : parseFloat(style.outlineWidth)
  })

test('a photo is opened, stepped through and closed with the keyboard', async ({ visitor }) => {
  await visitor.goto(`/gallery/${sample().visit}`)
  const photo = visitor.getByRole('button', { name: 'Photo 1 of Little Sallie' })
  // Reached with Tab, so that the browser shows where the keyboard is
  await expect(photo).toBeVisible()
  for (let presses = 0; presses < 30; presses++) {
    if (await photo.evaluate((element) => element === document.activeElement)) break
    await visitor.keyboard.press('Tab')
  }
  await expect(photo).toBeFocused()
  expect(await outline(photo)).toBeGreaterThan(0)

  await visitor.keyboard.press('Enter')
  const viewer = visitor.getByRole('dialog')
  await expect(viewer.getByRole('button', { name: 'Close' })).toBeFocused()
  // Focus stays in the viewer
  for (let presses = 0; presses < 6; presses++) {
    await visitor.keyboard.press('Tab')
    await expect(viewer.locator(':focus')).toHaveCount(1)
  }
  await visitor.keyboard.press('ArrowRight')
  await expect(viewer.getByText('2 of 2')).toBeVisible()
  await visitor.keyboard.press('Escape')
  await expect(viewer).toBeHidden()
  await expect(photo).toBeFocused()
})

test('every dot on a visit map has a name', async ({ visitor }) => {
  await visitor.setViewportSize({ width: 1280, height: 800 })
  await visitor.goto(`/gallery/${sample().visit}`)
  const map = visitor.getByRole('group', { name: 'Location of Little Sallie' })
  await expect(
    map.getByRole('img', { name: 'Where taken: Photo 1 of Little Sallie' }),
  ).toBeVisible()
  await expect(map.locator('path.leaflet-interactive:not([aria-label])')).toHaveCount(0)
})

test('the owner menu works with the keyboard', async ({ owner }) => {
  await owner.goto('/')
  const manage = owner.getByRole('button', { name: 'Manage' })
  await manage.focus()
  await owner.keyboard.press('Enter')
  await expect(owner.getByRole('menuitem', { name: 'Manage trolls' })).toBeFocused()
  await owner.keyboard.press('ArrowDown')
  await expect(owner.getByRole('menuitem', { name: 'My map' })).toBeFocused()
  await owner.keyboard.press('Escape')
  await expect(manage).toBeFocused()
})

test('each page names the browser tab', async ({ visitor }) => {
  await visitor.goto('/')
  await expect(visitor).toHaveTitle('Troll visits · Troll Explorer')
  await visitor.getByRole('link', { name: 'Little Sallie' }).click()
  await expect(visitor).toHaveTitle('Little Sallie · Troll Explorer')
  await visitor.getByRole('link', { name: 'Map', exact: true }).click()
  await expect(visitor).toHaveTitle('Troll map · Troll Explorer')
})
