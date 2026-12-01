import { expect, test } from '@playwright/test'
import { ownerApi } from '../e2e/data'
import { CAPACITY, fill, median } from './measure'

test('requests at capacity', async ({ page }) => {
  await fill(page, CAPACITY)
  const api = await ownerApi(page)
  const trolls = (await (await api('GET', '/api/trolls')).json()) as { id: number; name: string }[]
  const order = trolls.map((troll) => troll.id).reverse()
  const visit = 'capacityvisit00100'
  const requests: [string, string, unknown?][] = [
    ['GET', '/api/public/visits'],
    ['GET', '/api/public/visits?page=9'],
    ['GET', '/api/public/visits?country=Denmark'],
    ['GET', `/api/public/visits/${visit}`],
    ['GET', '/api/public/map'],
    ['GET', '/api/trolls'],
    ['GET', `/api/trolls/${trolls[100].id}`],
    ['GET', '/api/trolls/used-albums'],
    ['GET', '/api/visits'],
    ['GET', '/api/visits?sort=newest&state=published'],
    ['GET', `/api/visits/${visit}`],
    ['POST', '/api/trolls/duplicate-check', { name: 'Troll', latitude: 55, longitude: 12 }],
    ['PUT', '/api/trolls/order', { troll_ids: order }],
    ['POST', `/api/visits/${visit}/unpublish`],
    ['POST', `/api/visits/${visit}/publish`],
  ]
  for (const [method, path, data] of requests) {
    const times: number[] = []
    let kilobytes = 0
    for (let run = 0; run < 5; run++) {
      const started = performance.now()
      const response = await api(method, path, data)
      kilobytes = Math.round((await response.body()).length / 100) / 10
      times.push(performance.now() - started)
    }
    const milliseconds = Math.round(median(times))
    console.log(
      'RESULT',
      JSON.stringify({ group: 'requests', page: `${method} ${path}`, milliseconds, kilobytes }),
    )
    expect.soft(milliseconds, path).toBeLessThan(1000)
  }
})
