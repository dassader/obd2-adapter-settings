import { FileUp } from 'lucide-react'
import { useState, type ReactElement } from 'react'
import { bootSlot } from '../adapter/codec'
import type { ScreenProps } from '../adapter/store'
import { Confirm } from '../Confirm'

interface PendingImage {
  name: string
  image: Uint8Array<ArrayBuffer>
}
export function Firmware({ store, view }: ScreenProps): ReactElement {
  const [filename, setFilename] = useState('')
  const [pending, setPending] = useState<PendingImage | null>(null)
  const [progress, setProgress] = useState<number | null>(null)
  const disabled = view.busy || !view.online
  return (
    <>
      <p>
        Select the obd2_adapter.bin file for your board. Keep the adapter powered on until it
        verifies the firmware and restarts.
      </p>
      <form
        id="ota"
        className="ota"
        onSubmit={(e) => {
          e.preventDefault()
          const file = new FormData(e.currentTarget).get('file')
          if (file instanceof File) {
            store.run(async () => {
              const { imageFrom } = await import('../adapter/firmware')
              setPending({ name: file.name, image: await imageFrom(file) })
            })
          }
        }}
      >
        <label htmlFor="file">Firmware file</label>
        <div className="file-picker">
          <FileUp aria-hidden="true" size={21} />
          <span aria-hidden="true">{filename === '' ? 'Choose .bin file' : filename}</span>
          <input
            id="file"
            name="file"
            type="file"
            accept=".bin"
            required
            disabled={disabled}
            onChange={(e) => {
              setFilename(e.target.files?.[0]?.name ?? '')
            }}
          />
        </div>
        {progress !== null && <progress value={progress} max={1} aria-label="Uploading" />}
        <div className="actions page-actions">
          <button className="primary" disabled={disabled}>
            Install and restart
          </button>
          <button
            id="check"
            type="button"
            disabled={disabled}
            onClick={() => {
              store.run(async () => {
                const reply = await store.link.ok('AT+OTA?')
                store.message(
                  reply
                    .split(/[\r\n]+/u)
                    .filter((s) => s.startsWith('+'))
                    .join(' · '),
                )
              })
            }}
          >
            Check OTA status
          </button>
        </div>
      </form>
      {pending && (
        <Confirm
          text={'Install ' + pending.name + ' and restart the adapter?'}
          close={(yes) => {
            setPending(null)
            if (yes) {
              store.run(async () => {
                const { upload } = await import('../adapter/firmware')
                const previous = bootSlot(await store.link.ok('AT+OTA?'))
                setProgress(0)
                try {
                  await upload(store.link, pending.image, (offset) => {
                    const ratio = offset / pending.image.length
                    setProgress(ratio)
                    store.message(
                      ratio === 1
                        ? 'Verifying firmware…'
                        : 'Uploading · ' + String(Math.floor(ratio * 100)) + '%',
                    )
                  })
                  await store.restartFirmware(previous)
                } finally {
                  setProgress(null)
                }
              })
            }
          }}
        />
      )}
    </>
  )
}
