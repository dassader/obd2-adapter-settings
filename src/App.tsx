import { useEffect, useSyncExternalStore, type ReactElement } from 'react'
import {
  ArrowDownToLine,
  ChevronLeft,
  ChevronRight,
  Network,
  Cable,
  Lightbulb,
  Radio,
  RadioTower,
  Fingerprint,
  Globe,
  SquareTerminal,
  Trash2,
  Wifi as WifiIcon,
} from 'lucide-react'
import { screens, type Store, type ScreenProps } from './adapter/store'
import { Recovery } from './Recovery'
import { Apps } from './screens/Apps'
import { Wifi, AccessPoint } from './screens/Wifi'
import { Remote } from './screens/Remote'
import { Mdns } from './screens/Mdns'
import { Hardware } from './screens/Hardware'
import { Identity } from './screens/Identity'
import { Terminal } from './screens/Terminal'
import { Firmware } from './screens/Firmware'

const sections = [
  { name: 'Network', items: ['wifi', 'access', 'mdns', 'remote'] },
  { name: 'Hardware', items: ['can', 'lin', 'led', 'identity'] },
  { name: 'Tools', items: ['terminal', 'firmware'] },
] as const
const icons = {
  wifi: WifiIcon,
  access: Radio,
  mdns: Globe,
  remote: RadioTower,
  can: Network,
  lin: Cable,
  led: Lightbulb,
  identity: Fingerprint,
  terminal: SquareTerminal,
  firmware: ArrowDownToLine,
}

function Content({ view, store }: ScreenProps) {
  switch (view.page) {
    case 'apps':
      return null
    case 'menu':
      return (
        <nav id="menu" className="menu" aria-label="Adapter settings">
          {sections.map((group) => (
            <div key={group.name} role="group" aria-label={group.name} className="menu-group">
              {group.items.map((id) => {
                const Icon = icons[id]
                return (
                  <button
                    key={id}
                    aria-controls={id}
                    onClick={() => {
                      store.open(id)
                    }}
                  >
                    <span className={'menu-icon icon-' + id}>
                      <Icon aria-hidden="true" size={21} />
                    </span>
                    {screens[id]}
                    <ChevronRight className="chevron" size={20} aria-hidden="true" />
                  </button>
                )
              })}
            </div>
          ))}
        </nav>
      )
    case 'wifi':
      return <Wifi store={store} view={view} />
    case 'access':
      return <AccessPoint store={store} view={view} />
    case 'mdns':
      return view.defaultAddress === '' ? null : <Mdns store={store} view={view} />
    case 'remote':
      return view.remote ? (
        <Remote store={store} saved={view.remote} disabled={view.busy || !view.online} />
      ) : null
    case 'can':
    case 'lin':
    case 'led':
      return view.hardware ? (
        <Hardware type={screens[view.page]} store={store} hw={view.hardware} busy={view.busy} />
      ) : null
    case 'identity':
      return view.identity ? (
        <Identity store={store} saved={view.identity} busy={view.busy} />
      ) : null
    case 'terminal':
      return <Terminal view={view} store={store} />
    case 'firmware':
      return <Firmware view={view} store={store} />
  }
}

export function App({ store }: { store: Store }): ReactElement {
  const view = useSyncExternalStore(store.subscribe, store.snapshot)
  useEffect(() => store.start(), [store])
  const { page } = view
  const menu = page === 'menu'
  return (
    <main
      key={view.page}
      className={page === 'apps' ? 'launcher' : undefined}
      data-direction={view.direction}
    >
      {page === 'apps' ? (
        <Apps key={view.apps ? 'ready' : 'waiting'} store={store} view={view} />
      ) : (
        <>
          <header className="app-header">
            <button
              id={menu ? undefined : 'back'}
              className="back"
              disabled={!menu && view.busy}
              onClick={() => {
                history.back()
              }}
            >
              <ChevronLeft aria-hidden="true" />
              {menu ? 'Back' : 'Settings'}
            </button>
            <h1>{menu ? 'Settings' : screens[page]}</h1>
            {page === 'terminal' && view.log.length > 0 && (
              <button
                id="clear"
                className="clear-chat"
                aria-label="Clear history"
                disabled={view.terminal}
                onClick={() => {
                  store.update({ log: [] })
                }}
              >
                <Trash2 aria-hidden="true" size={20} />
              </button>
            )}
          </header>
          <div role="status" id="notice" className={view.error ? 'notice error' : 'notice'}>
            {menu && view.notice === 'Connecting…' ? '' : view.notice}
          </div>
          {view.recovery && <Recovery store={store} />}
          {view.busy && view.notice === '' && view.page !== 'terminal' && (
            <div className="activity" role="status" aria-label="Working" />
          )}
          <section id={menu ? 'settings' : view.page}>
            <Content store={store} view={view} />
          </section>
        </>
      )}
    </main>
  )
}
