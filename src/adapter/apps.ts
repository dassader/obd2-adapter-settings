import { appListText, utf8, hex, field, parseApps, type InstalledApp } from './codec'
import type { Link } from './socket'

export interface AppList {
  text: string
  items: InstalledApp[]
}

export async function loadApps(link: Link): Promise<AppList> {
  const text = field(await link.exchange('AT+APPS?'), 'APPS')
  return { text, items: parseApps(text) }
}

export async function saveApps(
  link: Link,
  previous: AppList,
  items: InstalledApp[],
): Promise<AppList> {
  const text = appListText(items, link.origin.origin, document.baseURI)
  if (field(await link.exchange('AT+APPS?'), 'APPS') !== previous.text) {
    throw Error('The app list changed on another device. Reload before editing.')
  }
  await link.ok('AT+APPS=' + hex(utf8.encode(text)))
  return { text, items }
}
