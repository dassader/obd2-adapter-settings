export const utf8 = new TextEncoder()
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })

export function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

export function field(reply: string, name: string): string {
  const prefix = '+' + name + ':'
  const value = reply
    .split(/[\r\n]+/u)
    .find((line) => line.startsWith(prefix))
    ?.slice(prefix.length)
  if (value === undefined || !/^(?:[\da-f]{2})*$/iu.test(value)) {
    throw Error('Invalid ' + name + ' response.')
  }
  return decoder.decode(Uint8Array.from(value.match(/../gu) ?? [], (pair) => parseInt(pair, 16)))
}

// The board stores one ASCII character per icon, including legacy IDs 0–9.
const iconRadix = 36

export interface InstalledApp {
  name: string
  url: string
  icon?: number
}
export function readApps(reply: string): InstalledApp[] {
  return parseApps(field(reply, 'APPS'))
}

// Match the firmware's FNV-1a IDs for the exact bytes saved on the board.
export function appId(url: string): string {
  let hash = 14695981039346656037n
  for (const byte of utf8.encode(url)) {
    hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * 1099511628211n)
  }
  return hash.toString(16).padStart(16, '0')
}

export function parseApps(list: string): InstalledApp[] {
  if (list === '') {
    return []
  }
  return list.split('\n').map((row) => {
    const [name, url, icon, ...rest] = row.split('\t')
    if (
      name === undefined ||
      name === '' ||
      url === undefined ||
      url === '' ||
      rest.length > 0 ||
      (icon !== undefined && !/^[0-9a-z]$/u.test(icon))
    ) {
      throw Error('Cannot read the app list.')
    }
    return icon === undefined ? { name, url } : { name, url, icon: parseInt(icon, iconRadix) }
  })
}

export function appCommand(apps: InstalledApp[], adapter: string, settings: string): string {
  return 'AT+APPS=' + hex(utf8.encode(appListText(apps, adapter, settings)))
}

export function appListText(apps: InstalledApp[], adapter: string, settings: string): string {
  const seen = new Set<string>()
  const rows = apps.map(({ name, url, icon }) => {
    const link = new URL(url)
    if (
      /[\p{Cc} ]/u.test(url) ||
      !['http:', 'https:'].includes(link.protocol) ||
      link.origin === adapter ||
      link.href.split('#')[0] === settings.split('#')[0] ||
      link.username !== '' ||
      link.password !== ''
    ) {
      throw Error('Use an external HTTP(S) URL without credentials.')
    }
    if (seen.has(link.href)) {
      throw Error('This app is already installed.')
    }
    seen.add(link.href)
    if (name.trim() === '' || name.length > 80 || /\p{Cc}/u.test(name)) {
      throw Error('Use a name of up to 80 characters.')
    }
    if (icon !== undefined && (!Number.isInteger(icon) || icon < 0 || icon >= iconRadix)) {
      throw Error('Choose a valid icon.')
    }
    return name + '\t' + url + (icon === undefined ? '' : '\t' + icon.toString(iconRadix))
  })
  const text = rows.join('\n')
  if (utf8.encode(text).length > 2000) {
    throw Error('The app list is full. Remove an app or shorten the URL.')
  }
  return text
}

export const identityKeys = ['ATI', 'STI', 'STMFR'] as const
export type Identity = Record<(typeof identityKeys)[number], string>
export const defaults: Identity = { ATI: 'ESP32', STI: 'ESP32', STMFR: '' }
export function readIdentity(reply: string): Identity {
  return { ATI: field(reply, 'ATI'), STI: field(reply, 'STI'), STMFR: field(reply, 'STMFR') }
}
export function identityEdits(
  current: Identity,
  draft: Identity,
): { key: keyof Identity; command: string }[] {
  return identityKeys
    .filter((key) => current[key] !== draft[key])
    .map((key) => {
      const bytes = utf8.encode(draft[key])
      const limit = key === 'STMFR' ? 47 : 31
      if (bytes.length > limit || /\p{Cc}/u.test(draft[key])) {
        throw Error(
          key + ' accepts up to ' + String(limit) + ' UTF-8 bytes without control characters.',
        )
      }
      return { key, command: 'AT+ID=' + key + ',' + hex(bytes) }
    })
}

export function quoted(value: string, password = false): string {
  const bytes = utf8.encode(value)
  if (
    password
      ? bytes.length > 63 || (bytes.length > 0 && bytes.length < 8)
      : bytes.length === 0 || bytes.length > 32
  ) {
    throw Error(
      password ? 'Use 8 to 63 bytes for the password.' : 'Use 1 to 32 bytes for the network name.',
    )
  }
  let text = '"'
  for (const byte of bytes) {
    if (byte < 32 || byte === 127) {
      throw Error('Invalid network character.')
    }
    const c = String.fromCharCode(byte)
    text += byte > 127 ? '\\x' + byte.toString(16) : ('\\",'.includes(c) ? '\\' : '') + c
  }
  return text + '"'
}

export interface Network {
  name: string
  rssi: number
  open: boolean
  channel: number | null
}

function decodeSsid(encoded: string): string {
  const raw = encoded.replace(
    /\\(?:x([\da-f]{2})|(.))/giu,
    (_: string, code: string | undefined, c: string) =>
      code === undefined ? c : String.fromCharCode(parseInt(code, 16)),
  )
  return decoder.decode(Uint8Array.from(raw, (c) => c.charCodeAt(0)))
}

export interface AccessPointSettings {
  name: string
  channel: number
}

export function readAccessPoint(reply: string): AccessPointSettings {
  const match = /(?:^|[\r\n])\+CWSAP:"((?:\\.|[^"\\])+)","",(1[01]|[1-9]),0(?:[\r\n]|$)/u.exec(
    reply,
  )
  if (match?.[1] === undefined) {
    throw Error('Cannot read the access point settings. Check the adapter firmware.')
  }
  return { name: decodeSsid(match[1]), channel: Number(match[2]) }
}

export function networks(reply: string): Network[] {
  const names = new Map<string, Network>()
  for (const [, auth, encoded, signal, channel] of reply.matchAll(
    /\+CWLAP:\((\d+),"((?:\\.|[^"\\])*)",(-?\d+),(?:"[^"]*",(\d+))?/gu,
  )) {
    if (encoded === undefined || encoded === '' || signal === undefined || signal === '') {
      continue
    }
    let name: string
    try {
      name = decodeSsid(encoded)
    } catch {
      // Ignore names that cannot be sent back to the adapter as UTF-8.
      continue
    }
    const rssi = Number(signal)
    const prior = names.get(name)
    if (!prior || prior.rssi < rssi) {
      names.set(name, {
        name,
        rssi,
        open: auth === '0',
        channel: channel === undefined ? null : Number(channel),
      })
    }
  }
  return Array.from(names.values()).sort((a, b) => b.rssi - a.rssi)
}

export function mdnsLabel(value: string): string | null {
  const name = value.trim().replace(/\.local$/iu, '')
  return /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/u.test(name) ? name.toLowerCase() : null
}

export function readMdns(reply: string): string {
  const address = /(?:^|[\r\n])\+MDNS:([A-Za-z0-9-]+)\.local(?:[\r\n]|$)/u.exec(reply)
  const label = mdnsLabel(address?.[1] ?? '')
  if (label === null) {
    throw Error('Cannot read the local address. Check the adapter firmware.')
  }
  return label + '.local'
}

export function bootSlot(reply: string): string {
  const slots = /(?:^|[\r\n])\+OTABOOT:(ota_[01]),(ota_[01])(?:[\r\n]|$)/u.exec(reply)
  if (slots?.[1] === undefined || slots[1] !== slots[2]) {
    throw Error('Could not confirm the active firmware. Check OTA status.')
  }
  return slots[1]
}
