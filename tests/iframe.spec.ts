import { createServer } from 'node:http'
import { WebSocketServer } from 'ws'
import { test, expect, type Page } from '@playwright/test'
let list = ''
const server = createServer((_, response) => {
  const doc =
    '<!doctype html><html lang=en><base href=' +
    settings +
    '>' +
    '<div id=root></div><script src="settings.js?v=4"></script>'
  response
    .writeHead(200, { 'Content-Type': 'text/html;charset=utf-8' })
    .end(
      '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="icon" href="data:,"><iframe title="Adapter" style="border:0;position:fixed;inset:0;width:100%;height:100%" sandbox="allow-scripts allow-forms allow-top-navigation-by-user-activation" name="' +
        origin +
        '" srcdoc="' +
        doc.replaceAll('&', '&amp;').replaceAll('"', '&quot;') +
        '"></iframe>',
    )
})
let origin = ''
const sockets = new WebSocketServer({ server, path: '/ws' })
test.beforeAll(async () => {
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve)
  })
  const address = server.address()
  if (address === null || typeof address === 'string') {
    throw Error('No test server')
  }
  origin = 'http://127.0.0.1:' + String(address.port)
})
test.afterEach(() => {
  sockets.removeAllListeners('connection')
  for (const ws of sockets.clients) {
    ws.terminate()
  }
})
test.afterAll(() => {
  sockets.close()
  server.close()
})
const settings = 'http://127.0.0.1:5187/obd2-adapter-settings/'
async function open(page: Page, home = false) {
  const messages: string[] = []
  const errors: string[] = []
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('console', (message) => {
    if (['warning', 'error'].includes(message.type())) {
      errors.push(message.text())
    }
  })
  const defaults = 'TWAI,21,17;TWAI,18,19'
  let active = defaults
  let stored = active
  list = ''
  const answers = new Map([
    ['AT+REMOTE?', '+REMOTE:OFF'],
    ['AT+CWMODE?', '+CWMODE:2'],
    ['AT+CWSAP?', '+CWSAP:"OBD2-abcdef","",1,0'],
    ['AT+MDNS?', '+MDNS:123456abcdef.local'],
    ['AT+MDNSDEFAULT?', '+MDNS:123456abcdef.local'],
    ['AT+CWSAPDEFAULT?', '+CWSAP:"OBD2-abcdef","",1,0'],
    [
      'AT+CWLAP',
      '+CWLAP:(0,"Lab",-63,"00",2)\r+CWLAP:(3,"Garage",-41,"01",11)\r+CWLAP:(3,"Garage",-68,"02",6)\r+CWLAP:(3,"LongNetworkName1234567890abcdefg",-83,"03",1)',
    ],
    ['AT+ID?', '+ATI:4553503332\r+STI:4553503332\r+STMFR:'],
    ['AT+HWDRIVERS?', 'CAN,TWAI,2;LIN,RMT,2;LED,PWM,3'],
    ['AT+HWPINS?', '16,17,18,19,20,21,22,23'],
    ['AT+HWDEFAULT?', defaults],
    ['AT+OTA?', '+OTABOOT:ota_0,ota_0'],
    ['ATI', 'ESP32'],
  ])
  sockets.on('connection', (ws, request) => {
    expect(request.headers.origin).toBe('null')
    ws.on('message', (raw, binary) => {
      if (binary && messages.at(-1)?.startsWith('AT+OTAWRITE=') === true) {
        ws.send('OK\r\r>')
        return
      }
      if (binary || !Buffer.isBuffer(raw)) {
        throw Error('Unexpected binary frame')
      }
      const data = raw.toString('utf8')
      expect(data.endsWith('\r')).toBe(true)
      const cmd = data.slice(0, -1)
      messages.push(cmd)
      if (cmd.startsWith('AT+APPS=')) {
        list = cmd.slice(8)
      }
      if (cmd.startsWith('AT+HW=')) {
        stored = cmd.slice(6)
      }
      if (cmd.startsWith('AT+MDNS=')) {
        const label = cmd.slice('AT+MDNS="'.length, -1)
        answers.set('AT+MDNS?', '+MDNS:' + (label === '' ? '123456abcdef' : label) + '.local')
      }
      if (cmd.startsWith('AT+REMOTE=')) {
        const url = cmd.slice('AT+REMOTE='.length)
        answers.set('AT+REMOTE?', url === '0' ? '+REMOTE:OFF' : '+REMOTE:WAITING,' + url)
      }
      if (cmd.startsWith('AT+CWSAP=')) {
        answers.set('AT+CWSAP?', '+CWSAP:' + cmd.slice('AT+CWSAP='.length))
      }
      if (cmd.startsWith('AT+OTAWRITE=')) {
        ws.send('>')
        return
      }
      if (cmd === 'AT+RST') {
        if (messages.at(-2) === 'AT+OTACOMMIT') {
          // Simulate a reboot with no final reply or close frame.
          answers.set('AT+OTA?', '+OTABOOT:ota_1,ota_1')
          return
        }
        active = stored
      }
      answers.set('AT+APPS?', '+APPS:' + list)
      answers.set('AT+HW?', active)
      answers.set('AT+HWSAVED?', stored)
      const result = answers.get(cmd) ?? ''
      if (cmd === 'STREAM') {
        ws.send(cmd + '\r' + '123 02 01 00\r'.repeat(120))
        return
      }
      ws.send(cmd + '\r')
      ws.send(Buffer.from(result + '\rOK\r\r'))
      ws.send('>')
    })
  })
  await page.goto(origin + '/')
  await expect(page.frameLocator('iframe').locator('.add-app')).toBeVisible()
  const ui = page.frameLocator('iframe')
  if (home) {
    await expect(ui.getByRole('heading', { name: 'Apps', exact: true })).toBeVisible()
    return { ui, messages, errors, answers }
  }
  await ui.getByRole('button', { name: 'Settings' }).tap()
  await expect(ui.locator('nav button')).toHaveText([
    'Wi-Fi',
    'Access point',
    'mDNS',
    'Remote',
    'CAN',
    'LIN',
    'LED',
    'Identity',
    'Terminal',
    'Firmware',
  ])
  await expect(ui.locator('vite-error-overlay')).toHaveCount(0)
  return { ui, messages, errors, answers }
}
test('standalone page never attempts to connect', async ({ page }) => {
  const connections: string[] = []
  page.on('websocket', (socket) => connections.push(socket.url()))
  await page.goto(settings)
  await expect(page).toHaveTitle('Adapter settings')
  await expect(page.getByText(/Open this app/u)).toBeVisible()
  expect(connections).toEqual([])
})
test('Settings and browser Back reuse the Apps document and socket', async ({ page }) => {
  const { ui, errors, messages } = await open(page, true)
  const original = [...sockets.clients][0]
  expect(messages).toEqual(['AT+APPS?'])
  const documents: string[] = []
  page.on('request', (r) => {
    if (['document', 'script'].includes(r.resourceType())) {
      documents.push(r.url())
    }
  })
  const gear = ui.getByRole('button', { name: 'Settings', exact: true })
  const back = ui.getByRole('button', { name: 'Back' })
  await gear.tap()
  await expect(back).toBeVisible()
  await ui.getByRole('button', { name: 'Identity' }).tap()
  await expect(ui.locator('#ATI')).toHaveValue('ESP32')
  await page.evaluate(() => {
    history.back()
  })
  await expect(ui.locator('#menu')).toBeVisible()
  await back.tap()
  await expect(gear).toBeVisible()
  await expect.poll(() => sockets.clients.size).toBe(1)
  await expect.poll(() => messages.filter((command) => command === 'AT+APPS?')).toHaveLength(2)
  await gear.tap()
  await expect(back).toBeVisible()
  expect(sockets.clients.size).toBe(1)
  await page.evaluate(() => {
    history.back()
  })
  await expect(gear).toBeVisible()
  await expect.poll(() => sockets.clients.size).toBe(1)
  await expect(page).toHaveURL(origin + '/')
  expect([...sockets.clients][0]).toBe(original)
  expect(documents).toEqual([])
  expect(errors).toEqual([])
})
test('Apps persists edits, icons and deletions over the shared socket', async ({ page }) => {
  const { ui, messages, errors } = await open(page, true)
  const firstSession = [...sockets.clients][0]
  const modal = ui.getByRole('dialog')
  const add = ui.getByRole('button', { name: 'Add app', exact: true })
  await expect(ui.getByText('No apps yet')).toBeVisible()
  expect(sockets.clients.size).toBe(1)
  await add.tap()
  await modal.getByLabel('App URL').fill('https://app.example/demo')
  await modal.getByLabel('Name', { exact: true }).fill('Диагностика')
  await expect(modal.getByRole('radio')).toHaveCount(25)
  await modal.getByRole('radio', { name: 'Hacker' }).check()
  await modal.getByRole('radio', { name: 'Key' }).check()
  await modal.getByRole('button', { name: 'Add app' }).click()
  const card = ui.locator('.app-card a')
  await expect(card).toContainText('Диагностика')
  expect([...sockets.clients][0]).toBe(firstSession)
  const before = await card.getAttribute('href')
  await ui.getByRole('button', { name: 'Settings' }).tap()
  await ui.getByRole('button', { name: 'Back' }).tap()
  await expect(card).toContainText('Диагностика')
  await expect.poll(() => sockets.clients.size).toBe(1)
  await page.reload()
  await ui.getByRole('button', { name: 'Edit Диагностика' }).click()
  await expect(modal.getByRole('radio', { name: 'Key' })).toBeChecked()
  await modal.getByLabel('Name', { exact: true }).fill('Monitor')
  await modal.getByRole('radio', { name: 'Demon' }).check()
  await modal.getByText('Save changes').click()
  await expect(card).toContainText('Monitor')
  expect(await card.getAttribute('href')).toBe(before)
  await page.reload()
  await expect(card.locator('svg')).toHaveCount(1)
  await ui.getByRole('button', { name: 'Edit Monitor' }).click()
  await expect(modal.getByRole('radio', { name: 'Demon' })).toBeChecked()
  await modal.getByText('Delete app', { exact: true }).click()
  await modal.getByText('Cancel').click()
  await modal.getByText('Delete app', { exact: true }).click()
  await modal.getByRole('button', { name: 'Delete app', exact: true }).click()
  await expect(ui.getByText('No apps yet')).toBeVisible()
  expect(messages.at(-1)).toBe('AT+APPS=')
  await ui.getByRole('button', { name: 'Settings' }).click()
  await expect(page).toHaveURL(origin + '/')
  await expect(ui.getByText('CAN')).toBeVisible()
  expect(errors).toEqual([])
})
test('Apps handles long names, small screens and another device changing the list', async ({
  page,
}) => {
  const { ui, errors } = await open(page, true)
  list = Buffer.from('A'.repeat(80) + '\thttps://example.com/').toString('hex')
  await page.reload()
  const card = ui.locator('.app-card').first()
  const add = ui.locator('.add-app')
  for (const width of [320, 360, 390, 430, 900]) {
    await page.setViewportSize({ width, height: 568 })
    await expect.poll(() => ui.locator('html').evaluate((el) => el.scrollWidth)).toBe(width)
    expect(await card.evaluate((el) => el.clientHeight)).toBe(
      await add.evaluate((el) => el.clientHeight),
    )
  }
  await page.setViewportSize({ width: 320, height: 568 })
  await add.click()
  const modal = ui.getByRole('dialog')
  await expect(modal).toBeVisible()
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [844, 390],
  ] as const) {
    await page.setViewportSize({ width, height })
    await expect
      .poll(() =>
        modal.evaluate((el) => [
          el.scrollWidth - el.clientWidth,
          el.scrollHeight - el.clientHeight,
        ]),
      )
      .toEqual([0, 0])
  }
  await page.setViewportSize({ width: 320, height: 568 })
  await modal.getByLabel('App URL').fill('https://example.com/')
  await modal.getByRole('button', { name: 'Add app' }).click()
  await expect(modal.getByRole('alert')).toContainText('already installed')
  list = ''
  await modal.getByLabel('App URL').fill('https://other.example/')
  await modal.getByRole('button', { name: 'Add app' }).click()
  await expect(modal.getByRole('alert')).toContainText('another device')
  expect(list).toBe('')
  expect(errors).toEqual([])
})
test('Apps reloads the board list on reconnect and releases the socket on app launch', async ({
  page,
}) => {
  const { ui, errors, messages } = await open(page, true)
  list = Buffer.from('Dashboard\thttps://example.com/board').toString('hex')
  for (const socket of sockets.clients) {
    socket.close()
  }
  const card = ui.locator('.app-card a')
  await expect(card).toContainText('Dashboard', { timeout: 8000 })
  expect(messages).toEqual(['AT+APPS?', 'AT+APPS?'])
  await page.route('**/apps/*', async (route) => {
    await route.fulfill({ contentType: 'text/html', body: '<h1>Board app</h1>' })
  })
  await card.tap()
  await expect(page.getByText('Board app')).toBeVisible()
  await expect.poll(() => sockets.clients.size).toBe(0)
  await page.goBack()
  await expect(card).toContainText('Dashboard')
  await expect.poll(() => sockets.clients.size).toBe(1)
  expect(errors).toEqual([])
})

async function addLeds(ui: ReturnType<Page['frameLocator']>) {
  const add = ui.getByRole('button', { name: '+ Add LED' })
  for (const [index, gpio] of ['22', '23', '20'].entries()) {
    await add.click()
    const row = ui.getByRole('group', { name: 'LED ' + String(index + 1) })
    const pin = row.getByLabel('GPIO')
    await expect(pin).toHaveValue('')
    await expect(pin.locator('option[value="21"]')).toBeDisabled()
    if (index > 0) {
      await expect(pin.locator('option[value="22"]')).toBeDisabled()
    }
    await pin.selectOption(gpio)
    await expect(ui.locator('.led-preview span')).toHaveCount(index + 1)
  }
  await expect(add).toHaveCount(0)
}

test('LED list follows the saved pins and renumbers rows after removal', async ({ page }) => {
  const { ui, messages, errors } = await open(page)
  await ui.getByText('LED', { exact: true }).click()
  await expect(ui.getByText('No LEDs configured')).toBeVisible()
  await expect(ui.getByLabel('Indicators')).toHaveCount(0)
  await addLeds(ui)
  await expect(ui.getByText('Restore defaults')).toHaveCount(0)
  await expect(ui.getByText('Save settings')).toBeInViewport({ ratio: 1 })
  await ui.getByText('Save settings').click()
  await expect(ui.getByText('Saved for the next restart')).toBeVisible()
  expect(messages).toContain('AT+HW=TWAI,21,17;TWAI,18,19;PWM,22;PWM,23;PWM,20')
  await ui.locator('#back').click()
  await ui.getByText('LIN', { exact: true }).click()
  await ui.getByText('+ Add LIN · RMT').click()
  await expect(ui.getByLabel('TX GPIO').locator('option[value="22"]')).toBeDisabled()
  await ui.locator('#back').click()
  await ui.getByText('LED', { exact: true }).click()
  const rows = ui.locator('#ports summary')
  await expect(rows).toHaveCount(3)
  await rows.nth(1).click()
  await ui.getByRole('button', { name: 'Remove LED 2' }).click()
  await expect(rows).toHaveCount(2)
  await expect(rows.last()).toContainText('GPIO 20')
  await expect(rows.last()).toContainText('Client · CAN')
  await expect(ui.locator('.led-preview span')).toHaveCount(2)
  await expect(ui.getByRole('button', { name: '+ Add LED' })).toBeVisible()
  await ui.getByText('Save settings').click()
  await expect(ui.getByText('Saved for the next restart')).toBeVisible()
  expect(messages).toContain('AT+HW=TWAI,21,17;TWAI,18,19;PWM,22;PWM,20')
  for (const n of [2, 1]) {
    const last = ui.locator('#ports details').last()
    if ((await last.getAttribute('open')) === null) {
      await last.locator('summary').click()
    }
    await ui.getByRole('button', { name: 'Remove LED ' + String(n) }).click()
  }
  await expect(ui.locator('.led-preview')).toHaveCount(0)
  await expect(ui.getByText('No LEDs configured')).toBeVisible()
  await ui.getByText('Save settings').click()
  await expect(ui.getByText('Active configuration')).toBeVisible()
  expect(messages).not.toContain('AT+RST')
  expect(errors).toEqual([])
})
test('LED rows allow changing a GPIO without changing the number of outputs', async ({ page }) => {
  const { ui, messages } = await open(page)
  await ui.getByText('LED', { exact: true }).click()
  for (const gpio of ['22', '23']) {
    await ui.getByRole('button', { name: '+ Add LED' }).click()
    await ui.locator('#ports select').last().selectOption(gpio)
  }
  await ui.locator('#ports summary').last().click()
  const pin = ui.getByRole('group', { name: 'LED 2' }).getByLabel('GPIO')
  await expect(pin).toHaveValue('23')
  await pin.selectOption('16')
  await expect(ui.locator('.led-preview span')).toHaveCount(2)
  await ui.getByText('Save settings').click()
  await expect(ui.getByText('Saved for the next restart')).toBeVisible()
  expect(messages).toContain('AT+HW=TWAI,21,17;TWAI,18,19;PWM,22;PWM,16')
})
test('LED selection excludes pins reserved for LIN', async ({ page }) => {
  const { ui, messages } = await open(page)
  await ui.getByText('LIN', { exact: true }).click()
  await ui.getByText('+ Add LIN · RMT').click()
  await ui.getByLabel('TX GPIO').selectOption('22')
  await ui.getByLabel('RX GPIO').selectOption('23')
  await ui.getByText('Save settings').click()
  await expect(ui.getByText('Saved for the next restart')).toBeVisible()
  await ui.locator('#back').click()
  await ui.getByText('LED', { exact: true }).click()
  await ui.getByRole('button', { name: '+ Add LED' }).click()
  const pin = ui.getByRole('group', { name: 'LED 1' }).getByLabel('GPIO')
  await expect(pin).toHaveValue('')
  await expect(pin.locator('option[value="22"]')).toBeDisabled()
  await pin.selectOption('16')
  await ui.getByText('Save settings').click()
  await expect(ui.getByText('Saved for the next restart')).toBeVisible()
  expect(messages).toContain('AT+HW=TWAI,21,17;TWAI,18,19;RMT,22,23;PWM,16')
})
test('LED settings explain how to enable support on older firmware', async ({ page }) => {
  const { ui, answers } = await open(page)
  answers.set('AT+HWDRIVERS?', 'CAN,TWAI,2;LIN,RMT,2')
  await ui.getByText('LED', { exact: true }).click()
  await expect(ui.getByText('Update the adapter firmware to configure LEDs.')).toBeVisible()
})
test('hardware waits for an explicit restart', async ({ page }) => {
  const { ui, messages, errors } = await open(page)
  await ui.getByText('LIN').click()
  await ui.getByText('+ Add LIN · RMT').click()
  const port = ui.getByRole('group', { name: 'LIN1' })
  await expect(ui.locator('#ports summary')).toHaveCount(1)
  await expect(port.getByLabel('TX GPIO').locator('option[value="21"]')).toBeDisabled()
  await port.getByLabel('TX GPIO').selectOption('22')
  await expect(port.getByLabel('RX GPIO').locator('option[value="22"]')).toBeDisabled()
  await port.getByLabel('RX GPIO').selectOption('23')
  await ui.getByText('Save settings').click()
  await expect(ui.getByText('Saved for the next restart')).toBeVisible()
  expect(messages).not.toContain('AT+RST')
  expect(messages).toContain('AT+HW=TWAI,21,17;TWAI,18,19;RMT,22,23')
  await ui.locator('#back').click()
  await ui.getByText('CAN', { exact: true }).click()
  await expect(ui.locator('#ports summary')).toHaveCount(2)
  await ui.locator('#ports summary').first().click()
  await expect(
    ui.getByRole('group', { name: 'CAN1' }).getByLabel('TX GPIO').locator('option[value="22"]'),
  ).toBeDisabled()
  await ui.locator('#back').click()
  await ui.getByText('LIN', { exact: true }).click()
  await ui.getByText('Restart adapter').click()
  await ui.getByText('Continue').click()
  await expect(ui.getByText('Active configuration')).toBeVisible({ timeout: 8000 })
  expect(messages.filter((cmd) => cmd === 'AT+RST')).toHaveLength(1)
  expect(errors).toEqual([])
})
test('scanning and choosing an open network wait for explicit connection', async ({ page }) => {
  const { ui, messages, errors } = await open(page)
  await ui.getByText('Wi-Fi').tap()
  const network = ui.getByRole('button', { name: /Lab/u })
  await expect(network).toContainText('-63 dBm · Ch 2')
  await expect(network).toContainText('Open')
  expect(messages.filter((cmd) => cmd === 'AT+CWLAP')).toHaveLength(1)
  await network.tap()
  expect(messages.some((cmd) => cmd.startsWith('AT+CWJAP='))).toBe(false)
  await ui.getByRole('button', { name: 'Connect', exact: true }).tap()
  await expect(ui.getByText(/Switching networks/u)).toBeVisible()
  expect(messages).toContain('AT+CWJAP="Lab",""')
  expect(errors).toEqual([])
})

test('rescan refreshes the list and only the selected network receives the password', async ({
  page,
}) => {
  const { ui, messages, answers, errors } = await open(page)
  answers.set('AT+CWLAP', '')
  await ui.getByText('Wi-Fi').tap()
  await expect(ui.getByText(/No networks found/u)).toBeVisible()
  const rescan = ui.getByRole('button', { name: 'Rescan' })
  answers.set('AT+CWLAP', '+CWLAP:(3,"Garage",-44,"01",11)')
  await rescan.tap()
  await ui.getByRole('button', { name: /Garage/u }).tap()
  const dialog = ui.getByRole('dialog')
  const password = dialog.getByLabel('Password', { exact: true })
  await expect(dialog.locator('input')).toHaveCount(1)
  await expect(password).toBeFocused()
  await password.fill('discarded')
  await dialog.getByRole('button', { name: 'Close' }).tap()
  answers.set('AT+CWLAP', '+CWLAP:(3,"Home",-36,"00",1)')
  await rescan.tap()
  await expect(ui.locator('#networks bdi')).toHaveText(['Home'])
  expect(messages.filter((cmd) => cmd === 'AT+CWLAP')).toHaveLength(3)
  await ui.getByRole('button', { name: /Home/u }).tap()
  await expect(dialog).toHaveAccessibleName('Home')
  await expect(password).toHaveValue('')
  await expect(dialog.getByRole('button', { name: 'Connect' })).toBeDisabled()
  await password.fill('lab-password')
  expect(messages.some((cmd) => cmd.startsWith('AT+CWJAP='))).toBe(false)
  await password.press('Enter')
  await expect(ui.getByText(/Switching networks/u)).toBeVisible()
  expect(messages.filter((cmd) => cmd.startsWith('AT+CWJAP='))).toEqual([
    'AT+CWJAP="Home","lab-password"',
  ])
  expect(errors).toEqual([])
})

test('access point reads and persists the fallback profile without switching until requested', async ({
  page,
}) => {
  const { ui, messages, errors } = await open(page)
  const access = ui.getByRole('button', { name: 'Access point' })
  const name = ui.getByLabel('Network name')
  const channel = ui.getByLabel('Channel')
  const save = ui.getByRole('button', { name: 'Save', exact: true })
  const start = ui.getByRole('button', { name: 'Save and start' })
  await access.tap()
  await expect(name).toHaveValue('OBD2-abcdef')
  await expect(channel).toHaveValue('1')
  await expect(start).toBeEnabled()
  await channel.selectOption('11')
  await name.fill('Garage, A')
  await save.tap()
  await expect(ui.getByRole('status')).toContainText('Saved.')
  expect(messages).toContain('AT+CWSAP="Garage\\, A","",11,0')
  expect(messages).not.toContain('AT+CWMODE=2')
  await ui.locator('#back').tap()
  await access.tap()
  await expect(name).toHaveValue('Garage, A')
  await expect(channel).toHaveValue('11')
  await ui.getByRole('button', { name: 'Restore default name' }).tap()
  await expect(name).toHaveValue('OBD2-abcdef')
  await expect(channel).toHaveValue('11')
  expect(messages.filter((cmd) => cmd.startsWith('AT+CWSAP='))).toHaveLength(1)
  await save.tap()
  await expect(ui.getByRole('status')).toContainText('Saved.')
  expect(messages).toContain('AT+CWSAP="OBD2-abcdef","",11,0')
  await name.fill('Car')
  await channel.selectOption('6')
  await start.tap()
  await expect(ui.getByRole('status')).toContainText('Join “Car”')
  expect(messages.slice(-2)).toEqual(['AT+CWSAP="Car","",6,0', 'AT+CWMODE=2'])
  expect(errors).toEqual([])
})

test('identity, scan, terminal and update status', async ({ page }) => {
  const { ui, messages, errors } = await open(page)
  const back = ui.getByRole('button', { name: 'Settings', exact: true })
  await ui.getByText('Identity').click()
  await ui.locator('#ATI').fill('Test')
  await ui.getByText('Save settings').click()
  await expect(ui.getByRole('status')).toHaveText('Identity saved on the adapter.')
  expect(messages).toContain('AT+ID=ATI,54657374')
  await back.click()
  await ui.getByText('Wi-Fi').click()
  await expect(ui.locator('#networks bdi')).toHaveText([
    'Garage',
    'Lab',
    'LongNetworkName1234567890abcdefg',
  ])
  await ui.getByRole('button', { name: /Garage/u }).click()
  const dialog = ui.getByRole('dialog')
  await expect(dialog.getByLabel('Password', { exact: true })).toBeVisible()
  await dialog.getByRole('button', { name: 'Close' }).click()
  await ui.getByRole('button', { name: /Lab/u }).click()
  await expect(dialog.locator('#password')).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(ui.locator('#networks button')).toHaveCount(3)
  await expect(ui.getByText('Other network')).toHaveCount(0)
  expect(messages.some((cmd) => cmd.startsWith('AT+CWJAP='))).toBe(false)
  await back.click()
  await ui.getByRole('button', { name: 'Access point' }).click()
  await expect(ui.locator('#ap')).toBeVisible()
  await expect(ui.locator('#scan')).toHaveCount(0)
  await back.click()
  await ui.getByText('Terminal').click()
  await ui.getByLabel('Command').fill('ATI')
  await ui.getByRole('button', { name: 'Send' }).click()
  await expect(ui.locator('pre')).toContainText('ESP32')
  await back.click()
  await ui.getByText('Firmware').click()
  await ui.getByText('Check OTA status').click()
  await expect(ui.getByRole('status')).toContainText('ota_0')
  expect(errors).toEqual([])
})

test('mobile layouts keep navigation and controls inside the iframe', async ({ page }) => {
  const { ui, errors } = await open(page)
  const sizes = [
    [320, 568],
    [360, 740],
    [375, 667],
    [390, 844],
    [430, 932],
    [844, 390],
  ] as const
  async function checkWidths() {
    await ui.locator('main').evaluate(async (el) => {
      await Promise.all(el.getAnimations().map((animation) => animation.finished))
    })
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height })
      await expect
        .poll(() => ui.locator('html').evaluate((el) => [el.clientWidth, el.clientHeight]))
        .toEqual([width, height])
      const layout = await ui.locator('main').evaluate((main) => {
        const doc = main.ownerDocument.documentElement
        const title = main.querySelector('h1')?.getBoundingClientRect()
        const back = main.querySelector('.back')?.getBoundingClientRect()
        if (!title || !back) {
          throw Error('Missing navigation')
        }
        const controls = Array.from(main.querySelectorAll('button, input, select, summary, a'))
        return {
          width: doc.clientWidth,
          overflow: doc.scrollWidth - doc.clientWidth,
          centered: Math.abs(title.left + title.right - doc.clientWidth) < 2,
          separate: back.right < title.left,
          clipped: controls
            .filter((el) => {
              const rect = el.getBoundingClientRect()
              return (
                rect.height > 0 &&
                (rect.left < 0 || rect.right > doc.clientWidth || rect.height < 44)
              )
            })
            .map((el) => (el.id === '' ? el.textContent : el.id)),
        }
      })
      expect(layout).toEqual({ width, overflow: 0, centered: true, separate: true, clipped: [] })
    }
  }
  await expect(ui.locator('nav .menu-icon svg')).toHaveCount(10)
  await expect(ui.getByRole('group', { name: 'Network' }).getByRole('button')).toHaveText([
    'Wi-Fi',
    'Access point',
    'mDNS',
    'Remote',
  ])
  await expect(ui.getByRole('group', { name: 'Hardware' }).getByRole('button')).toHaveText([
    'CAN',
    'LIN',
    'LED',
    'Identity',
  ])
  await expect(ui.getByRole('group', { name: 'Tools' }).getByRole('button')).toHaveText([
    'Terminal',
    'Firmware',
  ])
  await expect(ui.locator('nav h2')).toHaveCount(0)
  await checkWidths()
  for (const section of [
    'Wi-Fi',
    'Access point',
    'mDNS',
    'Remote',
    'CAN',
    'LIN',
    'LED',
    'Identity',
    'Terminal',
    'Firmware',
  ]) {
    await ui.getByRole('button', { name: section, exact: true }).click()
    await expect(ui.getByRole('heading', { name: section })).toBeVisible()
    await expect(
      ui.locator('section input, section summary, section select, section button').first(),
    ).toBeAttached()
    if (section === 'CAN') {
      await ui.locator('summary').first().click()
    }
    if (section === 'LED') {
      await addLeds(ui)
    }
    if (section === 'LIN') {
      await ui.getByText('+ Add LIN · RMT').click()
    }
    if (section === 'Wi-Fi') {
      await expect(ui.getByLabel('Available networks')).toBeVisible()
      await expect(ui.locator('#networks bdi')).toHaveCount(3)
    }
    if (section === 'Firmware') {
      await ui.locator('input[type=file]').setInputFiles({
        name: 'long-name-'.repeat(12) + 'adapter.bin',
        mimeType: 'application/octet-stream',
        buffer: Buffer.from([1]),
      })
    }
    await checkWidths()
    await ui.getByRole('button', { name: 'Settings', exact: true }).click()
  }
  expect(errors).toEqual([])
})

test('form actions stay at the bottom and scroll below the fields on short screens', async ({
  page,
}) => {
  const { ui, errors } = await open(page)
  for (const section of [
    'Identity',
    'Access point',
    'mDNS',
    'Remote',
    'CAN',
    'LIN',
    'LED',
    'Firmware',
  ]) {
    await page.setViewportSize({ width: 390, height: 844 })
    await ui.getByRole('button', { name: section, exact: true }).click()
    if (section === 'CAN') {
      await ui.locator('#ports summary').first().click()
      await ui.getByRole('group', { name: 'CAN1' }).getByLabel('TX GPIO').selectOption('22')
    }
    if (section === 'LED') {
      await addLeds(ui)
    }
    if (section === 'LIN') {
      await ui.getByText('+ Add LIN · RMT').click()
    }
    const buttons = ui.locator('.page-actions button')
    await expect(buttons.last()).toBeVisible()
    for (const height of [844, 320]) {
      await page.setViewportSize({ width: 390, height })
      await expect.poll(() => ui.locator('html').evaluate((el) => el.clientHeight)).toBe(height)
      await buttons.last().scrollIntoViewIfNeeded()
      const layout = await buttons.evaluateAll((els) => {
        const doc = document.documentElement
        const boxes = els.map((el) => el.getBoundingClientRect())
        const last = boxes.at(-1)
        const first = boxes[0]
        const field = Array.from(document.querySelectorAll('form > :not(.page-actions)')).findLast(
          (el) => el.getBoundingClientRect().height > 0,
        )
        if (!first || !last || !field) {
          throw Error('Missing form controls')
        }
        return {
          atBottom: Math.abs(doc.scrollHeight - window.scrollY - last.bottom - 16) <= 1,
          stacked: boxes.every(
            (box, i) =>
              box.height >= 52 &&
              box.top >= (boxes[i - 1]?.bottom ?? field.getBoundingClientRect().bottom),
          ),
          reachable: last.bottom <= doc.clientHeight + 1,
          fits: doc.scrollHeight === doc.clientHeight,
        }
      })
      expect(layout, section).toEqual({
        atBottom: true,
        stacked: true,
        reachable: true,
        fits: height === 844 || section === 'Remote',
      })
    }
    await ui.locator('#back').click()
  }
  expect(errors).toEqual([])
})

test('terminal chat keeps a single composer during streaming, stop and reconnect', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 })
  const { ui, errors, messages } = await open(page)
  await ui.getByText('Terminal').click()
  const input = ui.getByLabel('Command', { exact: true })
  const send = ui.getByRole('button', { name: 'Send' })
  const clear = ui.getByRole('button', { name: 'Clear history' })
  const chat = ui.getByRole('log')
  await expect(send).toBeDisabled()
  await expect(clear).toHaveCount(0)
  await input.fill('ATI')
  await input.press('Enter')
  await expect(chat.locator('.command')).toHaveText('ATI')
  await expect(chat.locator('.reply')).toHaveText('ESP32\nOK')
  await input.fill('STREAM')
  await send.tap()
  await expect(ui.locator('#console button')).toHaveCount(1)
  await expect(send).toHaveCount(0)
  await expect(clear).toBeDisabled()
  await expect(chat.locator('.reply').last()).toContainText('123 02 01 00')
  await expect
    .poll(() => chat.evaluate((el) => el.scrollHeight - el.clientHeight - el.scrollTop))
    .toBeLessThan(2)
  expect(
    await ui
      .locator('#console')
      .evaluate((el) => Math.round(innerHeight - el.getBoundingClientRect().bottom)),
  ).toBe(16)
  await input.fill('STI')
  await input.press('Enter')
  expect(messages).not.toContain('STI')
  await ui.getByRole('button', { name: 'Stop' }).tap()
  await expect(send).toBeEnabled({ timeout: 8000 })
  await expect(chat.locator('.command')).toHaveCount(2)
  await clear.tap()
  await expect(input).toHaveValue('STI')
  await expect(chat.locator('.exchange')).toHaveCount(0)
  await send.tap()
  await expect(chat.locator('.reply')).toHaveText('OK')
  expect(messages.filter((cmd) => cmd === 'STI')).toHaveLength(1)
  expect(errors).toEqual([])
})

test('mDNS previews, saves and restores a name without restarting Wi-Fi', async ({ page }) => {
  const { ui, messages, errors } = await open(page)
  const menu = ui.getByRole('button', { name: 'mDNS' })
  await menu.tap()
  const field = ui.getByLabel('Host name')
  const save = ui.getByRole('button', { name: 'Save', exact: true })
  await expect(field).toHaveValue('123456abcdef')
  await expect(save).toBeDisabled()
  await field.fill('bad name')
  await expect(save).toBeDisabled()
  await field.fill('Garage-1.local')
  await expect(ui.getByText('http://garage-1.local/')).toBeVisible()
  await save.tap()
  await expect(ui.getByRole('link')).toHaveAttribute('href', 'http://garage-1.local/')
  await ui.locator('#back').tap()
  await menu.tap()
  await expect(field).toHaveValue('garage-1')
  await ui.getByRole('button', { name: 'Restore default name' }).tap()
  await expect(field).toHaveValue('123456abcdef')
  expect(messages.filter((cmd) => cmd.includes('='))).toEqual(['AT+MDNS="garage-1"'])
  await save.tap()
  await expect(ui.getByRole('link')).toHaveAttribute('href', 'http://123456abcdef.local/')
  expect(messages.filter((cmd) => cmd.includes('='))).toEqual(['AT+MDNS="garage-1"', 'AT+MDNS=""'])
  expect(messages).not.toContain('AT+RST')
  expect(errors).toEqual([])
})
test('Wi-Fi join uses the saved local address', async ({ page }) => {
  const { ui, answers } = await open(page)
  answers.set('AT+MDNS?', '+MDNS:garage-1.local')
  await ui.getByText('Wi-Fi').tap()
  await ui.getByRole('button', { name: /Lab/u }).tap()
  await ui.getByRole('button', { name: 'Connect', exact: true }).tap()
  await expect(ui.getByText(/Switching networks/u)).toContainText('http://garage-1.local/')
})

test('verifies the active OTA slot after a reboot without a reply', async ({ page }) => {
  const { ui, messages, errors } = await open(page)
  await ui.getByText('Firmware').tap()
  await ui.locator('input[type=file]').setInputFiles({
    name: 'obd2_adapter.bin',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from([233, 1, 2]),
  })
  await ui.getByText('Install and restart').tap()
  await ui.getByText('Continue').tap()
  await expect(ui.getByRole('status').filter({ hasText: 'Firmware verified' })).toBeVisible()
  await expect(ui.getByText('Firmware updated. Running ota_1.')).toBeVisible({ timeout: 10000 })
  expect(messages.slice(-3)).toEqual(['AT+OTACOMMIT', 'AT+RST', 'AT+OTA?'])
  expect(errors).toEqual([])
})

test('Remote shows live statistics only while enabled', async ({ page }) => {
  const { ui, answers, errors, messages } = await open(page)
  await ui.getByRole('button', { name: 'Remote' }).tap()
  const field = ui.getByLabel('WebSocket URL')
  const enable = ui.getByRole('button', { name: 'Enable Remote' })
  await expect(field).toHaveValue('')
  await expect(enable).toBeDisabled()
  await expect(ui.locator('form button')).toHaveCount(1)
  await expect(ui.locator('form p, .remote-status')).toHaveCount(0)
  for (const invalid of ['http://host', 'ws://host:0', 'ws://host:65536', 'ws://a/b#c']) {
    await field.fill(invalid)
    await expect(enable).toBeDisabled()
  }
  const url = 'wss://garage.trycloudflare.com/adapter/AbC'
  await field.fill(url)
  await enable.tap()
  await expect(ui.getByText('Waiting for server')).toBeVisible()
  expect(messages).toContain('AT+REMOTE=' + url)
  answers.set('AT+REMOTE?', '+REMOTE:CONNECTED,' + url + '\r+REMOTESTATS:3661,2048,13,2')
  await expect(ui.locator('.remote-status').getByText('Connected')).toBeVisible()
  await expect(ui.locator('.remote-status dd')).toHaveText(['01:01:01', '2.0 KiB', '13 B', '2'])
  answers.set('AT+REMOTE?', '+REMOTE:CONNECTED,' + url + '\r+REMOTESTATS:3662,2048,16,2')
  await expect(ui.getByText('01:01:02')).toBeVisible()
  await expect(field).not.toBeEditable()
  answers.set('AT+REMOTE?', '+REMOTE:PAUSED,' + url)
  await ui.getByRole('button', { name: 'Resume Remote' }).tap()
  await expect(ui.getByText('Waiting for server')).toBeVisible()
  await ui.getByRole('button', { name: 'Disable Remote' }).tap()
  await expect(ui.locator('.remote-status')).toHaveCount(0)
  await expect(field).toHaveValue(url)
  expect(messages).toContain('AT+REMOTE=0')
  const count = messages.length
  await field.fill('ws://192.168.0.42:35001/adapter')
  await page.waitForTimeout(1200)
  expect(messages).toHaveLength(count)
  await enable.tap()
  await expect(ui.getByText('Waiting for server')).toBeVisible()
  expect(messages).toContain('AT+REMOTE=ws://192.168.0.42:35001/adapter')
  expect(errors).toEqual([])
})
