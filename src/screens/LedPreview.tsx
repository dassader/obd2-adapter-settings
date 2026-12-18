import type { ReactElement } from 'react'

export function LedPreview({ names }: { names: string[] }): ReactElement {
  return (
    <figure className="led-preview" data-count={names.length}>
      <div aria-hidden="true">
        {names.map((name) => (
          <span key={name} />
        ))}
      </div>
      <figcaption>Wi-Fi search preview</figcaption>
    </figure>
  )
}
