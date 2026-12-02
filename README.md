# Tier Lists

A small tier list maker that runs on GitHub Pages: **https://ellioshow1.github.io/tier-lists/**

- Drag items into tiers, or tap one and pick a tier (handy on phones).
- Click a tier's label to rename it, recolour it, move it, or add/delete rows.
- **Share link** puts the whole tier list in the URL, so friends can see it with no sign-up and then make their own.
- **Save image** exports a PNG.
- Progress saves in the browser automatically (keys start with `tierLists.v1.`).

## Lists so far

| id | List | Items |
| --- | --- | --- |
| `sydney-cinemas` | Sydney Cinemas | 56 venues in Greater Sydney (multiplexes, indies, outdoor and drive-in) |

## Adding a new list (games, memes, ...)

Each list is one JSON file in `categories/`. Nothing else needs to change.

1. Copy `categories/_template.json` to `categories/<id>.json`. The id is lowercase letters, numbers and dashes, for example `video-games`.
2. Fill in the title, emoji, description and `items`.
3. Add the id to `categories/index.json`:
   ```json
   { "lists": ["sydney-cinemas", "video-games"] }
   ```
4. Commit and push. The new list shows up on the home page and lives at `#/<id>`.

### List fields

| Field | Required | What it does |
| --- | --- | --- |
| `title` | yes | Name shown on the card and the page |
| `emoji` | no | Icon on the card and page title |
| `description` | no | One line on the home page card |
| `itemNoun` | no | Plural word for the items ("games"), used in search and counts |
| `items` | yes | The things to rank (see below) |
| `tiers` | no | Starting rows as `{ "label", "color" }`. Defaults to S A B C D F |
| `filters` | no | Dropdowns over the Unranked pool, e.g. `{ "key": "platform", "label": "Platform" }`. Each `key` reads `item.tags[key]` |
| `colorBy` + `colors` | no | Colour each tile by one of its tags, e.g. `"colorBy": "chain"` with `"colors": { "Hoyts": "#ff4d5e" }` |
| `credits` | no | Small print under the list (sources, last updated) |
| `imageStyle` | no | `"cover"` (default): the picture fills the tile with a caption, good for memes and box art. `"background"`: the picture sits behind the normal tile text (badge, label, subtitle), as on the cinema tiles |

### Item fields

| Field | Required | What it does |
| --- | --- | --- |
| `id` | yes | Unique and **never changed** once shared, because share links and saved lists refer to it |
| `name` | yes | Full name, used for search, tooltips and the share/move bar |
| `label` | no | Short text on the tile (defaults to `name`) |
| `subtitle` | no | Small grey line on the tile |
| `badge` | no | Small coloured word at the top of the tile |
| `image` | no | Picture for the tile. A path relative to `categories/` (e.g. `images/video-games/zelda.jpg`) or a full `https://` link. With an image, `label` becomes a caption; leave `label` as `""` for picture-only tiles (memes) |
| `credit` | no | `{ "author", "license", "url" }` for the picture. Any list with credits gets a **Photo credits** link under it, which Creative Commons photos need |
| `color` | no | Tile colour, overriding `colorBy` |
| `tags` | no | Values for the filters, e.g. `{ "platform": "Nintendo" }` |

Images from other websites only show in **Save image** if that site allows cross-origin use, so it's safest to put picture files in this repo (e.g. `categories/images/<id>/`).

## Running locally

Any static file server works, for example:

```
python -m http.server 8793
```

then open http://127.0.0.1:8793/. Opening `index.html` straight from disk does not work, because browsers block loading the list files over `file://`.

## Data

The Sydney cinema list was checked in December 2026 against the Hoyts, Event, Reading, Palace, Dendy and United websites, current maps listings, and OpenStreetMap (© OpenStreetMap contributors, ODbL). Tile photos are freely licensed (Wikimedia Commons, plus Flickr found via Openverse), resized and cropped, with every author and licence listed under **Photo credits** in the app. Closed venues are left out; seasonal outdoor screens (Moonlight, OpenAir and so on) are included. Anyone can add a missing one in the app with **+ Add your own**.

Drag and drop uses [SortableJS](https://github.com/SortableJS/Sortable) (MIT), loaded from jsDelivr.
