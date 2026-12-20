# Adapter Apps and Settings

A single React application renders Apps and Settings at `/` inside the adapter’s iframe. Internet access is required for the initial load. Saved data lives on the adapter.

## Development

Use Node.js 24 (`nvm use`), npm and Chrome. Run `npm install` and `npm run check`.
For development, `npm run dev` serves the app on port 8087.
For a production build, run `npm run build`. The output in `dist/` uses relative
URLs so it works at a domain root or under a repository path.

## GitHub Pages

1. In the UI repository, select **Settings → Pages → Build and deployment → GitHub Actions**.
2. Under **Actions → Check and publish Pages**, choose **Run workflow** on `main`.
   Pushes and pull requests run checks only. Publishing requires the manual run.
3. Open the URL shown by the deployment. The standalone page should explain how
   to open Apps. Check that `settings.js` is available in the same directory.
4. For a new firmware build, set `SETTINGS_URL` to the deployed **directory URL**
   including the trailing slash, such as `https://OWNER.github.io/obd2-adapter-settings/`.
   Keep this URL stable for subsequent UI updates.

The workflow publishes only `index.html` and `settings.js`. The board loads the classic
script directly into the frame. Styles and icons are included in the script. The
board's loading screen stays visible until React mounts. Retry reloads the frame.
The phone needs internet access to fetch the script and local connectivity to the board.
Publish only code you trust with the adapter and its settings.

To preview a local production build, run `npm run preview` after `npm run build`.

## Connection and settings

Open the adapter and tap the gear for **Settings**. The launcher loads the public settings.js inside a sandboxed srcdoc iframe without allow-same-origin. This keeps the app isolated from the launcher and lets it open the local WebSocket directly. The launcher sets the iframe name to its origin (e.g. `http://192.168.4.1`). The app reads `window.name` and connects to `/ws` on that host. A standalone tab shows instructions and never opens a socket. Apps and Settings share a socket and use browser history for internal navigation. Opening an installed app releases the socket and navigates the top window to `/apps/{id}`. The browser may request local network permission or block a connection from a public HTTPS site to a plaintext LAN adapter. Use a trusted network. Commands and Wi-Fi credentials travel in plaintext over `ws://`.

- **Apps** reads the board’s list at startup and after reconnecting. Use **Add app** to enter a URL, optional name and icon. Tap the pencil to edit or delete with confirmation. Saving checks for concurrent changes and writes the list over the same socket. Changing the URL changes the bookmark.
- **Wi-Fi** scans when opened and shows the strongest result per network name, ordered by signal. Tap **Rescan** to refresh. Choose a network, enter its password if required, and tap **Connect**. Hidden networks cannot be added manually.
- **Access point** shows the name and channel the adapter uses if it cannot join the saved Wi-Fi network. **Save** stores them for next time. **Save and start** also switches the adapter to that open network immediately.
- **mDNS** sets the local address. Enter a unique name like `garage-1` and save to use `http://garage-1.local/` on the same network. The ESP32 saves the name across restarts. If you opened the adapter using the previous name, follow the updated link. **Restore default name** fills in the MAC-based name on both the mDNS and Access point screens. Save each independently.
- **Remote** saves a WebSocket URL for outbound CAN diagnostics. Start `make remote` or `make remote-tunnel` in the firmware project and paste the printed adapter URL. Select **Enable Remote** to see live status, connection time, bytes received and sent, and reconnects. The screen refreshes once per second while visible. The adapter reconnects in Wi-Fi station mode after a restart. **Disable Remote** clears the saved URL and lets you edit the address. **Disconnect all clients** pauses Remote until you resume it or restart the board. Anyone who can reach the computer's LAN command port can send CAN commands.
- **LED** lists the configured active-high outputs. Use **+ Add LED** and choose a free GPIO for each indicator. Expand any row to change its GPIO or remove it. The preview follows the list, up to three LEDs. Removing the last LED disables the indicators. Save and restart to apply the settings.
- **CAN** and **LIN** use separate screens. Each one checks pin assignments across buses and LEDs. Restore defaults only changes the selected bus. Save writes the complete profile. An explicit restart activates all saved changes.
- **Identity** edits the ATI, STI and STMFR replies. Save to apply defaults.
- **Terminal** shows commands on the right and live replies on the left. Send with Enter or the arrow. The arrow becomes Stop during a command. Stop closes the session and reconnects. The trash icon clears the local conversation.
- **Firmware** checks OTA status or sends a local binary in blocks after confirmation. Keep the adapter powered and the iframe open until verification completes. After reboot, Settings checks that the active partition changed and matches the selected boot partition.

## Recover a busy adapter

If Apps cannot open its socket, **Disconnect all clients** appears on firmware that supports recovery. Confirm to interrupt active diagnostics and uploads. The button creates a form only on confirmation. Its empty POST goes to the adapter’s `/disconnect` and navigates the top window back to Apps. The previous Apps tab pauses when it receives WebSocket close code 4001. A short-lived cookie gives the redirected launcher priority over other clients that retry automatically.

## Checks

`npm run lint` runs strict TypeScript checks, type-aware ESLint, React Hooks, accessibility rules, Stylelint and Prettier. Warnings fail the check. Use `npm run format` for formatting.

`npm test` runs the protocol tests. `npm run test:e2e` uses a freshly built `dist/`, Chrome locally or Playwright Chromium in CI, a loopback HTTP launcher and a WebSocket simulator. Run `npm run check` to lint, test, build and run the browser scenarios in sequence. No real adapter is changed by these tests.
