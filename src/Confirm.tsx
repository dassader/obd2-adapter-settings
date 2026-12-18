import { useRef, useEffect, type ReactElement } from 'react'
export function Confirm({
  text,
  close,
}: {
  text: string
  close: (accepted: boolean) => void
}): ReactElement {
  const ref = useRef<HTMLDialogElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    ref.current?.showModal()
    cancel.current?.focus()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby="question"
      onCancel={() => {
        close(false)
      }}
    >
      <div className="actions">
        <p id="question" className="question">
          {text}
        </p>
        <button
          id="approve"
          className="primary"
          onClick={() => {
            close(true)
          }}
        >
          Continue
        </button>
        <button
          id="decline"
          ref={cancel}
          onClick={() => {
            close(false)
          }}
        >
          Cancel
        </button>
      </div>
    </dialog>
  )
}
