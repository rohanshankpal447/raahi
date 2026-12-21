# Destination pack format

A pack is one JSON file in `data/packs/`, listed in `data/packs/index.json`. `data/packs/hadoti.json` is the reference example.

| Key | Meaning |
|---|---|
| `id`, `name`, `region`, `summary` | Identity and one-line description |
| `bestMonths` | Month numbers, 1 to 12 |
| `updated`, `sources` | When facts were checked and where from |
| `center` | `[lat, lng]` for the map |
| `loop` | Town ids in a sensible travel order |
| `sun.rise`, `sun.set` | 12 `HH:MM` values, January to December |
| `towns[]` | `id, name, full, lat, lng, rail, airport, q` (`q` is the Google Maps search text) |
| `legs[]` | `a, b, km, hrs, route` between towns; `route` links on-the-way places |
| `places[]` | See below |
| `stays[]` | `town, name, type, band, note, q` |
| `bands` | Typical per-night price range for `budget`, `mid`, `upper`, `luxury` |
| `bookings[]` | `what, for (place id), leadDays or alwaysOpen, url, rule, fees` |
| `compare` | `from`, `rows[] (mode, best, hrs, cost, lost, note)`, `caveat` |
| `trains[]` | `no, name, from, to, dep, arr, dir, days` |
| `tips[]` | Short practical lines |

## Places

| Key | Meaning |
|---|---|
| `id`, `town`, `name` | Required |
| `cat` | Any of heritage, nature, wildlife, food, spiritual, adventure, shopping, photography, art |
| `prio` | 3 must-see, 2 good, 1 optional |
| `dur` | Hours on site |
| `open`, `close` | `HH:MM` |
| `sessions` | Opening sessions for places with a midday break, e.g. `[["09:00","12:00"],["15:00","18:00"]]` |
| `best` | sunrise, morning, afternoon, sunset or evening. Sunrise, sunset and evening are strict |
| `slots`, `slotsByMonth` | Fixed time windows, such as safari drives or shows |
| `closed` | Weekdays closed, Sunday is 0 |
| `closedMonths`, `seasonMonths` | Months shut, or months when worth visiting |
| `repeat` | How many times the planner may schedule it (two safaris) |
| `gem` | Locals love it, tours skip it |
| `onRoute` | A leg `route` id; scheduled during that drive |
| `permit` | Needs advance booking |
| `kind` | `safari`, `meal` or `show` (meals and shows do not count towards the daily cap) |
| `lat`, `lng`, `approx` | Coordinates; `approx: true` if not exact |
| `q`, `tip`, `why` | Maps search text, practical tip, reason shown in the Why chip |

The prompt that asks Claude for a pack is in `js/views/about.js` (`packPrompt`).
