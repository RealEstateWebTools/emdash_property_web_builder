/**
 * E2E: the injected /valuation page on a site without PWB — `pnpm test:native`.
 * It used to call the PWB client unconditionally and fail with a 500.
 */

import { test, expect } from '@playwright/test'

function testClientIp(): string {
  const part = () => Math.floor(Math.random() * 0xffff).toString(16)
  return `2001:db8::${part()}:${part()}`
}

test('the valuation page renders without PWB', async ({ page }) => {
  const response = await page.goto('/valuation')
  expect(response?.status()).toBe(200)
  await expect(page.locator('h1')).toContainText('Request a Property Valuation')
  await expect(page.locator('form button[type="submit"]')).toBeVisible()
})

// The page submits through the plugin route in-process (not a fetch to the
// site's own URL), and returns to the same localized page.
test('a valuation request submitted from /es/valuation is accepted', async ({ page }) => {
  await page.goto('/es/valuation')
  await page.fill('input[name="name"]', 'Ana Lopez')
  await page.fill('input[name="email"]', 'ana@example.com')
  await page.fill('input[name="address"]', '1 Calle Mayor, Madrid')
  await page.click('form button[type="submit"]')

  await expect(page).toHaveURL(/\/es\/valuation\?sent=1$/)
  await expect(page.locator('.valuation-success')).toBeVisible()
  await expect(page.locator('.valuation-error')).toHaveCount(0)
})

test('hardened valuation API validates email/enums and supports cursor list, status update, and deletion', async ({ page, request }) => {
  const ip = testClientIp()
  const badEmail = await request.post('/_emdash/api/plugins/pwb-valuation/submit', {
    headers: { 'x-pwb-client-ip': ip },
    data: { name: 'Bad Email', email: 'not-an-email', address: '1 High St' },
  })
  expect(badEmail.status()).toBe(422)

  const badEnum = await request.post('/_emdash/api/plugins/pwb-valuation/submit', {
    headers: { 'x-pwb-client-ip': ip },
    data: { name: 'Bad Type', email: 'ok@example.com', address: '1 High St', property_type: 'castle' },
  })
  expect(badEnum.status()).toBe(422)

  const createdRes = await request.post('/_emdash/api/plugins/pwb-valuation/submit', {
    headers: { 'x-pwb-client-ip': ip },
    data: {
      name: 'E2E Owner',
      email: 'owner@example.com',
      address: '9 Harbour Rd, Marbella',
      property_type: 'villa',
      bedrooms: '4',
      condition: 'good',
    },
  })
  expect(createdRes.status()).toBe(200)
  const createdBody = await createdRes.json()
  const id = createdBody.data?.id ?? createdBody.id
  expect(typeof id).toBe('string')

  await page.goto('/_emdash/api/setup/dev-bypass?redirect=/')
  const adminHeaders = { 'X-EmDash-Request': '1' }

  const listRes = await page.request.get('/_emdash/api/plugins/pwb-valuation/list?limit=1', {
    headers: adminHeaders,
  })
  expect(listRes.status()).toBe(200)
  const listData = (await listRes.json()).data
  expect(listData.items).toHaveLength(1)
  expect('nextCursor' in listData).toBe(true)

  const statusRes = await page.request.post('/_emdash/api/plugins/pwb-valuation/status', {
    headers: adminHeaders,
    data: { id, status: 'reviewed' },
  })
  expect(statusRes.status()).toBe(200)
  expect((await statusRes.json()).data.item.status).toBe('reviewed')

  const deleteRes = await page.request.post('/_emdash/api/plugins/pwb-valuation/delete', {
    headers: adminHeaders,
    data: { id },
  })
  expect(deleteRes.status()).toBe(200)
  expect((await deleteRes.json()).data).toMatchObject({ deleted: true, id })

  const deleteAgain = await page.request.post('/_emdash/api/plugins/pwb-valuation/delete', {
    headers: adminHeaders,
    data: { id },
  })
  expect(deleteAgain.status()).toBe(404)
})
