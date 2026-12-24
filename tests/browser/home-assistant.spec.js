import { test, expect } from '@playwright/test';

const path = 'tests/browser/home-assistant.html';
const address = 'http://ha.fixture.invalid:8123';
const connectionStatus = (page) => page.getByRole('status', { name: '연결 상태', exact: true });
const requestStatus = (page) => page.getByRole('status', { name: '요청 상태', exact: true });
const position = (page) => page.getByRole('slider', { name: '열림 위치', exact: true });
const commandCount = (page) => page.evaluate(() => window.haFixture.commands.length);

async function connect(page) {
  await page.getByLabel('서버 주소', { exact: true }).fill(address);
  await page.getByRole('button', { name: '로그인하고 연결', exact: true }).click();
  await expect(connectionStatus(page)).toHaveText('연결됨');
}

for (const width of [1280, 390]) {
  test(`simulated external observations, unknowns and offline controls at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 1000 });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(path);
    await expect(page.getByText('시뮬레이션 · 실제 Home Assistant나 하드웨어에 연결하지 않습니다.')).toBeVisible();
    await expect(connectionStatus(page)).toHaveText('연결 안 됨');
    expect(await page.evaluate(() => window.haFixture.sessions.length)).toBe(0);
    await connect(page);
    await expect(position(page)).toHaveAttribute('aria-valuenow', '35');
    await expect(page.getByText('정지 상태', { exact: true })).toBeVisible();
    await expect(page.getByRole('slider')).toHaveCount(1);
    await expect(page.getByRole('group', { name: '기기 조절', exact: true })).toBeVisible();
    await expect(page.getByText(/Primary Control|primaryControl|State Controls/)).toHaveCount(0);
    await page.screenshot({ path: testInfo.outputPath(`home-assistant-connected-${width}.png`), fullPage: true });
    await page.getByRole('button', { name: '외부 값 수신', exact: true }).click();
    await expect(position(page)).toHaveAttribute('aria-valuenow', '72');
    expect(await commandCount(page)).toBe(0);
    await page.getByRole('button', { name: '알 수 없는 값', exact: true }).click();
    await expect(position(page)).toHaveCount(0);
    await expect(page.getByText('확인 중', { exact: true })).toHaveCount(2);
    expect(await commandCount(page)).toBe(0);
    await page.evaluate(() => window.haFixture.external(42));
    await expect(position(page)).toHaveAttribute('aria-valuenow', '42');
    await page.getByRole('button', { name: '기기 오프라인', exact: true }).click();
    await expect(position(page)).toHaveAttribute('aria-disabled', 'true');
    await expect(page.getByRole('button', { name: '정지', exact: true })).toBeDisabled();
    await expect(page.getByText('기기가 오프라인이에요. 연결이 복구되면 조작할 수 있어요.')).toBeVisible();
    await position(page).focus();
    await page.keyboard.press('ArrowRight');
    await expect(position(page)).toHaveAttribute('aria-valuenow', '42');
    expect(await commandCount(page)).toBe(0);
    await page.getByLabel('지원하는 기기 2개', { exact: true }).selectOption('fan.bedroom');
    await expect(page.getByRole('slider', { name: '바람 세기' })).toHaveAttribute('aria-valuenow', '45');
    await page.screenshot({ path: testInfo.outputPath(`home-assistant-offline-${width}.png`), fullPage: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect(errors).toEqual([]);
  });
}

test('receipts do not update values; later observation confirms the requested target', async ({ page }) => {
  await page.goto(path);
  await connect(page);
  await position(page).focus();
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => commandCount(page)).toBe(1);
  await expect(requestStatus(page)).toContainText('요청이 접수되었어요');
  await expect(position(page)).toHaveAttribute('aria-valuenow', '35');
  const commands = await page.evaluate(() => window.haFixture.commands);
  expect(commands).toEqual([{ deviceId: 'cover.living_room', revision: 'curtain-v1', command: { type: 'set', capabilityId: 'position', value: 36 } }]);
  await page.evaluate(() => window.haFixture.external(36));
  await expect(position(page)).toHaveAttribute('aria-valuenow', '36');
  await expect(requestStatus(page)).toContainText('요청한 값이 기기 상태에 반영되었어요');
});

test('rejected commands show human labels and preserve observed values', async ({ page }) => {
  await page.goto(path);
  await connect(page);
  await page.getByRole('button', { name: '다음 요청 거절', exact: true }).click();
  await position(page).focus();
  await page.keyboard.press('End');
  await expect(requestStatus(page)).toContainText('요청을 처리하지 못했어요');
  await expect(position(page)).toHaveAttribute('aria-valuenow', '35');
  await expect(page.getByText(/fixture-only|EXECUTION_FAILED/)).toHaveCount(0);
  await page.getByRole('button', { name: '정지', exact: true }).click();
  await expect(requestStatus(page)).toContainText('실제 동작 완료를 뜻하지는 않아요');
  await expect(position(page)).toHaveAttribute('aria-valuenow', '35');
});

test('disconnect disables controls and reconnect retires subscriptions without replay', async ({ page }) => {
  await page.goto(path);
  await connect(page);
  await position(page).focus();
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => commandCount(page)).toBe(1);
  await page.getByRole('button', { name: '연결 끊김', exact: true }).click();
  await expect(connectionStatus(page)).toHaveText('연결 안 됨');
  await expect(position(page)).toHaveAttribute('aria-disabled', 'true');
  await expect(requestStatus(page)).toContainText('요청 결과를 확인하지 못했어요');
  await page.getByRole('button', { name: '로그인하고 연결', exact: true }).click();
  await expect(connectionStatus(page)).toHaveText('연결됨');
  expect(await page.evaluate(() => window.haFixture.sessions.map((session) => ({ subscribers: session.listeners.size, disconnects: session.disconnectCalls, connects: session.connectCalls })))).toEqual([
    { subscribers: 0, disconnects: 1, connects: 1 }, { subscribers: 1, disconnects: 0, connects: 1 },
  ]);
  expect(await commandCount(page)).toBe(1);
  await page.evaluate(() => window.haFixture.external(61));
  await expect(position(page)).toHaveAttribute('aria-valuenow', '61');
  await page.getByRole('button', { name: '로그아웃', exact: true }).click();
  await expect(connectionStatus(page)).toHaveText('연결 안 됨');
  expect(await page.evaluate(() => window.haFixture.sessions.at(-1).logoutCalls)).toBe(1);
});

test('capability replacement cancels a draft while values-only events preserve it', async ({ page }) => {
  await page.goto(path);
  await connect(page);
  await position(page).focus();
  await page.keyboard.press('ArrowRight');
  await page.evaluate(() => window.haFixture.revise());
  await expect(position(page)).toHaveAttribute('aria-valuemax', '80');
  await expect(position(page)).toHaveAttribute('aria-valuenow', '35');
  // After the old debounce window, an intentional new command uses the new spec.
  await page.waitForTimeout(300);
  expect(await commandCount(page)).toBe(0);
  await position(page).focus();
  await page.keyboard.press('ArrowRight');
  await page.evaluate(() => window.haFixture.external(50));
  await expect.poll(() => commandCount(page)).toBe(1);
  expect(await page.evaluate(() => window.haFixture.commands[0])).toEqual({ deviceId: 'cover.living_room', revision: 'curtain-v2', command: { type: 'set', capabilityId: 'position', value: 36 } });
  await expect(position(page)).toHaveAttribute('aria-valuenow', '50');
});

test('late rejection cannot replace a newer stop request status', async ({ page }) => {
  await page.goto(path);
  await connect(page);
  await page.evaluate(() => { window.haFixture.holdNextCommand = true; });
  await position(page).focus();
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => commandCount(page)).toBe(1);
  await expect(requestStatus(page)).toContainText('요청을 보내고 있어요');
  await page.getByRole('button', { name: '정지', exact: true }).click();
  await expect(requestStatus(page)).toContainText('요청이 접수되었어요');
  await page.evaluate(() => window.haFixture.rejectHeld());
  await expect(requestStatus(page)).toContainText('요청이 접수되었어요');
});

test('normal blank URL does not authenticate and explicit OAuth callback resumes once in StrictMode', async ({ page }) => {
  await page.goto(`${path}?auth_callback=0`);
  await expect(connectionStatus(page)).toHaveText('연결 안 됨');
  expect(await page.evaluate(() => window.haFixture.sessions.length)).toBe(0);
  await page.goto(`${path}?auth_callback=1`);
  await expect(connectionStatus(page)).toHaveText('연결됨');
  expect(await page.evaluate(() => window.haFixture.sessions.map((session) => session.url))).toEqual(['']);
});

test('a late session after unmount is disconnected without attaching', async ({ page }) => {
  await page.goto(`${path}?pending=1`);
  await page.getByLabel('서버 주소', { exact: true }).fill(address);
  await page.getByRole('button', { name: '로그인하고 연결', exact: true }).click();
  await expect(connectionStatus(page)).toHaveText('연결 중');
  await expect.poll(() => page.evaluate(() => window.haFixture.pendingFactories.length)).toBe(1);
  await page.getByRole('button', { name: '화면 표시 전환', exact: true }).click();
  await page.evaluate(() => window.haFixture.release());
  await expect.poll(() => page.evaluate(() => window.haFixture.sessions[0].disconnectCalls)).toBe(1);
  expect(await page.evaluate(() => ({ connects: window.haFixture.sessions[0].connectCalls, subscribers: window.haFixture.sessions[0].listeners.size }))).toEqual({ connects: 0, subscribers: 0 });
  await page.getByRole('button', { name: '화면 표시 전환', exact: true }).click();
  await expect(connectionStatus(page)).toHaveText('연결 안 됨');
});

test('full snapshots remove disappeared devices and display an empty supported list', async ({ page }) => {
  await page.goto(path);
  await connect(page);
  await page.evaluate(() => window.haFixture.remove());
  await expect(page.getByRole('combobox')).toHaveValue('fan.bedroom');
  await expect(position(page)).toHaveCount(0);
  await expect(page.getByRole('slider', { name: '바람 세기' })).toBeVisible();
  await page.evaluate(() => window.haFixture.empty());
  await expect(page.getByRole('combobox')).toHaveCount(0);
  await expect(page.getByRole('slider')).toHaveCount(0);
  await expect(page.getByText('지원하는 기기가 없어요. Home Assistant의 기기와 지원 기능을 확인해 주세요.')).toBeVisible();
});

test('session errors keep authentication details private and allow retry', async ({ page }) => {
  await page.goto(path);
  await page.evaluate(() => { window.haFixture.rejectLogin = true; });
  await page.getByLabel('서버 주소', { exact: true }).fill(address);
  await page.getByRole('button', { name: '로그인하고 연결', exact: true }).click();
  await expect(connectionStatus(page)).toHaveText('연결 오류');
  await expect(page.getByRole('alert')).toContainText('연결하지 못했어요');
  await expect(page.getByText(/fixture-only secret/)).toHaveCount(0);
  await page.evaluate(() => { window.haFixture.rejectLogin = false; });
  await page.getByRole('button', { name: '로그인하고 연결', exact: true }).click();
  await expect(connectionStatus(page)).toHaveText('연결됨');
});

test('real app entry shows the login screen without starting authentication', async ({ page }) => {
  const errors = [];
  const authRequests = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('request', (request) => {
    if (/\/auth\/(authorize|token)|ha\.fixture\.invalid/.test(request.url())) authRequests.push(request.url());
  });
  await page.goto('./?app=home-assistant');
  await expect(page.getByRole('heading', { name: '우리 집 기기 연결하기', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '로그인하고 연결', exact: true })).toBeEnabled();
  await expect(connectionStatus(page)).toHaveText('연결 안 됨');
  expect(new URL(page.url()).searchParams.get('app')).toBe('home-assistant');
  expect(authRequests).toEqual([]);
  expect(errors).toEqual([]);
});
