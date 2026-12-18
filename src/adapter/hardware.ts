export interface Driver {
  type: string
  name: string
  limit: number
}
export interface Port {
  driver: string
  tx: string
  rx: string
}
export interface Hardware {
  drivers: Driver[]
  pins: string[]
  defaults: string
  active: string
  saved: string
}
export function portPins(ports: Port[]): string[] {
  return ports.flatMap((p) => (p.driver === 'PWM' ? [p.tx] : [p.tx, p.rx]))
}
export function profile(ports: Port[]): string {
  return ports.map((p) => [p.driver, ...portPins([p])].join(',')).join(';')
}
export function portsFrom(text: string, hw: Hardware): Port[] {
  const ports = text.split(';').map((row) => {
    const [driver, tx, rx, ...extra] = row.split(',')
    if (
      driver === undefined ||
      driver === '' ||
      tx === undefined ||
      tx === '' ||
      extra.length > 0 ||
      !hw.drivers.some((d) => d.name === driver) ||
      !hw.pins.includes(tx) ||
      (driver === 'PWM'
        ? rx !== undefined || tx === '1'
        : rx === undefined || rx === '' || !hw.pins.includes(rx))
    ) {
      throw Error('Unsupported hardware configuration.')
    }
    return { driver, tx, rx: rx ?? '' }
  })
  const used = portPins(ports)
  if (
    ports.every((p) => p.driver === 'PWM') ||
    new Set(used).size !== used.length ||
    hw.drivers.some((d) => ports.filter((p) => p.driver === d.name).length > d.limit)
  ) {
    throw Error('Check port limits and select a different GPIO for each pin.')
  }
  return ports
}
// AT+HW always writes the full profile. Preserve the other drivers' pins and order.
export function busPorts(ports: Port[], drivers: Driver[], type: string): Port[] {
  return ports.filter((port) => drivers.some((d) => d.name === port.driver && d.type === type))
}
export function restoreBus(ports: Port[], hw: Hardware, type: string): Port[] {
  const defaults = busPorts(portsFrom(hw.defaults, hw), hw.drivers, type)
  const current = busPorts(ports, hw.drivers, type)
  const restored = ports.flatMap((port) => {
    const index = current.indexOf(port)
    if (index < 0) {
      return [port]
    }
    const replacement = defaults[index]
    return replacement ? [replacement] : []
  })
  return restored.concat(defaults.slice(current.length))
}

export function portNames(ports: Port[], drivers: Driver[]): string[] {
  const counts = new Map<string, number>()
  return ports.map((p) => {
    const type = drivers.find((d) => d.name === p.driver)?.type ?? p.driver
    const n = (counts.get(type) ?? 0) + 1
    counts.set(type, n)
    return (type === 'LED' ? 'LED ' : type) + String(n)
  })
}
export async function readHardware(send: (line: string) => Promise<string>): Promise<Hardware> {
  async function query(command: string) {
    const line = (await send(command))
      .split(/[\r\n]+/u)
      .find((s) => s !== '' && s !== command && s !== '>' && s !== 'OK')
    if (line === undefined || line === '' || ['ERROR', 'BUS BUSY', '?'].includes(line)) {
      throw Error('Could not read hardware settings.')
    }
    return line
  }
  const drivers = (await query('AT+HWDRIVERS?')).split(';').map((row) => {
    const [type, name, count] = row.split(',')
    const limit = Number(count)
    if (
      type === undefined ||
      type === '' ||
      name === undefined ||
      name === '' ||
      !Number.isSafeInteger(limit) ||
      limit < 1
    ) {
      throw Error('Invalid driver list.')
    }
    return { type, name, limit }
  })
  const pins = (await query('AT+HWPINS?')).split(',')
  const defaults = await query('AT+HWDEFAULT?')
  const active = await query('AT+HW?')
  const saved = await query('AT+HWSAVED?')
  const hw = { drivers, pins, defaults, active, saved }
  for (const text of [defaults, active, saved]) {
    portsFrom(text, hw)
  }
  return hw
}
