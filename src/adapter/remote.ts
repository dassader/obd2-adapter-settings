export const remoteStates = {
  OFF: 'Remote is off',
  WIFI: 'Waiting for Wi-Fi',
  WAITING: 'Waiting for server',
  CONNECTED: 'Connected',
  PAUSED: 'Paused until restart',
} as const

export interface RemoteSettings {
  status: keyof typeof remoteStates
  url: string
  stats?: { seconds: number; received: number; sent: number; reconnects: number }
}

export function validRemoteUrl(url: string): boolean {
  const parts = /^wss?:\/\/([A-Za-z0-9.-]+)(?::(\d{1,5}))?(?:\/[!-~]*)?$/u.exec(url)
  const host = parts?.[1] ?? ''
  const port = Number(parts?.[2] ?? 80)
  return (
    url.length <= 255 &&
    !/[#<>"\\|]/u.test(url) &&
    port >= 1 &&
    port <= 65535 &&
    host.length <= 127 &&
    host.split('.').every((part) => /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/u.test(part))
  )
}

export function readRemote(reply: string): RemoteSettings {
  const line = reply.split(/[\r\n]+/u).find((row) => row.startsWith('+REMOTE:'))
  if (line === '+REMOTE:OFF') {
    return { status: 'OFF', url: '' }
  }
  const match = /^\+REMOTE:([A-Z]+),(.+)$/u.exec(line ?? '')
  const status = match?.[1]
  const url = match?.[2] ?? ''
  if (
    (status === 'WIFI' || status === 'WAITING' || status === 'CONNECTED' || status === 'PAUSED') &&
    validRemoteUrl(url)
  ) {
    const stats = /(?:^|[\r\n])\+REMOTESTATS:(\d+),(\d+),(\d+),(\d+)(?:[\r\n]|$)/u.exec(reply)
    if (stats === null) {
      return { status, url }
    }
    return {
      status,
      url,
      stats: {
        seconds: Number(stats[1]),
        received: Number(stats[2]),
        sent: Number(stats[3]),
        reconnects: Number(stats[4]),
      },
    }
  }
  throw Error('Cannot read Remote settings. Check the adapter firmware.')
}
