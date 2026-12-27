# Templates and their building blocks

Release 1 ships about 10 templates per job, 80 in all (plan › 1.1.3). This file is the list and the rules each one
follows. A template is a JSX text file in `templates/`, built on auto layout so it resizes.

## Rules every template follows

- **Auto layout all the way down.** Frames use `flex`, `w`/`h` as `fill` or `hug`, and `gap`/padding, never loose
  `x`/`y`, except for decoration that's meant to overlap. A frame whose children should sit side by side when wide
  and stacked when tall ends its name in `⇄`, and a layer that can go when space is tight (a kicker, a note, a
  picture) ends its name in `?`, listed from most to least needed. Gate 0's resize prototype re-flows these
  (docs/gate0.md › Check 5); the product keeps both marks in the template's data instead of its layer names.
- **What a reader acts on never drops**: the name of the event, person or business, the date and time, the place, the
  price, how to reply or get in, and any word that qualifies an offer ("up to", "from"). It never carries `?` and never
  sits inside a layer that does, since hiding a parent hides all it holds. Decoration, kickers and taglines go first,
  then second pictures, then the main picture (reviews of parts 9–13, 2026-12-20: 15 templates dropped a fact first).
- **Fonts: OFL only, served from design.hubnx.com.** The set is below. No font from an outside server at run time.
- **Templates and slide themes are ours, under CC0-1.0**: anyone may use, change and sell what they make from them, with no credit asked, as the terms page says (decided by design 12-21; a standard published text, not a custom one). Fonts stay OFL-1.1 and the code AGPL-3.0.
- **Pictures: our own, or CC0, each credited on `/licenses/`.** A picture slot is a shape with a soft gradient, and
  `templates/pictures.json` names the photo that goes over it when the template opens: the file is in `public/pictures/`
  (a JPEG under 200 KB), its source and licence in `licenses/pictures.json`. The 93 photos come from Wikimedia Commons,
  where every one was marked CC0 on 2026-12-22. Its "(Unsplash)" photos are from before 5 June 2017, when Unsplash gave
  them under CC0. Newer ones, and Pexels, may not be redistributed as part of another service (plan › Not doing).
  - The gradient alone must look finished: it stays when a photo doesn't load.
  - No recognisable face, no brand, no readable sign.
  - **The words say what the photo shows** (the dish, the place, the dog), and an invented person is never named as its
    photographer.
- **Words a real person would write**, in plain English, with a real-looking date, place and price, never lorem ipsum.
- **Checked at every size before it ships**: one render per platform size from hubnx Photo's `platform-sizes.ts`
  in `hubnx/web-parts`, and no text may spill out of its frame (Gate 0's spill check).

**A gallery's order** is `src/templates/gallery.ts`: six templates unlike one another first (the first of them stands for its
job on the start page and in shared links), the rest by file name. It also names the two that stay out of the lists.

## The fonts (all OFL, from Google Fonts' repository, self-hosted as woff2)

| Family | For | Why |
|---|---|---|
| Inter | body text, UI-like layouts | Bundled with the engine already |
| Caveat | handwritten accents | The engine's own copy didn't reach text in the browser (Gate 0), so ours is served |
| Poppins | friendly headlines | Common in `.fig` files (substituted in Gate 0's round trip) |
| Space Grotesk | modern headlines | Common in `.fig` files; its absence made a title overlap in Gate 0 |
| Montserrat | bold posters | Most used display sans on posters and flyers |
| DM Sans | clean body text | Pairs with any display face |
| Playfair Display | elegant invitations | Serif for weddings, menus, invitations |
| Bebas Neue | tall thumbnail text | The YouTube-thumbnail look |
| Lora | serif body | Invitations and letters |
| Titillium Web | tech posts | Common in `.fig` files (substituted in Gate 0) |

The same files also stand in for these families when an opened `.fig` asks for them, so imports keep their layout.

## The list, about 10 per job

| Job (page) | Templates |
|---|---|
| Instagram post (`/instagram-post`) | sale announcement · new product · quote · event date · before and after · tip list · giveaway · testimonial · "we're hiring" · opening hours |
| YouTube thumbnail (`/youtube-thumbnail`) | review ("I tried it for 30 days") · how-to · versus · reaction · top 10 · tutorial step · vlog day · podcast episode · gaming · news explainer |
| Flyer (`/flyer`) | bake sale · yard sale · lost pet · class or workshop · church event · tutoring · cleaning service · grand opening · fundraiser · open house |
| Poster (`/poster`) | concert · school event · movie night · safety notice · science fair · conference · art show · farmers market · sports tryouts · motivational quote |
| Banner (`/banner`) | website hero · LinkedIn cover · X header · YouTube channel art · Facebook cover · Etsy shop banner · email header · Twitch banner · event banner · sale banner |
| Invitation (`/invitation`) | birthday · wedding · baby shower · graduation · dinner party · housewarming · retirement · bridal shower · kids' party · holiday party |
| Logo (`/logo`) | monogram · wordmark · badge · bakery · coffee shop · fitness · real estate · photography · consulting · podcast |
| Slide (`/slide`) | title · section · three points · quote · big number · timeline · team · comparison · picture and caption · thank you (each also exports as a theme for Write's slides: plan › 1.12) |

Made first, for Gate 0: bake-sale flyer, webinar post, video thumbnail (`templates/`).
