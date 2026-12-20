import { useEffect, useState, type ReactElement } from 'react'
import { readRemote, remoteStates, validRemoteUrl, type RemoteSettings } from '../adapter/remote'
import type { Store } from '../adapter/store'

interface Props {
  store: Store
  saved: RemoteSettings
  disabled: boolean
}

function duration(seconds: number): string {
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((n) => String(n).padStart(2, '0'))
    .join(':')
}

function bytes(count: number): string {
  if (count < 1024) {
    return String(count) + ' B'
  }
  if (count < 1024 ** 2) {
    return (count / 1024).toFixed(1) + ' KiB'
  }
  return (count / 1024 ** 2).toFixed(1) + ' MiB'
}

function Statistics({ status, stats }: RemoteSettings): ReactElement {
  return (
    <div className="remote-status" data-connected={status === 'CONNECTED'}>
      <div role="status">{remoteStates[status]}</div>
      {stats !== undefined && (
        <dl>
          <dt>Connection time</dt>
          <dd>{duration(stats.seconds)}</dd>
          <dt>Received</dt>
          <dd>{bytes(stats.received)}</dd>
          <dt>Sent</dt>
          <dd>{bytes(stats.sent)}</dd>
          <dt>Reconnects</dt>
          <dd>{stats.reconnects}</dd>
        </dl>
      )}
    </div>
  )
}

export function Remote({ store, saved, disabled }: Props): ReactElement {
  const [draft, setDraft] = useState(saved.url)
  const paused = saved.status === 'PAUSED'
  const enabled = saved.status !== 'OFF' && !paused
  const url = draft.trim()
  const valid = validRemoteUrl(url)
  const invalid = !enabled && url !== '' && !valid

  useEffect(() => {
    if (!enabled) {
      return
    }
    const timer = window.setInterval(() => {
      if (!document.hidden) {
        store.refreshRemote()
      }
    }, 1000)
    return () => {
      window.clearInterval(timer)
    }
  }, [enabled, store])

  function save(value: string) {
    store.run(async () => {
      await store.link.ok('AT+REMOTE=' + (value === '' ? '0' : value))
      const remote = readRemote(await store.link.exchange('AT+REMOTE?'))
      store.update({ remote })
      if (remote.url !== value) {
        throw Error('The adapter returned a different address. Try again.')
      }
      setDraft(value === '' ? saved.url : value)
    })
  }

  return (
    <form
      autoComplete="off"
      onSubmit={(event) => {
        event.preventDefault()
        if (!enabled && valid) {
          save(url)
        }
      }}
    >
      <label htmlFor="remote-url">WebSocket URL</label>
      <input
        id="remote-url"
        type="url"
        value={enabled ? saved.url : draft}
        readOnly={enabled}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        placeholder="ws://192.168.1.10:35001/adapter"
        disabled={disabled}
        aria-invalid={invalid}
        aria-describedby={invalid ? 'remote-help' : undefined}
        onChange={(event) => {
          setDraft(event.target.value)
          store.message('')
        }}
      />
      {invalid && (
        <p id="remote-help" className="name-error">
          Enter a valid ws:// or wss:// URL.
        </p>
      )}
      {saved.status !== 'OFF' && <Statistics {...saved} />}
      <div className="actions page-actions">
        {!enabled && (
          <button className="primary" disabled={disabled || !valid}>
            {paused ? 'Resume Remote' : 'Enable Remote'}
          </button>
        )}
        {(enabled || paused) && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              save('')
            }}
          >
            Disable Remote
          </button>
        )}
      </div>
    </form>
  )
}
