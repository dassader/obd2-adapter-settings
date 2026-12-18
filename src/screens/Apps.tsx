import { useState, useRef, useEffect, type ReactElement } from 'react'
import {
  Activity,
  Binary,
  Bug,
  CarFront,
  CircuitBoard,
  CodeXml,
  Cpu,
  Database,
  FingerprintPattern,
  Gauge,
  Ghost,
  HatGlasses,
  KeyRound,
  Layers,
  LockKeyholeOpen,
  Pencil,
  Plus,
  Radar,
  RadioTower,
  Settings,
  ShieldCheck,
  Skull,
  Sparkle,
  Terminal,
  Trash2,
  Wifi,
  Wrench,
  X,
  Zap,
} from 'lucide-react'
import { Recovery } from '../Recovery'
import { appId, type InstalledApp } from '../adapter/codec'
import type { ScreenProps } from '../adapter/store'

function Demon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M3.8 10C2.2 8 1.5 5.5 2 2.5c1.7 2.1 3.3 3.1 5.6 3.6a9.6 9.6 0 0 1 8.8 0c2.3-.5 3.9-1.5 5.6-3.6.5 3-.2 5.5-1.8 7.5a8.8 8.8 0 1 1-16.4 0Z" />
      <path d="m7.5 10.8 2.3 1.6m6.7-1.6-2.3 1.6M8.7 16a5.4 5.4 0 0 0 6.6 0" />
    </svg>
  )
}

// Indices are persisted on the adapter. Keep the order stable.
const icons = [
  [Gauge, 'Dashboard', 0],
  [Activity, 'Diagnostics', 1],
  [Terminal, 'Console', 2],
  [CarFront, 'Car', 3],
  [Wifi, 'Wireless', 4],
  [Cpu, 'Chip', 5],
  [Layers, 'Layers', 6],
  [Database, 'Database', 7],
  [Settings, 'Settings', 8],
  [Wrench, 'Tools', 9],
  [KeyRound, 'Key', 5],
  [LockKeyholeOpen, 'Unlock', 1],
  [FingerprintPattern, 'Fingerprint', 4],
  [ShieldCheck, 'Shield', 6],
  [Radar, 'Radar', 10],
  [HatGlasses, 'Hacker', 10],
  [Skull, 'Skull', 11],
  [Demon, 'Demon', 12],
  [Ghost, 'Ghost', 2],
  [Bug, 'Bug', 3],
  [Binary, 'Binary', 1],
  [CodeXml, 'Code', 0],
  [CircuitBoard, 'Circuit board', 6],
  [RadioTower, 'Antenna', 7],
  [Zap, 'Lightning', 5],
] as const

function Tile({ icon }: { icon: number }) {
  const [Symbol, label, tint] = icons[icon] ?? icons[0]
  return (
    <span className={'app-tile tint-' + String(tint)} title={label}>
      <Symbol aria-hidden="true" />
    </span>
  )
}

function Empty() {
  return (
    <div className="empty-apps">
      <div className="empty-art" aria-hidden="true">
        <Gauge />
        <Activity />
        <Terminal />
        <Sparkle />
        <Sparkle />
        <Sparkle />
      </div>
      <h2>No apps yet</h2>
      <p>Add a web app to this adapter.</p>
    </div>
  )
}

interface EditorProps {
  app: InstalledApp | undefined
  save: (app: InstalledApp | null) => Promise<void>
  close: () => void
}

function Editor({ app, save, close }: EditorProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  const [deleting, setDeleting] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [url, setUrl] = useState(app?.url ?? '')
  const [name, setName] = useState(app?.name ?? '')
  const [icon, setIcon] = useState(app?.icon ?? 0)
  useEffect(() => {
    dialog.current?.showModal()
  }, [])
  useEffect(() => {
    if (deleting) {
      cancel.current?.focus()
    }
  }, [deleting])
  async function submit() {
    setError('')
    setBusy(true)
    try {
      if (deleting) {
        await save(null)
      } else {
        const link = new URL(url)
        await save({
          name: name.trim() === '' ? link.hostname : name.trim(),
          url: url === app?.url ? url : link.href,
          icon,
        })
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save apps.')
      setBusy(false)
    }
  }
  function dismiss() {
    if (deleting) {
      setDeleting(false)
      setError('')
    } else {
      close()
    }
  }
  return (
    <dialog
      className="app-sheet"
      ref={dialog}
      aria-labelledby="editor-title"
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) {
          dismiss()
        }
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
        autoComplete="off"
        inert={busy}
      >
        <div className="row">
          <h2 id="editor-title">{deleting ? 'Delete app?' : app ? 'Edit app' : 'Add app'}</h2>
          <button type="button" aria-label="Close" onClick={dismiss}>
            <X aria-hidden="true" />
          </button>
        </div>
        {deleting ? (
          <p>
            Remove <strong>{app?.name}</strong> from this adapter for everyone?
          </p>
        ) : (
          <>
            <label>
              App URL
              <input
                type="url"
                id="appUrl"
                required
                placeholder="https://example.com"
                value={url}
                autoCapitalize="none"
                spellCheck={false}
                onChange={(e) => {
                  setUrl(e.target.value)
                }}
              />
            </label>
            <label>
              Name
              <input
                maxLength={80}
                id="appName"
                placeholder="Defaults to the domain"
                value={name}
                onChange={(e) => {
                  setName(e.target.value)
                }}
              />
            </label>
            <fieldset className="icon-picker">
              <legend>Icon</legend>
              {icons.map(([, label], i) => (
                <label key={label} title={label}>
                  <input
                    type="radio"
                    name="icon"
                    aria-label={label}
                    checked={icon === i}
                    onChange={() => {
                      setIcon(i)
                    }}
                  />
                  <Tile icon={i} />
                </label>
              ))}
            </fieldset>
          </>
        )}
        {error !== '' && (
          <p role="alert" className="notice error">
            {error}
          </p>
        )}
        <div className="actions">
          <button className={deleting ? 'primary destructive' : 'primary'} disabled={busy}>
            {busy ? 'Saving…' : deleting ? 'Delete app' : app ? 'Save changes' : 'Add app'}
          </button>
          {deleting ? (
            <button ref={cancel} type="button" onClick={dismiss}>
              Cancel
            </button>
          ) : app ? (
            <button
              className="delete-app"
              type="button"
              onClick={() => {
                setError('')
                setDeleting(true)
              }}
            >
              <Trash2 aria-hidden="true" size={18} /> Delete app
            </button>
          ) : null}
        </div>
      </form>
    </dialog>
  )
}

function host(url: string) {
  try {
    return new URL(url).host
  } catch {
    return url
  }
}

export function Apps({ store, view }: ScreenProps): ReactElement {
  const [index, setIndex] = useState<number | null>(null)
  const { origin } = store.link
  const list = view.apps
  const apps = list?.items ?? []
  async function save(app: InstalledApp | null) {
    const next = apps.slice()
    if (index === null || !list) {
      return
    }
    if (app) {
      next[index] = app
    } else {
      next.splice(index, 1)
    }
    await store.editApps(list, next)
    setIndex(null)
  }
  return (
    <>
      <header className="row">
        <h1>Apps</h1>
        <button
          type="button"
          className="gear"
          onClick={() => {
            store.open('menu')
          }}
          aria-label="Settings"
        >
          <Settings aria-hidden="true" />
        </button>
      </header>
      {list === null && !view.error ? (
        <>
          <p role="status">{view.notice === '' ? 'Loading apps…' : view.notice}</p>
          {view.recovery && <Recovery store={store} />}
        </>
      ) : !list ? (
        <p role="alert" className="notice error">
          {view.notice}{' '}
          <a href={origin.href} target="_top">
            Retry
          </a>
        </p>
      ) : (
        <>
          {apps.length === 0 && <Empty />}
          <div className="app-list">
            {apps.map((app, i) => (
              <div className="app-card" key={app.url}>
                <a
                  href={new URL('/apps/' + appId(app.url), origin).href}
                  target="_top"
                  onClick={(e) => {
                    if (
                      e.button === 0 &&
                      !e.metaKey &&
                      !e.ctrlKey &&
                      !e.shiftKey &&
                      !e.altKey &&
                      !e.defaultPrevented
                    ) {
                      store.stop()
                    }
                  }}
                >
                  <Tile icon={app.icon ?? 0} />
                  <span className="app-name">
                    <strong>{app.name}</strong>
                    <small>{host(app.url)}</small>
                  </span>
                </a>
                <button
                  type="button"
                  aria-label={'Edit ' + app.name}
                  onClick={() => {
                    setIndex(i)
                  }}
                >
                  <Pencil size={19} aria-hidden="true" />
                </button>
              </div>
            ))}
            <button
              type="button"
              className="app-card add-app"
              onClick={() => {
                setIndex(apps.length)
              }}
            >
              <span className="app-tile tint-1">
                <Plus aria-hidden="true" />
              </span>
              Add app
            </button>
          </div>
        </>
      )}
      {list && index !== null && (
        <Editor
          app={apps[index]}
          save={save}
          close={() => {
            setIndex(null)
          }}
        />
      )}
    </>
  )
}
