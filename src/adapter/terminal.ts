export interface Exchange {
  id: number
  command: string
  raw: string
}

const limit = 32000

// Keep a streaming reply and the most recent complete exchanges within the log budget.
export function appendReply(log: readonly Exchange[], chunk: string): Exchange[] {
  const last = log.at(-1)
  if (!last) {
    return []
  }
  const raw = (last.raw + chunk).slice(-limit)
  let remaining = limit - raw.length - last.command.length
  let start = log.length - 1
  while (start > 0) {
    const older = log[start - 1]
    if (!older || older.command.length + older.raw.length > remaining) {
      break
    }
    remaining -= older.command.length + older.raw.length
    start--
  }
  return [...log.slice(start, -1), { ...last, raw }]
}

// The echo, CRLF and final prompt can arrive in separate WebSocket frames.
export function replyText({ command, raw }: Exchange): string {
  const response = raw.replace(/\r\n?/gu, '\n')
  const body = response.startsWith(command + '\n') ? response.slice(command.length + 1) : response
  const content = body.replace(/(?:^|\n)>$/u, '')
  let start = 0
  let end = content.length
  while (content[start] === '\n') {
    start++
  }
  while (end > start && content[end - 1] === '\n') {
    end--
  }
  return content.slice(start, end)
}
