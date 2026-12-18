import { createRoot } from 'react-dom/client'
import { App } from './App'
import { adapterOrigin } from './adapter/socket'
import { Store } from './adapter/store'
import './style.css'
import './led.css'
import './apps.css'
import './network.css'
import './terminal.css'

const root = document.getElementById('root')
if (!root) {
  throw Error('Missing application root')
}
const origin = window !== window.parent ? adapterOrigin(window.name) : null
const app = createRoot(root)
if (!origin) {
  app.render(
    <main>
      <h1>Apps</h1>
      <p>Open this app from the adapter’s Apps page.</p>
    </main>,
  )
} else {
  app.render(<App store={new Store(origin, root.dataset['claim'])} />)
}
