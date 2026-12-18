import { useState, type ReactElement } from 'react'
import {
  busPorts,
  restoreBus,
  portsFrom,
  portNames,
  portPins,
  profile,
  type Hardware as Wiring,
  type Port,
} from '../adapter/hardware'
import type { Store } from '../adapter/store'
import { Confirm } from '../Confirm'
import { LedPreview } from './LedPreview'

const ledRoles = [
  [],
  ['Network · Client · CAN'],
  ['Network', 'Client · CAN'],
  ['Network', 'Client', 'CAN'],
]

function pins(port: Port) {
  if (port.driver === 'PWM') {
    return port.tx === '' ? 'Select GPIO' : 'GPIO ' + port.tx
  }
  return 'TX ' + (port.tx === '' ? '–' : port.tx) + ' · RX ' + (port.rx === '' ? '–' : port.rx)
}
export function Hardware({
  store,
  hw,
  type,
  busy,
}: {
  store: Store
  type: 'CAN' | 'LIN' | 'LED'
  hw: Wiring
  busy: boolean
}): ReactElement {
  const [ports, setPorts] = useState(() => portsFrom(hw.saved, hw))
  const [confirm, setConfirm] = useState(false)
  const active = portsFrom(hw.active, hw)
  const visible = busPorts(ports, hw.drivers, type)
  const running = busPorts(active, hw.drivers, type)
  const saved = busPorts(portsFrom(hw.saved, hw), hw.drivers, type)
  const isLed = type === 'LED'
  const fields = isLed ? (['tx'] as const) : (['tx', 'rx'] as const)
  const available = isLed ? hw.pins.filter((pin) => pin !== '1') : hw.pins
  const defaults = isLed ? [] : restoreBus(ports, hw, type)
  const defaultPins = portPins(defaults)
  const conflict = new Set(defaultPins).size !== defaultPins.length
  const names = portNames(visible, hw.drivers)
  const oldNames = portNames(running, hw.drivers)
  const used = new Set(portPins(ports))
  if (isLed && !hw.drivers.some((d) => d.type === 'LED' && d.name === 'PWM')) {
    return <p>Update the adapter firmware to configure LEDs.</p>
  }
  const text = profile(ports)
  const dirty = text !== hw.saved
  const pending = profile(running) !== profile(saved)
  const status = dirty
    ? 'Unsaved changes'
    : pending
      ? 'Saved for the next restart'
      : 'Active configuration'
  return (
    <>
      {!isLed && visible.length > 0 && (
        <p>Select a port to edit its pins. Restart the adapter to apply changes.</p>
      )}
      <form
        id="wiring"
        className="wiring"
        inert={busy}
        onSubmit={(e) => {
          e.preventDefault()
          store.run(async () => {
            portsFrom(text, hw)
            await store.link.ok('AT+HW=' + text)
            store.update({ hardware: { ...hw, saved: text } })
            window.scrollTo(0, 0)
          })
        }}
      >
        <p id="profileStatus" className="profile-status" role="status">
          {status}
        </p>
        {(dirty || pending) && (!isLed || running.length > 0) && (
          <details id="currentPorts" className="current-ports">
            <summary>{isLed ? 'Active LEDs' : 'Active ports'}</summary>
            <div id="activePins">
              {running.length === 0 && <p>No active {type} ports</p>}
              {running.map((p, i) => (
                <p key={p.tx}>
                  {oldNames[i]} · {p.driver} · {pins(p)}
                </p>
              ))}
            </div>
          </details>
        )}
        {isLed && visible.length > 0 && <LedPreview names={names} />}
        <div id="ports" className="ports">
          {visible.length === 0 && (
            <p className="no-ports">
              {isLed ? 'No LEDs configured' : 'No ' + type + ' ports configured'}
            </p>
          )}
          {visible.map((port, i) => (
            <details
              key={names[i]}
              open={fields.some((key) => port[key] === '') ? true : undefined}
            >
              <summary>
                <span>
                  {names[i]}
                  {isLed ? (
                    <span className="led-role">{ledRoles[visible.length]?.[i]}</span>
                  ) : (
                    ' · ' + port.driver
                  )}
                </span>
                <small>{pins(port)}</small>
              </summary>
              <fieldset aria-label={names[i]}>
                {fields.map((key) => (
                  <label key={key}>
                    {isLed ? 'GPIO' : key.toUpperCase() + ' GPIO'}
                    <select
                      required
                      value={port[key]}
                      onInvalid={(e) => {
                        e.currentTarget.closest('details')?.setAttribute('open', '')
                      }}
                      onChange={(e) => {
                        const value = e.target.value
                        setPorts(ports.map((p) => (p === port ? { ...p, [key]: value } : p)))
                      }}
                    >
                      <option value="" disabled>
                        Select
                      </option>
                      {available.map((pin) => (
                        <option value={pin} key={pin} disabled={pin !== port[key] && used.has(pin)}>
                          {pin}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
                <button
                  type="button"
                  disabled={!isLed && ports.filter((p) => p.driver !== 'PWM').length === 1}
                  onClick={() => {
                    setPorts(ports.filter((p) => p !== port))
                  }}
                >
                  Remove {names[i]}
                </button>
              </fieldset>
            </details>
          ))}
        </div>
        <div className="drivers actions" id="drivers">
          {hw.drivers
            .filter(
              (d) =>
                d.type === type &&
                (isLed
                  ? d.name === 'PWM' && visible.length < Math.min(3, d.limit)
                  : ports.filter((p) => p.driver === d.name).length < d.limit),
            )
            .map((d) => (
              <button
                key={d.name}
                type="button"
                onClick={() => {
                  setPorts([...ports, { driver: d.name, tx: '', rx: '' }])
                }}
              >
                + Add {d.type}
                {!isLed && ' · ' + d.name}
              </button>
            ))}
        </div>
        {isLed && visible.length > 0 && (
          <p>Use active-high outputs. Changes apply after restart.</p>
        )}
        <div className="actions page-actions">
          {!dirty && !pending && hw.active !== hw.saved && (
            <p>Other hardware changes are waiting for a restart.</p>
          )}
          {dirty && (
            <button className="primary" disabled={busy} id="saveHardware">
              Save settings
            </button>
          )}
          {!dirty && hw.active !== hw.saved && (
            <button
              className="primary"
              disabled={busy}
              type="button"
              id="restartHardware"
              onClick={() => {
                setConfirm(true)
              }}
            >
              Restart adapter
            </button>
          )}
          {!isLed && text !== profile(defaults) && defaults.some((p) => p.driver !== 'PWM') && (
            <button
              id="defaults"
              disabled={conflict}
              type="button"
              onClick={() => {
                setPorts(defaults)
                store.message('')
              }}
            >
              Restore defaults
            </button>
          )}
          {conflict && <p>Default {type} pins are already in use.</p>}
        </div>
      </form>
      {confirm && (
        <Confirm
          text="Restart the adapter and apply all saved hardware settings?"
          close={(yes) => {
            setConfirm(false)
            if (yes) {
              store.run(async () => {
                await store.link.ok('AT+RST')
                store.reconnect('Restarting…')
              })
            }
          }}
        />
      )}
    </>
  )
}
