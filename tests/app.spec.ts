import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const storageKey = 'legend-manager:/legend-manager/'
const privateSeed = process.env.PRIVATE_SEED_PATH
const search = (page: Page, value: string) => page.getByRole('textbox', { name: '레전드 또는 재료 검색' }).fill(value)
const card = (page: Page, name: string) => page.getByRole('article', { name, exact: true })
const snapshot = async (page: Page) => page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? 'null'), storageKey)
async function selectJSON(page: Page, text: string) {
  await page.getByLabel('가져올 JSON 파일').setInputFiles({
    name: '입력.json', mimeType: 'application/json', buffer: Buffer.from(text),
  })
}

test('public dataset, private seed, and conflict decisions', async ({ page }) => {
  test.skip(!privateSeed, 'PRIVATE_SEED_PATH is required for the private workbook test')
  await page.goto('./')
  await expect(page.getByRole('article')).toHaveCount(71)
  await search(page, '오승환')
  await expect(card(page, '오승환')).toHaveCount(1)
  await expect(card(page, '오승환').locator('button[aria-pressed=false]')).toHaveCount(8)
  await page.getByRole('link', { name: '설정' }).click()
  page.once('dialog', dialog => dialog.accept())
  const file = await readFile(privateSeed!, 'utf8')
  const seed = JSON.parse(file)
  await selectJSON(page, file)
  await expect(page.getByRole('status').filter({ hasText: '개인 초기 상태를 가져왔습니다.' })).toBeVisible()
  const saved = await snapshot(page)
  let completed: {name: string, count: number} | undefined
  for (const item of saved.legends) {
    const state = seed.states[item.id]
    expect(item.acquired).toBe(state?.acquired ?? false)
    for (const material of item.materials) expect(material.owned).toBe(state?.owned[material.id] ?? false)
    if (item.acquired && item.materials.some((material: { owned: boolean }) => material.owned)) {
      completed = { name: item.name, count: item.materials.filter((material: { owned: boolean }) => material.owned).length }
    }
  }
  await page.getByRole('link', { name: '재료 현황판' }).click()
  expect(completed).toBeDefined()
  const { name, count } = completed!
  await search(page, name)
  const item = card(page, name)
  await expect(item.getByText('획득 완료')).toBeVisible()
  await expect(item.getByText(count + '/8')).toBeVisible()
  await item.getByRole('button', { name: name + ' 편집' }).click()
  await page.getByRole('dialog').getByLabel('획득 완료').uncheck()
  await page.getByRole('button', { name: '저장', exact: true }).click()
  await expect(item.getByText(count + '/8')).toBeVisible()
  await expect(item.getByText('획득 완료')).toHaveCount(0)
})

test('state independence, filtering, persistence, and cross-tab refresh', async ({ page, context }) => {
  await page.goto('./')
  await search(page, '김기태S')
  const item = card(page, '김기태S')
  await expect(item.getByText('스카우트 가능')).toBeVisible()
  const material = item.getByRole('button', { name: /91 조규제/ })
  await material.click()
  await expect(material).toHaveAttribute('aria-pressed', 'true')
  await expect(material).toHaveClass(/hist/)
  const before = await snapshot(page)
  expect(before.legends.flatMap((legend: { materials: { owned: boolean }[] }) => legend.materials).filter((material: { owned: boolean }) => material.owned)).toHaveLength(1)
  await page.getByRole('button', { name: 'SSG', exact: true }).click()
  await page.getByLabel('정렬', { exact: true }).selectOption('rate')
  await page.getByLabel('스카우트', { exact: true }).selectOption('yes')
  await page.getByRole('button', { name: '조회 조건 초기화' }).click()
  expect(await snapshot(page)).toEqual(before)
  await page.reload()
  await search(page, '김기태 S')
  await expect(material).toHaveAttribute('aria-pressed', 'true')
  const reopened = await context.newPage()
  await reopened.goto('./')
  await search(reopened, '김기태S')
  await expect(card(reopened, '김기태S').getByRole('button', { name: /91 조규제/ })).toHaveAttribute('aria-pressed', 'true')
  await item.getByRole('button', { name: '김기태S 편집' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('스카우트 가능').uncheck()
  await dialog.locator('summary', { hasText: '91 조규제' }).click()
  await dialog.getByLabel('마일 저격').filter({ visible: true }).selectOption('true')
  await dialog.getByRole('button', { name: '저장', exact: true }).click()
  await expect(item.getByText('스카우트 가능')).toHaveCount(0)
  await expect(material).toHaveAttribute('aria-pressed', 'true')
  await expect(material).toHaveClass(/hist/)
  await expect(card(reopened, '김기태S').getByText('스카우트 가능')).toHaveCount(0)
  const updated = await snapshot(page)
  expect(updated.legends.find((legend: { name: string }) => legend.name === '김기태S').materials[0]).toMatchObject({ hist: true, mileage: true, owned: true })
})

test('add, edit, delete, and stable identifiers', async ({ page }) => {
  await page.goto('./')
  await page.getByRole('button', { name: '레전드 추가' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('레전드 이름').fill('테스트 레전드')
  await dialog.getByLabel('구단', { exact: true }).fill('테스트 구단')
  await dialog.getByRole('button', { name: '재료 추가' }).click()
  await dialog.getByLabel('표시 이름').fill('24 테스트')
  await dialog.getByLabel('카드 구분').selectOption('coach')
  await dialog.getByLabel('재료명').fill('테스트')
  await dialog.getByLabel('연도').fill('24')
  await dialog.getByLabel('재료 보유').check()
  await dialog.getByRole('button', { name: '저장', exact: true }).click()
  await search(page, '테스트 레전드')
  await expect(card(page, '테스트 레전드').getByText('1/1')).toBeVisible()
  const firstId = (await snapshot(page)).legends.at(-1).id
  await card(page, '테스트 레전드').getByRole('button', { name: '테스트 레전드 편집' }).click()
  await dialog.getByLabel('레전드 이름').fill('테스트 레전드 수정')
  await dialog.locator('summary', { hasText: '24 테스트' }).click()
  page.once('dialog', event => event.accept())
  await dialog.getByRole('button', { name: '재료 삭제' }).click()
  await dialog.getByRole('button', { name: '저장', exact: true }).click()
  await expect(card(page, '테스트 레전드 수정').getByText('재료 미등록')).toBeVisible()
  expect((await snapshot(page)).legends.at(-1).id).toBe(firstId)
  await card(page, '테스트 레전드 수정').getByRole('button', { name: '테스트 레전드 수정 편집' }).click()
  page.once('dialog', event => event.accept())
  await dialog.getByRole('button', { name: '레전드 삭제' }).click()
  await expect(page.getByText('검색 결과가 없습니다')).toBeVisible()
})

test('batter totals and ranks plus untouched original pitcher text', async ({ page }) => {
  await page.goto('./#batters')
  await expect(page.locator('tbody tr')).toHaveCount(46)
  const choi = page.getByRole('row').filter({ has: page.getByRole('rowheader', { name: '최정', exact: true }) })
  await expect(choi.getByRole('cell', { name: '432', exact: true })).toBeVisible()
  await expect(choi.getByRole('cell', { name: '433', exact: true })).toBeVisible()
  const park = page.getByRole('row').filter({ has: page.getByRole('rowheader', { name: '박민자', exact: true }) })
  await expect(park.getByRole('cell', { name: '425', exact: true })).toBeVisible()
  await expect(park.getByRole('cell', { name: '428', exact: true })).toBeVisible()
  await choi.getByRole('button', { name: '최정 편집' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel(/^정확/).fill('90')
  await dialog.getByLabel(/^포지션 순위/).fill('7')
  await dialog.getByRole('button', { name: '저장', exact: true }).click()
  await expect(choi.getByRole('cell', { name: '437', exact: true })).toBeVisible()
  await expect(choi.getByRole('cell', { name: '269', exact: true })).toBeVisible()
  const saved = await snapshot(page)
  await page.getByLabel('타자 정렬').selectOption('core')
  expect(await snapshot(page)).toEqual(saved)
  expect(saved.batters.find((row: { original: { name: string } }) => row.original.name === '최정')).toMatchObject({
    original: { contact: 86, total: 432, positionRank: 2, overallRank: 2 }, edited: { contact: 90, positionRank: 7, overallRank: 2 },
  })
  await page.getByRole('link', { name: '투수 티어' }).click()
  await expect(page.getByRole('article')).toHaveCount(7)
  await expect(page.getByText('구대성: 구대성', { exact: true })).toBeVisible()
  const original = '양현종>=김광현>정명원>>>윤학길'
  await expect(page.getByText(original, { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'D 6행 편집' }).click()
  await dialog.getByLabel('선수 및 관계').fill('양현종  >=  김광현')
  await dialog.getByLabel('표시 순서').fill('1')
  await dialog.getByRole('button', { name: '저장', exact: true }).click()
  const rows = (await snapshot(page)).pitchers
  expect(rows.find((row: { original: { tier: string } }) => row.original.tier === 'D')).toMatchObject({
    original: { relation: original, order: 6 }, edited: { relation: '양현종  >=  김광현', order: 1 },
  })
})

test('backup round trip, invalid import, and reset', async ({ page }) => {
  await page.goto('./')
  await search(page, '홍성흔')
  await card(page, '홍성흔').getByRole('button', { name: '04 박경완', exact: true }).click()
  await page.getByRole('checkbox', { name: '획득 완료 숨기기' }).check()
  const before = await snapshot(page)
  await page.getByRole('link', { name: '설정' }).click()
  const gettingFile = page.waitForEvent('download')
  await page.getByRole('button', { name: 'JSON 백업 내보내기' }).click()
  const downloaded = await gettingFile
  const text = await readFile((await downloaded.path())!, 'utf8')
  expect(JSON.parse(text)).toEqual(before)
  await selectJSON(page, '{')
  await expect(page.getByRole('alert')).toContainText('JSON 파일을 읽을 수 없습니다.')
  expect(await snapshot(page)).toEqual(before)
  await selectJSON(page, JSON.stringify({ ...before, schemaVersion: 99 }))
  await expect(page.getByRole('alert')).toContainText('지원하는 JSON 형식')
  expect(await snapshot(page)).toEqual(before)
  page.once('dialog', dialog => dialog.accept())
  await page.getByRole('button', { name: '전체 초기화' }).click()
  expect(await snapshot(page)).not.toEqual(before)
  page.once('dialog', dialog => dialog.accept())
  await selectJSON(page, text)
  await expect(page.getByRole('status').filter({ hasText: '백업을 복원했습니다.' })).toBeVisible()
  expect(await snapshot(page)).toEqual(before)
})

test('project path manifest, offline reload and edit, mobile layout, and service-worker update', async ({ page, context, request }) => {
  const initial = await page.goto('./')
  const origin = new URL(page.url()).origin
  expect(initial?.status()).toBe(200)
  await expect(page.getByRole('heading', { name: '재료 현황판' })).toBeVisible()
  const manifest = await (await request.get('./manifest.webmanifest')).json()
  expect(manifest).toMatchObject({ display: 'standalone', scope: './', start_url: './' })
  expect(manifest.icons).toHaveLength(3)
  for (const { src } of manifest.icons) expect((await request.get('./' + src)).ok()).toBe(true)
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true))
  await page.reload()
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true)
  const devtools = await context.newCDPSession(page)
  const { installabilityErrors } = await devtools.send('Page.getInstallabilityErrors')
  expect(installabilityErrors.filter(error => error.errorId !== 'in-incognito')).toEqual([])

  await page.setViewportSize({ width: 390, height: 844 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await context.setOffline(true)
  await page.reload()
  await search(page, '홍성흔')
  await card(page, '홍성흔').getByRole('button', { name: '04 박경완', exact: true }).click()
  await expect(card(page, '홍성흔').getByText('1/8')).toBeVisible()
  await page.reload()
  await search(page, '홍성흔')
  await expect(card(page, '홍성흔').getByText('1/8')).toBeVisible()
  const before = await snapshot(page)
  await context.setOffline(false)
  expect((await request.post(origin + '/__test-release')).ok()).toBe(true)
  await page.waitForTimeout(1100)
  await page.evaluate(async () => { const registration = await navigator.serviceWorker.ready; await registration.update() })
  await expect(page.getByRole('button', { name: '업데이트', exact: true })).toBeVisible()
  await page.getByRole('button', { name: '업데이트', exact: true }).click()
  await expect(page.getByRole('button', { name: '업데이트', exact: true })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: '재료 현황판' })).toBeVisible()
  expect(await snapshot(page)).toEqual(before)
  await context.setOffline(true)
  const offline = await page.reload()
  expect(await offline?.text()).toContain('test release')
  await search(page, '홍성흔')
  await expect(card(page, '홍성흔').getByText('1/8')).toBeVisible()
})

test('failed storage writes keep the last saved state', async ({ page }) => {
  await page.goto('./')
  await search(page, '홍성흔')
  const owned = card(page, '홍성흔').getByRole('button', { name: '04 박경완', exact: true })
  await owned.click()
  const before = await snapshot(page)
  await page.evaluate(() => {
    Storage.prototype.setItem = () => { throw new DOMException('test quota', 'QuotaExceededError') }
  })
  await owned.click()
  await expect(page.getByRole('alert')).toContainText('브라우저에 저장하지 못했습니다.')
  await expect(owned).toHaveAttribute('aria-pressed', 'true')
  expect(await snapshot(page)).toEqual(before)
})

test('data survives closing and restarting a persistent browser profile', async ({ playwright }, info) => {
  const profile = info.outputPath('browser-profile')
  const launch = info.project.use.launchOptions
  const url = info.project.use.baseURL!
  let context = await playwright.chromium.launchPersistentContext(profile, launch)
  try {
    const page = context.pages()[0]
    await page.goto(url)
    await search(page, '홍성흔')
    await card(page, '홍성흔').getByRole('button', { name: '04 박경완', exact: true }).click()
    await context.close()
    context = await playwright.chromium.launchPersistentContext(profile, launch)
    const restarted = context.pages()[0]
    await restarted.goto(url)
    await search(restarted, '홍성흔')
    await expect(card(restarted, '홍성흔').getByText('1/8')).toBeVisible()
  } finally {
    await context.close()
  }
})
