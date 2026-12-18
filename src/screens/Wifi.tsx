import {
  ChevronRight,
  Eye,
  EyeOff,
  LockKeyhole,
  Radio,
  RefreshCw,
  Router,
  Wifi as WifiIcon,
  WifiHigh,
  WifiLow,
  WifiOff,
  X,
} from 'lucide-react'
import { useState, useRef, useLayoutEffect, type ReactElement } from 'react'
import { quoted, type Network } from '../adapter/codec'
import type { ScreenProps } from '../adapter/store'

function Mode({ store, view }: ScreenProps) {
  const Icon = view.ap ? Radio : Router
  return (
    <div className="wifi-mode" id="mode">
      <span className={'menu-icon ' + (view.ap ? 'icon-access' : 'icon-wifi')}>
        <Icon aria-hidden="true" size={22} />
      </span>
      <span>
        {view.online ? (view.ap ? 'Access point mode' : 'Station mode') : 'Waiting for adapter…'}
        <small>{store.link.origin.hostname}</small>
      </span>
      {view.online && <span className="band">2.4 GHz</span>}
    </div>
  )
}

function Join({
  store,
  view,
  network,
  close,
}: ScreenProps & {
  network: Network
  close: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  useLayoutEffect(() => {
    dialog.current?.showModal()
    dialog.current?.querySelector('input')?.focus({ preventScroll: true })
  }, [])
  return (
    <dialog
      className="app-sheet wifi-sheet"
      ref={dialog}
      aria-labelledby="join-title"
      onCancel={(e) => {
        e.preventDefault()
        if (!view.busy) {
          close()
        }
      }}
    >
      <form
        id="station"
        autoComplete="off"
        onSubmit={(e) => {
          e.preventDefault()
          store.run(async () => {
            await store.link.ok('AT+CWJAP=' + quoted(network.name) + ',' + quoted(password, true))
            close()
            const address =
              view.address === '' ? 'the adapter’s address' : 'http://' + view.address + '/'
            store.reconnect(
              'Switching networks. Join the selected network and open ' +
                address +
                '. If it fails, wait 15 seconds and rejoin the adapter’s network.',
            )
          })
        }}
      >
        <div className="row">
          <div className="join-network">
            <span className="menu-icon icon-wifi">
              <WifiIcon size={23} aria-hidden="true" />
            </span>
            <h2 id="join-title" dir="auto">
              {network.name}
            </h2>
          </div>
          <button type="button" aria-label="Close" disabled={view.busy} onClick={close}>
            <X aria-hidden="true" />
          </button>
        </div>
        {network.open ? (
          <p>This network is open. No password is required.</p>
        ) : (
          <>
            <label htmlFor="password">Password</label>
            <div className="secret">
              <input
                id="password"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                type={show ? 'text' : 'password'}
                placeholder="Enter password"
                autoCorrect="off"
                enterKeyHint="go"
                required
                maxLength={63}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value)
                }}
              />
              <button
                type="button"
                id="show"
                aria-label="Show password"
                aria-pressed={show}
                onClick={() => {
                  setShow(!show)
                }}
              >
                {show ? (
                  <EyeOff aria-hidden="true" size={21} />
                ) : (
                  <Eye aria-hidden="true" size={21} />
                )}
              </button>
            </div>
            <p id="privacy">
              {view.ap ? 'The adapter’s network is open. ' : ''}Your password will be sent without
              encryption.
            </p>
          </>
        )}
        {view.error && (
          <p className="notice error" role="alert">
            {view.notice}
          </p>
        )}
        {!view.online && <p role="status">Waiting for adapter…</p>}
        <div className="actions">
          <button
            className="primary"
            disabled={view.busy || !view.online || (!network.open && password === '')}
          >
            {view.busy ? 'Connecting…' : 'Connect'}
          </button>
        </div>
      </form>
    </dialog>
  )
}

function Signal({ rssi }: { rssi: number }) {
  const Icon = rssi >= -60 ? WifiIcon : rssi >= -75 ? WifiHigh : WifiLow
  return (
    <Icon
      aria-hidden="true"
      size={23}
      className={rssi >= -60 ? 'strong' : rssi >= -75 ? 'medium' : 'weak'}
    />
  )
}

export function Wifi({ store, view }: ScreenProps): ReactElement {
  const [selection, setSelection] = useState<Network | null>(null)
  const list = view.nearby
  const scanning = view.busy && !selection
  const disabled = view.busy || !view.online
  function choose(next: Network | null) {
    if (view.error) {
      store.message('')
    }
    setSelection(next)
  }
  return (
    <>
      <Mode view={view} store={store} />
      <div className="row scan-heading">
        <h2>Nearby networks</h2>
        <button
          type="button"
          id="scan"
          disabled={disabled}
          onClick={() => {
            store.run(() => store.scanWifi())
          }}
          aria-busy={scanning}
        >
          <RefreshCw size={16} aria-hidden="true" />
          {scanning ? 'Scanning…' : 'Rescan'}
        </button>
      </div>
      <div
        className="menu-group networks"
        aria-label="Available networks"
        role="group"
        aria-busy={scanning}
        id="networks"
      >
        {list && list.length > 0 ? (
          list.map((network) => (
            <button
              key={network.name}
              type="button"
              disabled={disabled}
              onClick={() => {
                choose(network)
              }}
            >
              <Signal rssi={network.rssi} />
              <span className="network-name">
                <bdi>{network.name}</bdi>
                <small>
                  {network.rssi} dBm{network.channel !== null && <> · Ch {network.channel}</>}
                </small>
              </span>
              {network.open ? (
                <span className="open-network">Open</span>
              ) : (
                <LockKeyhole size={16} role="img" aria-label="Secured" />
              )}
              <ChevronRight aria-hidden="true" size={18} />
            </button>
          ))
        ) : (
          <div className="scan-empty" role="status">
            {scanning ? <WifiIcon aria-hidden="true" /> : <WifiOff aria-hidden="true" />}
            {scanning
              ? 'Looking for networks…'
              : !view.online
                ? 'Waiting for adapter…'
                : view.error
                  ? 'Tap Rescan to try again.'
                  : 'No networks found. Tap Rescan to try again.'}
          </div>
        )}
      </div>
      {selection !== null && (
        <Join
          store={store}
          view={view}
          network={selection}
          close={() => {
            choose(null)
          }}
        />
      )}
    </>
  )
}

export function AccessPoint({ store, view }: ScreenProps): ReactElement {
  const disabled = view.busy || !view.online
  const saved = view.accessPoint
  const nameField = useRef<HTMLInputElement>(null)
  if (!saved) {
    return <Mode view={view} store={store} />
  }
  return (
    <>
      <Mode view={view} store={store} />
      <p>The adapter starts this network when it can’t connect to your saved Wi-Fi.</p>
      <form
        id="ap"
        onChange={() => {
          store.message('')
        }}
        autoComplete="off"
        onSubmit={(e) => {
          e.preventDefault()
          const fields = new FormData(e.currentTarget)
          const start =
            e.nativeEvent instanceof SubmitEvent && e.nativeEvent.submitter?.id === 'startAP'
          store.run(async () => {
            const name = fields.get('name')
            const channel = Number(fields.get('channel'))
            if (
              typeof name !== 'string' ||
              !Number.isInteger(channel) ||
              channel < 1 ||
              channel > 11
            ) {
              throw Error('Check the network name and channel.')
            }
            await store.link.ok('AT+CWSAP=' + quoted(name) + ',"",' + String(channel) + ',0')
            store.update({ accessPoint: { name, channel } })
            if (start) {
              await store.link.ok('AT+CWMODE=2')
              store.reconnect('Join “' + name + '” and open http://192.168.4.1/')
            } else {
              store.message('Saved. The new settings apply the next time the access point starts.')
            }
          })
        }}
      >
        <label>
          Network name
          <input
            ref={nameField}
            id="name"
            name="name"
            defaultValue={saved.name}
            disabled={disabled}
            autoCorrect="off"
            required
            spellCheck={false}
            autoCapitalize="none"
            maxLength={32}
          />
        </label>
        <label>
          Channel
          <select id="channel" name="channel" defaultValue={saved.channel} disabled={disabled}>
            {Array.from({ length: 11 }, (_, i) => (
              <option key={i + 1} value={i + 1}>
                {i + 1}
              </option>
            ))}
          </select>
        </label>
        <p>This network is open. Anyone connected can send commands and update the firmware.</p>
        <div className="actions page-actions">
          <button className="primary" disabled={disabled}>
            Save
          </button>
          <button id="startAP" type="submit" disabled={disabled}>
            Save and start
          </button>
          {view.defaultApName !== '' && (
            <button
              type="button"
              disabled={disabled}
              onClick={() => {
                if (nameField.current) {
                  nameField.current.value = view.defaultApName
                  store.message('Select Save to restore the default network name.')
                }
              }}
            >
              Restore default name
            </button>
          )}
        </div>
      </form>
    </>
  )
}
