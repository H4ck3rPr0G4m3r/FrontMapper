# Play on TeamStats: hand-off contract

FrontMapper's **Play on TeamStats** button sends the map the user is editing to TeamStats' map
creator, which uploads it to the Map Gallery and lets people play it.

TeamStats' upload API takes requests only from its own site (Discord login cookie, no CORS), so
FrontMapper never calls it. FrontMapper opens TeamStats' page in a new tab and passes the map over
`postMessage`. TeamStats' page, logged in on its own origin, does the rest.

## Flow

1. The user clicks **Play on TeamStats**. FrontMapper opens
   `https://teamstats.pro/map-creator.html?from=frontmapper` in a tab named `frontmapper-teamstats`.
   A second click reuses (reloads) that tab.
2. TeamStats' page loads and tells its opener it is ready:
   `{ type: "frontmapper:ready", version: 1 }` (targetOrigin `"*"`; it carries no data).
3. FrontMapper sends the map, only to the TeamStats origin, with both PNGs transferred:
   `{ type: "frontmapper:map", version: 1, map }`
4. TeamStats checks that the message came from an allowed origin and from `window.opener`, then
   replies straight away, before it does any heavy work:
   `{ type: "frontmapper:received", version: 1 }`, or `{ type: "frontmapper:error", message }`.
5. TeamStats loads the map into the creator. The user reviews it, logs in with Discord if needed,
   and submits it to the gallery.

FrontMapper gives up and tells the user to use **Export** if no `ready` arrives within 30 s, if no
reply arrives within 15 s of sending, or if the tab is closed.

## The `map` object

| Field        | Type          | What it is |
|--------------|---------------|------------|
| `name`       | string        | Name shown to players. |
| `folder`     | string        | OpenFront folder name (lowercase, no spaces). |
| `imagePng`   | ArrayBuffer   | OpenFront's source `image.png`, the same file as in the export zip. |
| `info`       | object        | OpenFront's `info.json`: `name`, `nations` (coordinates, flag, name). |
| `manifest`   | object        | `frontmapper.json`: width, height, land tiles, tool version, data sources. |
| `credits`    | string        | Markdown credits for the data the map was made from. Please show it with the map. |
| `previewPng` | ArrayBuffer   | The map after OpenFront's generator runs, at most 1200 px wide. Fine as a thumbnail. |

Breaking changes bump `version`. Adding fields does not.

## Allowed origins

- `https://h4ck3rpr0g4m3r.github.io` (FrontMapper on GitHub Pages)
- `http://localhost:5173` while testing against FrontMapper's dev server, if wanted.

## TeamStats side

[`teamstats/receiver.js`](teamstats/receiver.js) is a drop-in implementation. In `map-creator.js`
the existing `openTemplate()` already turns an OpenFront `image.png` + `info.json` into an editor
map; split its body into a function that takes the image blob and info, and call it from `onMap`.

## Testing FrontMapper against another page

Build or run FrontMapper with `VITE_TEAMSTATS_URL=<url>` to point the button somewhere else (a
staging TeamStats, or a local copy of the creator). The URL's origin is where the map is sent.
