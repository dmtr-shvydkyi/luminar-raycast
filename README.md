# Luminar for Raycast

Search and open any Luminar tool, view or action from Raycast — on macOS.

Type `erase`, `lens correction` or `hsl`, press Enter, and Luminar comes to the front with that tool (or that part of
a tool, like Develop → Optics) open and scrolled into view.

## What it can do

- **Tools** — every tool in the Tools and Extra panels, grouped by Luminar's own sections. Collapsed sections, a closed
  panel or being in Catalog are handled for you.
- **Sliders and subsections** — search by what you want to change, not by tool name: `vignetting`, `chromatic
  aberration`, `perspective`, `denoise` all lead to the right tool and subsection.
- **Views** — Catalog, Presets, Edit, AI Assistant, Compare, Full Screen Preview, Histogram.
- **Account and app** — Upgrade Plan, My Plan, Settings, Check for Updates, User Guide, Keyboard Shortcuts and more.
  Items that open a web page are marked ↗.
- **Recent** — the last five things you opened, on top.
- **Your version of Luminar** — the list adapts to the tools your Luminar actually has, including older ones such as
  Relight AI or Portrait Bokeh AI.

Success is silent: Luminar just opens what you asked for. A HUD appears only when something is in the way (no photo
open, a generative tool in progress, a missing permission).

## Requirements

- macOS and Luminar (tested with 1.29.1)
- Raycast needs **Accessibility** access: System Settings → Privacy & Security → Accessibility. On first use macOS also
  asks to let Raycast control System Events.

## How it works

Luminar has no deep links for tools, so the extension drives Luminar's interface through macOS Accessibility
(AppleScript + System Events). Elements are found by their internal identifiers, so it works with any interface
language. Discovery of the available tools is read-only: it never clicks anything or launches Luminar.

## Development

```bash
npm install
npm run dev
```

Scripts for checking the extension against a running Luminar (a photo must be open in Edit, and the terminal needs
Accessibility access):

| Command | What it does |
|---|---|
| `npm run check-luminar` | Opens every tool and prints the result and timing |
| `npm run check-items` | Same for views and menu actions |
| `npm run harvest-controls` | Re-reads subsection and slider names into `src/controls.json` after a Luminar update |

## Disclaimer

Unofficial. Luminar is a trademark of Skylum. Icons are Luminar's own.

## License

[MIT](LICENSE)
