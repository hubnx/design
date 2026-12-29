# Contributing to hubnx Design

Thanks for helping. hubnx Design is a free, open-source design app in the browser (AGPL-3.0).

## Before your pull request is merged

Before your first pull request is merged, sign the CLA by commenting on it. Signing for a company? Write to design@hubnx.com for the Corporate CLA.

For anything larger than a fix, open an issue first, so you don't build what we can't take.

## Where things are

| Folder | What is in it |
|---|---|
| `templates/` | The templates, one JSX file each, with their tests. The rules they follow: [docs/templates.md](docs/templates.md) |
| `src/templates/` | The gallery: which templates each kind of work shows, and in what order |
| `src/pages/`, `index.html` and the folders named after a kind of work | The start page and the pages around the editor, in plain HTML |
| `src/editor/` | The editor's window: the Easy and Designer views, panels, menus, keys |
| `src/engine/` | Everything that touches a design: opening, drawing, changing, checking and exporting it. The only folder that may import `@open-pencil` |
| `src/storage/` | Keeping designs and their pictures in the browser. The fonts people add: `src/engine/user-fonts.ts` |
| `src/download/` | The download dialog and its formats |
| `src/styles/tokens.css` | Every color and size |
| `phone/`, `phone.config.ts`, `phone.check.js` | The same editor as an app for phones and tablets: its icon, its settings, its check |
| `gate0/` | Measurements of the engine from before the app was built. The template tests still use its resizing |

## Run and check

With Node 24, [pnpm](https://pnpm.io) and Python 3, which one of the tests reads the sitemap with:

| What | Command |
|---|---|
| Install | `pnpm install` |
| Draw the templates' previews | `pnpm thumbnails` |
| Run it | `pnpm dev`, then open http://localhost:4170 |
| Check it | `pnpm test`, `pnpm build` |

A few rules: colors and sizes come from `src/styles/tokens.css`, every control works from the keyboard and has a name a screen reader reads, and no design leaves the browser.
