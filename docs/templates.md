# Templates

A template is one small JSX file in [templates/](../templates/). Its file name is lowercase, with digits and hyphens, and starts with the kind of work it's for, so `flyer-summer-camp.jsx` is in the flyer gallery by itself. It's a real layout: a longer headline moves the rest along instead of covering it.

**To add one**, copy a template close to what you have in mind and give it a new name. `pnpm thumbnails` draws its preview and `pnpm dev` shows it in the gallery. Then add it to one of the tests beside it, with the names of the layers that must never disappear, such as `'lawn-care': ['Business', 'Service', 'Rate', 'Scope', 'Area and start', 'Contact']` in [flyer-4.test.ts](../templates/flyer-4.test.ts), and run `pnpm test`. A new slide's name also joins the list `laterSlides` in [slide-looks.test.ts](../src/theme-export/slide-looks.test.ts).

## The rules

- **Auto layout all the way down.** Frames use `flex`, with `gap` and padding. The outer one has a name and its size in pixels, such as `w={1080} h={1080}`; inside it, `w` and `h` are `fill` or `hug`. Only decoration that's meant to overlap has a loose `x` and `y`, and its name says `decoration`.
- **Two marks get a template ready for other sizes.** A frame whose name ends in `⇄` puts its children side by side when it's wide and stacks them when it's tall. A layer whose name ends in `?` can go when there's no room, the last one in the file first. The app keeps both marks in the design's data and takes them out of the names. It can't change a design's size by itself yet, so for now only the tests use them.
- **What a reader acts on never goes**: the name of the event, person or business, the date and time, the place, the price, how to reply or get in, and any word that limits an offer ("up to", "from"). It never carries `?`, and no frame around it does. Decoration and taglines go first, then the smaller pictures, then the main one.
- **Words a real person would write**, in plain English, with a date, a place and a price, never lorem ipsum.
- **Nothing in it belongs to anybody.** Web addresses end in `.example`, handles have a hyphen (Instagram, TikTok and X allow none), and phone numbers are ones kept for fiction, such as 555-0100 to 555-0199. A street beside a town's name is one that town doesn't have: look it up first, for the US on [geocoding.geo.census.gov](https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?form), elsewhere on [openstreetmap.org](https://www.openstreetmap.org). A date falls on the weekday beside it and is still to come.
- **It's easy to read**: text stands out from its background by at least 4.5 to 1, or 3 to 1 from 24 px up, and nothing runs out of its frame.
- **Fonts come from the table below.** We serve them from our own site, so no template asks another server for one.
- **Pictures are ours or CC0.** A picture's place is a shape with a soft gradient, and [templates/pictures.json](../templates/pictures.json) names the photo that goes over it.
  - The photos are JPEGs under 200 KB in `public/pictures/`, each credited in [licenses/pictures.json](../licenses/pictures.json) with its title, author, page, licence (`CC0-1.0`) and the day you read it there. They're all from Wikimedia Commons, marked CC0 there. Its "(Unsplash)" photos are fine too: they date from before June 2017, when Unsplash gave its photos under CC0.
  - The gradient has to look finished alone, for when a photo doesn't load.
  - A photo shows no face you could recognize, no brand and no sign you could read.
  - The words say what the photo shows, and never name an invented person as its photographer.
- **Templates and slide themes are given away under CC0-1.0**, the ones you add too: anyone may use, change and sell what they make from them, with no credit asked.

## A gallery's order

[src/templates/gallery.ts](../src/templates/gallery.ts) names the six templates that open each gallery, unlike one another. The first of them stands for its kind of work on the start page and in shared links. The rest follow by file name.

## The fonts

All ten families are under the SIL Open Font License. They also stand in when a `.fig` file asks for them, so it keeps its layout.

| Family | For |
|---|---|
| Inter | body text, layouts that look like an app |
| Caveat | handwritten accents |
| Poppins | friendly headlines |
| Space Grotesk | modern headlines |
| Montserrat | bold posters |
| DM Sans | clean body text |
| Playfair Display | weddings, menus, invitations |
| Bebas Neue | tall text on thumbnails |
| Lora | letters and longer text with serifs |
| Titillium Web | tech posts |
