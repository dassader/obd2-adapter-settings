import { appendReply, replyText } from '../src/adapter/terminal'
import { describe, expect, it, vi } from 'vitest'
import { createHash } from 'node:crypto'
import {
  bootSlot,
  field,
  hex,
  appCommand,
  appId,
  parseApps,
  readApps,
  identityEdits,
  defaults,
  readIdentity,
  readAccessPoint,
  readMdns,
  mdnsLabel,
  quoted,
  networks,
  utf8,
} from '../src/adapter/codec'
import { adapterOrigin } from '../src/adapter/socket'
import { profile, portsFrom, portNames, readHardware, restoreBus } from '../src/adapter/hardware'
import { upload } from '../src/adapter/firmware'

const origin = 'http://192.168.4.1'
const settings = 'http://host.local:8087/'
describe('launcher', () => {
  it('requires an origin from the parent frame', () => {
    expect(adapterOrigin(origin)?.host).toBe('192.168.4.1')
    expect(adapterOrigin('http://adapter.local:8000')?.host).toBe('adapter.local:8000')
    for (const value of [
      '',
      'null',
      'file:///',
      'http://u:p@host',
      'https://host/path',
      'javascript:alert(1)',
    ]) {
      expect(adapterOrigin(value)).toBeNull()
    }
  })
  it('round trips UTF-8 and reserved characters', () => {
    const list = [{ name: 'Данные <app>', url: 'https://tool.example/Path?A=1#B' }]
    const command = appCommand(list, origin, settings)
    expect(readApps('+APPS:' + command.slice(8) + '\r\r>')).toEqual(list)
    expect(appCommand([], origin, settings)).toBe('AT+APPS=')
  })
  it('matches firmware bookmarks and supports legacy rows mixed with icons', () => {
    const url = 'https://example.com/a'
    expect(appId(url)).toBe('046a4934057f51cf')
    const list = [
      { name: 'One', url },
      { name: 'Two', url: url + 'b', icon: 9 },
    ]
    expect(readApps('+APPS:' + appCommand(list, origin, settings).slice(8))).toEqual(list)
    for (const [icon, code] of Array.from('0123456789abcdefghijklmnopqrstuvwxyz').entries()) {
      const row = 'One\t' + url + '\t' + code
      const item = { name: 'One', url, icon }
      expect(parseApps(row)).toEqual([item])
      expect(appCommand([item], origin, settings)).toBe('AT+APPS=' + hex(utf8.encode(row)))
    }
    for (const icon of ['', '00', '10', '-1', '9\textra', 'aa', 'A', '@']) {
      expect(() => parseApps('One\t' + url + '\t' + icon)).toThrow()
    }
    expect(() => appCommand([{ name: 'One', url, icon: 36 }], origin, settings)).toThrow()
  })
  it('rejects unsafe or oversized app lists', () => {
    for (const url of [
      'javascript:foo',
      origin,
      settings + '#test',
      'http://a:b@test/',
      'https://example.com/' + 'a'.repeat(2000),
    ]) {
      expect(() => appCommand([{ name: 'Test', url }], origin, settings)).toThrow()
    }
  })
})
describe('identity', () => {
  it('decodes empty fields and preserves spaces', () => {
    const name = '  Номер 1 '
    expect(readIdentity('+ATI:41\r+STI:' + hex(utf8.encode(name)) + '\r+STMFR:\r>')).toEqual({
      ATI: 'A',
      STI: name,
      STMFR: '',
    })
    expect(identityEdits({ ...defaults, STMFR: name }, defaults)).toEqual([
      { key: 'STMFR', command: 'AT+ID=STMFR,' },
    ])
  })
  it('checks byte limits, malformed hex and invalid UTF-8', () => {
    for (const bad of ['+ATI:ff', '+ATI:0', '+ATI:zz', '?']) {
      expect(() => field(bad, 'ATI')).toThrow()
    }
    expect(() => identityEdits(defaults, { ...defaults, ATI: 'я'.repeat(16) })).toThrow()
  })
})
describe('Wi-Fi', () => {
  it('reads the fallback AP with escaped SSID bytes and a validated channel', () => {
    const name = '  Я, "van" \\'
    expect(readAccessPoint('AT+CWSAP?\r+CWSAP:' + quoted(name) + ',"",11,0\rOK\r>')).toEqual({
      name,
      channel: 11,
    })
    for (const invalid of [
      '?',
      '+CWSAP:"","",1,0',
      '+CWSAP:"test","",12,0',
      '+CWSAP:"test","",0,0',
    ]) {
      expect(() => readAccessPoint(invalid)).toThrow()
    }
  })
  it('handles scan escaping and duplicate SSIDs', () => {
    expect(
      networks(
        '+CWLAP:(3,"a\\,b",-82,"00",6)\r+CWLAP:(0,"\\xD0\\xAF",-30,"00",2)\r+CWLAP:(3,"a\\,b",-52,"00",11)\r+CWLAP:(0,"",-29,"00",4)',
      ),
    ).toEqual([
      { name: 'Я', open: true, rssi: -30, channel: 2 },
      { name: 'a,b', open: false, rssi: -52, channel: 11 },
    ])
    expect(quoted('Я,"\\')).toBe('"\\xd0\\xaf\\,\\"\\\\"')
    expect(() => quoted('1234567', true)).toThrow()
    expect(() => quoted('a\rb')).toThrow()
  })
})
it('uses advertised drivers and pins and rejects pin conflicts', async () => {
  const text = 'TWAI,21,17;RMT,1,16'
  const replies = new Map([
    ['AT+HWDRIVERS?', 'CAN,TWAI,2;LIN,RMT,2'],
    ['AT+HWPINS?', '1,16,17,21'],
  ])
  const hw = await readHardware((cmd) =>
    Promise.resolve(cmd + '\r' + (replies.get(cmd) ?? text) + '\r>'),
  )
  const ports = portsFrom(text, hw)
  expect(profile(ports)).toBe(text)
  const edited = portsFrom('TWAI,17,21;RMT,16,1', hw)
  expect(profile(restoreBus(edited, hw, 'CAN'))).toBe('TWAI,21,17;RMT,16,1')
  expect(profile(restoreBus(edited, hw, 'LIN'))).toBe('TWAI,17,21;RMT,1,16')
  expect(portNames(ports, hw.drivers)).toEqual(['CAN1', 'LIN1'])
  for (const invalid of ['TWAI,1,1', 'BAD,1,16', 'RMT,0,1', 'TWAI,1,16;RMT,16,21']) {
    expect(() => portsFrom(invalid, hw)).toThrow()
  }
})
it('round trips PWM outputs and preserves their order when changing a bus', async () => {
  const defaults = 'TWAI,21,17'
  const replies = new Map([
    ['AT+HWDRIVERS?', 'CAN,TWAI,2;LIN,RMT,2;LED,PWM,3'],
    ['AT+HWPINS?', '1,16,17,18,19,20,21,22,23'],
  ])
  const hw = await readHardware((cmd) => Promise.resolve(replies.get(cmd) ?? defaults))
  const text = 'TWAI,17,21;PWM,22;PWM,23;PWM,20'
  const ports = portsFrom(text, hw)
  expect(profile(ports)).toBe(text)
  expect(profile(restoreBus(ports, hw, 'CAN'))).toBe('TWAI,21,17;PWM,22;PWM,23;PWM,20')
  for (const invalid of [
    'PWM,20',
    'TWAI,21,17;PWM,22,23',
    'TWAI,21,17;PWM,1',
    'TWAI,21,17;PWM,21',
    'RMT,18,19;PWM,22;PWM,22',
    text + ';PWM,16',
  ]) {
    expect(() => portsFrom(invalid, hw)).toThrow()
  }
})
describe('firmware', () => {
  it('requires the running and selected partitions to agree', () => {
    expect(bootSlot('+OTABOOT:ota_1,ota_1')).toBe('ota_1')
    expect(() => bootSlot('+OTABOOT:ota_0,ota_1')).toThrow()
    expect(() => bootSlot('ERROR')).toThrow()
  })
  it('checks the digest, write prompts and block boundaries', async () => {
    const image = new Uint8Array(8307).fill(233)
    const sent: (string | Uint8Array)[] = []
    const ok = vi.fn((data: string | Uint8Array) => {
      sent.push(data)
      return Promise.resolve('OK\r>')
    })
    const exchange = vi.fn((header: string | Uint8Array) => {
      sent.push(header)
      return Promise.resolve('>')
    })
    const progress = vi.fn()
    await upload({ ok, exchange, interrupt: vi.fn() }, image, progress)
    const digest = createHash('sha256').update(image).digest('hex')
    expect(sent.map((d) => (typeof d === 'string' ? d : d.length))).toEqual([
      'AT+OTABEGIN=8307,"' + digest + '"',
      'AT+OTAWRITE=0,4096',
      4096,
      'AT+OTAWRITE=4096,4096',
      4096,
      'AT+OTAWRITE=8192,115',
      115,
      'AT+OTACOMMIT',
    ])
    expect(progress).toHaveBeenLastCalledWith(8307)
  })
  it('stops a failed transfer without committing or restarting', async () => {
    const link = {
      ok: vi.fn(() => Promise.resolve('OK\r>')),
      exchange: vi.fn(() => Promise.resolve('ERROR\r>')),
      interrupt: vi.fn(),
    }
    await expect(upload(link, new Uint8Array(10), vi.fn())).rejects.toThrow()
    expect(link.interrupt).toHaveBeenCalledOnce()
    expect(link.ok).toHaveBeenCalledOnce()
  })
})

describe('terminal replies', () => {
  it('hides the echo and prompt while preserving lines, indentation and embedded >', () => {
    const entry = { id: 1, command: 'ATI', raw: '' }
    let log = [entry]
    for (const chunk of ['AT', 'I\r', '\nESP32\r\n   A>B\r', '\r>']) {
      log = appendReply(log, chunk)
    }
    expect(log.map(replyText)).toEqual(['ESP32\n   A>B'])
    expect(replyText({ ...entry, raw: '?\r>' })).toBe('?')
    expect(replyText({ ...entry, raw: 'ATI\r\r>' })).toBe('')
  })
  it('bounds a continuous response and evicts older exchanges first', () => {
    const first = { id: 1, command: 'ATI', raw: 'ESP32' }
    const second = { id: 2, command: 'STREAM', raw: '' }
    const log = appendReply([first, second], 'A'.repeat(33000) + 'B')
    expect(log).toHaveLength(1)
    expect(log[0]?.raw).toHaveLength(32000)
    expect(log[0]?.raw.endsWith('B')).toBe(true)
  })
})

describe('mDNS', () => {
  it('accepts a hostname or a single .local suffix', () => {
    expect(mdnsLabel(' Garage-1.LOCAL ')).toBe('garage-1')
    expect(mdnsLabel('X')).toBe('x')
    expect(mdnsLabel('a'.repeat(63))).toBe('a'.repeat(63))
    expect(readMdns('AT+MDNS?\r+MDNS:garage-1.local\rOK\r>')).toBe('garage-1.local')
  })
  it('rejects broken labels and responses', () => {
    for (const name of [
      '',
      '-x',
      'x-',
      'x y',
      'a.b',
      'x.local.local',
      'é',
      'a_b',
      'a'.repeat(64),
      'x\rAT+RST',
    ]) {
      expect(mdnsLabel(name)).toBeNull()
    }
    for (const value of ['?', 'foo.local', 'x+MDNS:x.local', '+MDNS:x.local/', '+MDNS:a.b.local']) {
      expect(() => readMdns(value)).toThrow()
    }
  })
})
