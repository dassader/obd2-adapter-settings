import { memo, useLayoutEffect, useRef, useState, type ReactElement } from 'react'
import { ArrowUp, MessagesSquare, Square } from 'lucide-react'
import type { ScreenProps } from '../adapter/store'
import { replyText, type Exchange } from '../adapter/terminal'

const Conversation = memo(function Conversation({
  entry,
  running,
}: {
  entry: Exchange
  running: boolean
}) {
  const text = replyText(entry)
  return (
    <div className="exchange">
      <div className="command">{entry.command}</div>
      {text !== '' && <pre className="reply">{text}</pre>}
      {running && (
        <span className="receiving" aria-label="Receiving response">
          •••
        </span>
      )}
    </div>
  )
})

export function Terminal({ store, view }: ScreenProps): ReactElement {
  const [line, setLine] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const log = useRef<HTMLDivElement>(null)
  const follow = useRef(true)
  useLayoutEffect(() => {
    const el = log.current
    if (el && follow.current) {
      el.scrollTop = el.scrollHeight
    }
  }, [view.log, view.terminal])
  const canSend = view.online && !view.busy && line.trim() !== ''
  return (
    <>
      <div
        id="log"
        className="chat"
        role="log"
        aria-label="Terminal history"
        ref={log}
        onScroll={(e) => {
          const el = e.currentTarget
          follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 32
        }}
      >
        {view.log.length === 0 && (
          <div className="chat-empty">
            <MessagesSquare aria-hidden="true" size={40} strokeWidth={1.6} />
            <strong>No messages yet</strong>
            <p>
              Send <code>ATI</code> to read the adapter name.
            </p>
          </div>
        )}
        {view.log.map((entry, i) => (
          <Conversation
            key={entry.id}
            entry={entry}
            running={view.terminal && i === view.log.length - 1}
          />
        ))}
      </div>
      <form
        id="console"
        className="composer"
        autoComplete="off"
        onSubmit={(e) => {
          e.preventDefault()
          if (!canSend) {
            return
          }
          follow.current = true
          store.sendCommand(line)
          setLine('')
          input.current?.focus()
        }}
      >
        <input
          ref={input}
          id="line"
          aria-label="Command"
          placeholder="Enter a command"
          autoCapitalize="none"
          autoCorrect="off"
          enterKeyHint="send"
          spellCheck={false}
          value={line}
          onChange={(e) => {
            setLine(e.target.value)
          }}
        />
        {view.terminal ? (
          <button
            key="stop"
            id="stop"
            type="button"
            aria-label="Stop"
            onClick={() => {
              store.reconnect('Stopped. Reconnecting…')
            }}
          >
            <Square size={16} fill="currentColor" aria-hidden="true" />
          </button>
        ) : (
          <button key="send" type="submit" disabled={!canSend} aria-label="Send">
            <ArrowUp size={23} strokeWidth={2.6} aria-hidden="true" />
          </button>
        )}
      </form>
    </>
  )
}
