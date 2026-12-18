import { ArrowUpRight, Globe } from 'lucide-react'
import { useState, type ReactElement } from 'react'
import { mdnsLabel, readMdns } from '../adapter/codec'
import type { ScreenProps } from '../adapter/store'

export function Mdns({ store, view }: ScreenProps): ReactElement {
  const [draft, setDraft] = useState(view.address.split('.')[0] ?? '')
  const label = mdnsLabel(draft)
  const address = label === null ? '' : label + '.local'
  const changed = address !== view.address
  const url = 'http://' + (address === '' ? view.address : address) + '/'
  const disabled = view.busy || !view.online
  return (
    <form
      autoComplete="off"
      onSubmit={(event) => {
        event.preventDefault()
        if (label === null || !changed) {
          return
        }
        store.run(async () => {
          const value = address === view.defaultAddress ? '' : label
          await store.link.ok('AT+MDNS="' + value + '"')
          const saved = readMdns(await store.link.ok('AT+MDNS?'))
          store.update({ address: saved })
          if (saved !== address) {
            throw Error('The adapter returned a different name. Try again.')
          }
          setDraft(label)
          store.message('Saved. The new address may take a few seconds to appear.')
        })
      }}
    >
      <div className="wifi-mode local-address">
        <span className="menu-icon icon-mdns">
          <Globe aria-hidden="true" size={22} />
        </span>
        {changed && label !== null ? (
          <span>
            New address
            <small>{url}</small>
          </span>
        ) : (
          <a href={url} target="_top">
            Local address
            <small>
              {url}
              <ArrowUpRight aria-hidden="true" size={16} />
            </small>
          </a>
        )}
      </div>
      <label htmlFor="hostname">Host name</label>
      <input
        id="hostname"
        value={draft}
        placeholder="garage"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        aria-invalid={label === null}
        aria-describedby="name-help"
        disabled={disabled}
        onChange={(e) => {
          setDraft(e.target.value)
          store.message('')
        }}
      />
      <p id="name-help" className={label !== null ? undefined : 'name-error'}>
        {label !== null
          ? 'Choose a unique name on your network. The adapter adds .local automatically.'
          : 'Use 1–63 letters (A–Z), digits or hyphens. Start and end with a letter or digit.'}
      </p>
      <div className="actions page-actions">
        <button className="primary" disabled={disabled || label === null || !changed}>
          Save
        </button>
        <button
          type="button"
          disabled={disabled || address === view.defaultAddress}
          onClick={() => {
            setDraft(view.defaultAddress.split('.')[0] ?? '')
            store.message(
              view.address === view.defaultAddress
                ? ''
                : 'Select Save to restore the default name.',
            )
          }}
        >
          Restore default name
        </button>
      </div>
    </form>
  )
}
