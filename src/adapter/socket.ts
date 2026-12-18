import { utf8 } from './codec'

export function adapterOrigin(name: string): URL | null {
  try {
    const url = new URL(name)
    return ['http:', 'https:'].includes(url.protocol) && url.origin === name ? url : null
  } catch {
    return null
  }
}

interface Pending {
  reply: string
  terminal: boolean
  finish: (reason?: Error) => void
}

export class Link {
  private socket: WebSocket | null = null
  private pending: Pending | null = null
  private readonly decoder = new TextDecoder()
  constructor(
    readonly origin: URL,
    private readonly log: (chunk: string) => void,
    private claim = '',
  ) {}

  open(connected: () => void, disconnected: (code: number) => void): void {
    this.close()
    const url = new URL('/ws', this.origin)
    url.protocol = this.origin.protocol === 'https:' ? 'wss:' : 'ws:'
    if (/^[0-9]{1,10}$/u.test(this.claim)) {
      url.searchParams.set('claim', this.claim)
    }
    const ws = new WebSocket(url)
    this.socket = ws
    ws.binaryType = 'arraybuffer'
    ws.onopen = () => {
      this.claim = ''
      connected()
    }
    ws.onclose = (event) => {
      this.close()
      disconnected(event.code)
    }
    ws.onmessage = ({ data }: MessageEvent<unknown>) => {
      if (typeof data !== 'string' && !(data instanceof ArrayBuffer)) {
        return
      }
      const chunk = typeof data === 'string' ? data : this.decoder.decode(data, { stream: true })
      const p = this.pending
      if (!p) {
        return
      }
      if (p.terminal) {
        this.log(chunk)
      }
      p.reply = (p.reply + chunk).slice(-16384)
      if (/(?:^|[\r\n])>$/u.test(p.reply)) {
        p.finish()
      }
    }
  }

  close(): void {
    this.pending?.finish(Error('Connection lost.'))
    if (this.socket) {
      this.socket.onopen = this.socket.onmessage = this.socket.onclose = null
      this.socket.close()
      this.socket = null
    }
    this.decoder.decode()
  }

  interrupt(): void {
    this.socket?.close()
  }

  exchange(data: string | Uint8Array<ArrayBuffer>, terminal = false): Promise<string> {
    return new Promise((resolve, reject) => {
      const ws = this.socket
      if (ws?.readyState !== WebSocket.OPEN) {
        throw Error('The adapter is not connected.')
      }
      if (this.pending) {
        throw Error('A command is already running.')
      }
      if (typeof data === 'string' && utf8.encode(data).length >= 4096) {
        throw Error('Command too long.')
      }
      const timer = terminal
        ? undefined
        : window.setTimeout(() => {
            this.pending?.finish(Error('The request timed out. Check the connection.'))
            ws.close()
          }, 30000)
      const pending: Pending = {
        reply: '',
        terminal,
        finish: (reason) => {
          window.clearTimeout(timer)
          this.pending = null
          if (reason) {
            reject(reason)
          } else {
            resolve(pending.reply)
          }
        },
      }
      this.pending = pending
      try {
        ws.send(typeof data === 'string' ? data + '\r' : data)
      } catch {
        pending.finish(Error('Could not send the command.'))
        ws.close()
      }
    })
  }

  async ok(data: string | Uint8Array<ArrayBuffer>): Promise<string> {
    const reply = await this.exchange(data)
    if (!/(?:^|[\r\n])OK[\r\n]+>$/u.test(reply)) {
      throw Error(
        reply.includes('BUS BUSY')
          ? 'The bus is busy.'
          : 'The adapter rejected the request. Check your settings.',
      )
    }
    return reply
  }
}
