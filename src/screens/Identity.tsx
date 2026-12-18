import { useState, type ReactElement } from 'react'
import { defaults, identityKeys, identityEdits, type Identity as Values } from '../adapter/codec'
import type { Store } from '../adapter/store'

const labels = { ATI: 'Adapter name', STI: 'Firmware ID', STMFR: 'Manufacturer' }
export function Identity({
  store,
  saved,
  busy,
}: {
  store: Store
  saved: Values
  busy: boolean
}): ReactElement {
  const [draft, setDraft] = useState(saved)
  return (
    <>
      <p>Set the replies that diagnostic apps receive.</p>
      <form
        id="identityForm"
        className="identity-form"
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        inert={busy}
        onSubmit={(e) => {
          e.preventDefault()
          store.run(async () => {
            const current = { ...saved }
            for (const edit of identityEdits(saved, draft)) {
              await store.link.ok(edit.command)
              current[edit.key] = draft[edit.key]
              store.update({ identity: { ...current } })
            }
            store.message('Identity saved on the adapter.')
          })
        }}
      >
        {identityKeys.map((key) => (
          <div key={key}>
            <label htmlFor={key}>
              {key}
              <small>{labels[key]}</small>
            </label>
            <input
              id={key}
              placeholder={key === 'STMFR' ? 'Optional' : ''}
              value={draft[key]}
              onChange={(e) => {
                setDraft({ ...draft, [key]: e.target.value })
                store.message('')
              }}
            />
          </div>
        ))}
        <p>
          Leave blank to reply with <strong>?</strong>
        </p>
        <div className="actions page-actions">
          <button className="primary" disabled={busy}>
            Save settings
          </button>
          <button
            type="button"
            id="identityDefaults"
            onClick={() => {
              setDraft(defaults)
              store.message('Select Save settings to restore the default replies.')
            }}
          >
            Restore defaults
          </button>
        </div>
      </form>
    </>
  )
}
