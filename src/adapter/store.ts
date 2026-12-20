import { appendReply, type Exchange } from './terminal'
import { loadApps, saveApps, type AppList } from './apps'
import { readRemote, type RemoteSettings } from './remote'
import { Link } from './socket'
import {
  bootSlot,
  networks,
  readAccessPoint,
  readMdns,
  type AccessPointSettings,
  readIdentity,
  type Identity,
  type InstalledApp,
  type Network,
} from './codec'
import { readHardware, type Hardware } from './hardware'

export const screens = {
  wifi: 'Wi-Fi',
  access: 'Access point',
  mdns: 'mDNS',
  remote: 'Remote',
  can: 'CAN',
  lin: 'LIN',
  led: 'LED',
  identity: 'Identity',
  terminal: 'Terminal',
  firmware: 'Firmware',
} as const
type SettingsPage = keyof typeof screens | 'menu'
type Page = SettingsPage | 'apps'

function depth(page: Page): number {
  return page === 'apps' ? 0 : page === 'menu' ? 1 : 2
}

interface View {
  page: Page
  apps: AppList | null
  direction: 'forward' | 'back' | null
  online: boolean
  recovery: boolean
  busy: boolean
  notice: string
  error: boolean
  terminal: boolean
  log: readonly Exchange[]
  accessPoint: AccessPointSettings | null
  nearby: Network[] | null
  ap: boolean
  address: string
  defaultAddress: string
  defaultApName: string
  remote: RemoteSettings | null
  identity: Identity | null
  hardware: Hardware | null
}

const initial: View = {
  page: 'apps',
  apps: null,
  direction: null,
  online: false,
  recovery: false,
  busy: false,
  notice: 'Connecting…',
  error: false,
  terminal: false,
  log: [],
  accessPoint: null,
  nearby: null,
  ap: false,
  address: '',
  defaultAddress: '',
  defaultApName: '',
  remote: null,
  identity: null,
  hardware: null,
}

export class Store {
  readonly link: Link
  private view = initial
  private readonly listeners = new Set<() => void>()
  private timer: number | undefined
  private remotePoll: Promise<void> | null = null
  private generation = 0
  private previousSlot: string | null = null
  private sequence = 0
  private loading = false
  constructor(
    origin: URL,
    private readonly claim?: string,
  ) {
    this.link = new Link(
      origin,
      (chunk) => {
        this.update({ log: appendReply(this.view.log, chunk) })
      },
      claim,
    )
  }
  sendCommand(command: string): void {
    this.run(async () => {
      if (command.trim() === '' || /[\r\n]/u.test(command)) {
        throw Error('Enter one command.')
      }
      const entry = { id: ++this.sequence, command, raw: '' }
      this.update({ terminal: true, log: [...this.view.log.slice(-99), entry] })
      const reply = await this.link.exchange(command, true)
      if (command.trim().toUpperCase() === 'AT+RST' && reply.includes('OK')) {
        this.reconnect('Restarting…')
      }
    })
  }
  snapshot = (): View => this.view
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }
  update(patch: Partial<View>): void {
    this.view = { ...this.view, ...patch }
    for (const listener of this.listeners) {
      listener()
    }
  }
  message(notice: string, error = false): void {
    this.update({ notice, error })
  }
  open(page: SettingsPage): void {
    // Leave both URLs unchanged. The browser's Back gesture traverses these same screens.
    history.pushState(page, '')
    this.navigate(page)
  }
  private restore = (event: PopStateEvent): void => {
    const state: unknown = event.state
    const page = Object.keys(screens).find((id): id is keyof typeof screens => id === state)
    this.navigate(page ?? (state === 'menu' ? 'menu' : 'apps'))
  }
  private navigate(page: Page): void {
    const previous = this.view.page
    if (page === previous) {
      return
    }
    const direction = depth(page) > depth(previous) ? 'forward' : 'back'
    window.scrollTo(0, 0)
    this.update({
      page,
      direction,
      apps: null,
      hardware: null,
      remote: null,
      identity: null,
      nearby: null,
      accessPoint: null,
      address: '',
      defaultAddress: '',
      defaultApName: '',
    })
    this.loading = true
    if (this.view.terminal) {
      this.link.interrupt()
    }
    if (this.view.online && !this.view.busy) {
      this.run(() => this.load())
    }
  }
  private loaded(patch: Partial<View>): void {
    if (!this.loading) {
      this.update(patch)
    }
  }
  async scanWifi(): Promise<void> {
    const reply = await this.link.ok('AT+CWLAP')
    this.loaded({ nearby: networks(reply) })
  }

  async restartFirmware(previous: string): Promise<void> {
    const notice = 'Firmware verified. The adapter is restarting…'
    this.previousSlot = previous
    this.message(notice)
    // A reboot can drop the final reply without closing the browser socket.
    const generation = this.generation
    this.timer = window.setTimeout(() => {
      this.reconnect(notice)
    }, 3000)
    try {
      await this.link.ok('AT+RST')
    } finally {
      if (generation === this.generation) {
        this.reconnect(notice)
      }
    }
  }

  private async load(): Promise<void> {
    this.loading = false
    const page = this.view.page
    if (page === 'firmware' && this.previousSlot !== null) {
      const active = bootSlot(await this.link.ok('AT+OTA?'))
      const switched = active !== this.previousSlot
      this.previousSlot = null
      this.loaded({
        notice: switched
          ? 'Firmware updated. Running ' + active + '.'
          : 'The adapter is still running the previous firmware. Check OTA status.',
        error: !switched,
      })
    } else if (page === 'apps') {
      this.loaded({ apps: await loadApps(this.link) })
    } else if (page === 'wifi' || page === 'access') {
      const mode = await this.link.ok('AT+CWMODE?')
      this.loaded({ ap: mode.includes('+CWMODE:2') })
      if (page !== this.view.page) {
        return
      }
    }
    if (page === 'wifi' || page === 'mdns') {
      const address = readMdns(await this.link.ok('AT+MDNS?'))
      if (page === 'mdns') {
        const reply = await this.link.exchange('AT+MDNSDEFAULT?')
        if (!reply.includes('+MDNS:')) {
          this.message('Update the adapter firmware to change its local address.', true)
          return
        }
        this.loaded({ address, defaultAddress: readMdns(reply) })
      } else {
        this.loaded({ address })
        if (this.view.nearby === null && page === this.view.page) {
          await this.scanWifi()
        }
      }
    } else if (page === 'access') {
      const accessPoint = readAccessPoint(await this.link.exchange('AT+CWSAP?'))
      const reply = await this.link.exchange('AT+CWSAPDEFAULT?')
      const defaultApName = reply.includes('+CWSAP:') ? readAccessPoint(reply).name : ''
      this.loaded({ accessPoint, defaultApName })
    } else if (page === 'remote') {
      this.loaded({ remote: readRemote(await this.link.exchange('AT+REMOTE?')) })
    } else if (page === 'identity') {
      const identity = readIdentity(await this.link.exchange('AT+ID?'))
      this.loaded({ identity })
    } else if (page === 'can' || page === 'lin' || page === 'led') {
      const hardware = await readHardware((line) => this.link.exchange(line))
      this.loaded({ hardware })
    }
  }

  async editApps(previous: AppList, items: InstalledApp[]): Promise<void> {
    await this.execute(async () => {
      const apps = await saveApps(this.link, previous, items)
      this.update({ apps })
    })
  }

  refreshRemote(): void {
    if (
      this.view.page !== 'remote' ||
      !this.view.online ||
      this.view.busy ||
      this.remotePoll !== null ||
      this.view.remote === null ||
      this.view.remote.status === 'OFF'
    ) {
      return
    }
    const generation = this.generation
    const current = () =>
      generation === this.generation && this.view.page === 'remote' && !this.view.busy
    this.remotePoll = this.link
      .exchange('AT+REMOTE?')
      .then((reply) => {
        if (current()) {
          this.update({ remote: readRemote(reply) })
        }
      })
      .catch(() => {
        if (current()) {
          this.reconnect('Cannot read Remote status. Reconnecting…')
        }
      })
      .finally(() => {
        this.remotePoll = null
      })
  }

  private async execute(work: () => Promise<void>): Promise<void> {
    if (this.view.busy || !this.view.online) {
      throw Error('Wait for the adapter to be ready.')
    }
    const generation = this.generation
    this.update({ busy: true, notice: '', error: false })
    try {
      // The command link accepts only one request at a time.
      if (this.remotePoll !== null) {
        await this.remotePoll
        if (generation !== this.generation) {
          return
        }
      }
      await work()
    } finally {
      if (this.generation === generation) {
        this.update({ busy: false, terminal: false })
        if (this.loading) {
          this.run(() => this.load())
        }
      }
    }
  }

  run(work: () => Promise<void>): void {
    if (this.view.busy || !this.view.online) {
      return
    }
    const generation = this.generation
    void this.execute(work).catch((e: unknown) => {
      if (this.generation === generation) {
        this.message(e instanceof Error ? e.message : 'Unexpected error.', true)
      }
    })
  }

  private connect = (): void => {
    try {
      this.link.open(
        () => {
          this.update({ online: true, recovery: false })
          this.run(() => this.load())
        },
        (code) => {
          if (code === 4001) {
            this.resetConnection('Disconnected by another session. Reload to reconnect.')
            this.update({ error: true })
            return
          }
          if (this.previousSlot !== null && this.view.page === 'firmware' && this.view.online) {
            this.reconnect('Firmware verified. The adapter is restarting…')
            return
          }
          const refused = !this.view.online
          this.reconnect(
            this.view.online || this.view.notice === 'Connecting…'
              ? 'Adapter busy or unavailable. Reconnecting…'
              : this.view.notice,
            refused && this.claim !== undefined,
          )
        },
      )
    } catch {
      this.message('The browser blocked access to the adapter.', true)
    }
  }
  private resetConnection(notice: string, recovery = false): void {
    this.stop()
    this.update({
      online: false,
      recovery,
      busy: false,
      terminal: false,
      notice,
      apps: null,
      error: false,
      hardware: null,
      remote: null,
      identity: null,
      accessPoint: null,
      address: '',
      defaultAddress: '',
      defaultApName: '',
    })
  }
  reconnect(notice: string, recovery = false): void {
    this.resetConnection(notice, recovery)
    this.timer = window.setTimeout(this.connect, 2500)
  }
  stop(): void {
    this.generation++
    window.clearTimeout(this.timer)
    this.link.close()
  }
  start(): () => void {
    this.connect()
    window.addEventListener('popstate', this.restore)
    window.addEventListener('pagehide', this.hide)
    window.addEventListener('pageshow', this.show)
    return () => {
      window.removeEventListener('popstate', this.restore)
      window.removeEventListener('pagehide', this.hide)
      window.removeEventListener('pageshow', this.show)
      this.stop()
    }
  }
  private hide = (): void => {
    this.stop()
  }
  private show = (e: PageTransitionEvent): void => {
    if (e.persisted) {
      this.update({ online: false, busy: false, terminal: false, apps: null })
      this.connect()
    }
  }
}
export interface ScreenProps {
  store: Store
  view: View
}
