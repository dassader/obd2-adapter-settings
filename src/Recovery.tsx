import { Unplug } from 'lucide-react'
import { useState, type ReactElement } from 'react'
import type { Store } from './adapter/store'
import { Confirm } from './Confirm'

export function Recovery({ store }: { store: Store }): ReactElement {
  const [confirming, setConfirming] = useState(false)
  function close(accepted: boolean) {
    setConfirming(false)
    if (!accepted || !store.snapshot().recovery) {
      return
    }
    // Submit while the click still grants top navigation to the sandboxed frame.
    const form = document.createElement('form')
    form.method = 'post'
    form.target = '_top'
    form.action = new URL('/disconnect', store.link.origin).href
    document.body.append(form)
    form.submit()
  }
  return (
    <div className="actions recovery">
      <button
        type="button"
        onClick={() => {
          setConfirming(true)
        }}
      >
        <Unplug size={19} aria-hidden="true" />
        Disconnect all clients
      </button>
      {confirming && (
        <Confirm
          text="Disconnect all WebSocket and TCP clients and return to Apps? This interrupts active diagnostics and any firmware upload."
          close={close}
        />
      )}
    </div>
  )
}
