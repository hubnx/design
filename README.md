# hubnx Design

**A free design app in your browser. It opens Figma files, needs no account, and your designs never leave your device.**

<a href="https://design.hubnx.com/">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/pictures/editor-dark.webp">
    <img src="docs/pictures/editor-light.webp" alt="hubnx Design with a bake sale flyer open: the tools on the left, the flyer in the middle." width="760">
  </picture>
</a>

Open [design.hubnx.com](https://design.hubnx.com/) and pick what you're making: a poster, a flyer, an Instagram post, a slide. Change the words in a template and download it. There's no watermark and nothing to install.

[Open the app](https://design.hubnx.com/) · [Privacy](https://design.hubnx.com/privacy/) · [Licenses](https://design.hubnx.com/licenses/)

## What it does

- **Starts from the job**: Instagram posts, YouTube thumbnails, flyers, posters, banners, invitations, logos and slides. Pick one of more than 200 templates or a blank page.
- **Opens Figma files** (`.fig`), SVG and pictures, and saves `.fig` files too.
- **Makes room for your words.** Every template is a real layout, so a longer headline moves the rest along instead of covering it.
- **Shows one design in two views**: Easy, with the few tools most people need, and Designer, with pages, layers, auto layout and components.
- **Downloads** PNG (with a transparent background if you like), JPG, WebP, SVG, PDF and `.fig`. Pictures come out at up to 3 times the size.
- **Checks your work**: words that are hard to read on their background, pictures without a description, missing fonts, and the parts of a post that Instagram, TikTok and others cover with their own buttons.

It isn't finished. You can't yet turn one design into every platform's size at once, it comes with eleven font families (you can add your own font files), and two people can't work on one design together.

Your designs stay in your browser's storage, and a browser can clear that. Safari may do it after 7 days without a visit. *Save as file* keeps a copy.

## What's missing for you?

We want hubnx Design to be the best free design app for everyday jobs, and we work on it every day. What did you try to make that didn't work out? [Open an issue](https://github.com/hubnx/design/issues) or write to [design@hubnx.com](mailto:design@hubnx.com).

## For developers

- **It's built on [OpenPencil](https://github.com/open-pencil/open-pencil)**, the open-source engine that reads and writes Figma's files and draws with Skia. Only [src/engine/](src/engine/) may call it, and a test fails when another folder does.
- **A template is a text file**, one small JSX file in [templates/](templates/). Tests check each one's words and fonts, and that nothing runs out of its frame.
- **Your designs are never uploaded.** Only two things are sent: a feedback report, when you press *Send*, and, in the web app, the first time you download a design on a day, a request for [one small file](https://design.hubnx.com/count.txt) by which we count how many people finish one. The live site's content policy, which your browser shows among the page's response headers, names the only two servers a page may connect to: its own, and hubnx.com for those reports.
- It's TypeScript, with Vue in the editor alone. The other pages are plain HTML, so they open fast.

## Build it yourself

You need Node 24 and [pnpm](https://pnpm.io).

```sh
pnpm install
pnpm thumbnails
pnpm dev
```

Then open http://localhost:4170. [CONTRIBUTING.md](CONTRIBUTING.md) says how the code is laid out and which checks to run.

## License

[AGPL-3.0](LICENSE). The templates are CC0: change them and sell what you make, no credit needed. The fonts, photos and libraries keep their own licenses, all listed at [design.hubnx.com/licenses](https://design.hubnx.com/licenses/).

Made by [Hub Nexus](https://hubnx.com).
