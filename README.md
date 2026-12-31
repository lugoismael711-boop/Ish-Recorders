# Ish Recorders

A browser-based voice **recorder + live transcriber**. Everything runs client-side — no server, no API keys, no uploads. Your audio and transcripts never leave your machine.

## Features

- 🎙️ **Record audio** from your microphone (MediaRecorder API)
- 📝 **Live transcription** as you speak (Web Speech API)
- ⏸️ Pause / resume while recording
- 📊 Real-time waveform visualizer
- 💾 **Local library** — recordings saved in your browser (IndexedDB)
- ▶️ Play back any recording
- ✏️ Edit titles and transcripts, copy transcript to clipboard
- ⬇️ Download audio (`.webm`/`.m4a`) and transcript (`.txt`)

## Usage

It's a static site — just open `index.html`.

```bash
# Option A: open the file directly
open index.html        # macOS   (or: xdg-open index.html on Linux)

# Option B: serve it (recommended — some browsers restrict mic on file://)
python3 -m http.server 8000
# then visit http://localhost:8000
```

Click **Record**, allow microphone access, and talk. Click **Stop & Save** to
add it to your library.

## Browser support

- **Audio recording** works in all modern browsers (Chrome, Edge, Firefox, Safari).
- **Live transcription** uses the Web Speech API, which currently works best in
  **Chrome** and **Edge**. In other browsers, recording still works — you just
  won't get the automatic transcript.

## How it works

| Piece | Tech |
|-------|------|
| Capture | `getUserMedia` + `MediaRecorder` |
| Transcription | `SpeechRecognition` (Web Speech API) |
| Storage | `IndexedDB` (audio blobs + metadata) |
| Visualizer | `AudioContext` + `AnalyserNode` on a `<canvas>` |

No build step, no dependencies. `index.html`, `css/styles.css`, and the two
scripts in `js/` are the whole app.

## Train Home (`train/`)

A separate app, live at <https://train-home.vercel.app>: the **quickest way home**, or to any saved place,
from where you are right now, by train, bus, car or on foot.

- Uses Google's **Routes API** and **Maps JavaScript API**. First run asks for your home address and a Google Maps
  API key, which are kept only in your browser (`localStorage`), never committed.
- **Live times** for the subway and PATH come from their public feeds, through `api/`. NJ Transit and MTA buses need a
  free login each, set on the server as `NJT_USERNAME`, `NJT_PASSWORD` and `MTA_BUS_KEY`.
- **Take me home**, in Next trains, lists the next trains that lead home from where you are and when each gets you there, with the one
  before if there's still time to catch it (`homeward.js`). Tap one for its directions.
- **Preferred or not**: tap a train or a station in the directions to mark it. With a train marked Not preferred it looks for another
  way: other trains between the same stations, another station close by, or a bus.
- **Walking** is offered with street directions when it's within about two miles, and comes first when it's quick.
- **Without service** the app still opens and shows the last route. `saved.js` keeps the last one to each of five places
  for a week, in the browser only; `sw.js` keeps the app itself.
- **Hold this route** keeps a trip on screen, also after the app was closed, until it's unchecked or over. Its steps are checked off
  by hand, or by being at one of its stations (`hold.js`). It's kept in the browser only. In **All stops and transfers** the stop
  they're at, or get to next, stands out: by their location, or without one by where their train is (`stops.js`). The live feed
  leaves out the stops a train has been to, so `lib/express.js` adds those from the timetable, to keep following the same train.
  On a day of changes many trains aren't in the timetable; those get the stops of one like them.
- **Trains on your route**: while a route is held, Next trains starts with the trains that fit what's left of it, also from a station along
  the way, and when each gets you there. Tapping one puts it in the route and moves the rides after it (`onroute.js`).
  The held route itself has the same list as **Pick your train**, for the ride to take now, and **Pick another train** for later ones.
- **Where to stand**: under Get off, tap the car (and door) that was closest to the exit or transfer. `spots.js` shows it under
  Get on for the same ride from then on. It's kept in the browser only. Train sizes are listed at the top of that file. Until one is
  saved, `guess.js` suggests about three cars at simpler subway stations, always as a guess: by the way out closest to where they're
  going, or by where the next train is. The stairs themselves aren't in any public list. At the 87 stations with some elevators,
  escalators or stairs on record, 88% of those were at the cars it names for the nearest way out. It's worked out on the phone, so no
  address is sent.
- **Looks**: two categories in My preferences. Twelve are named after Taylor Swift's eras with a bracelet on top; six after Lisa
  Vanderpump's places with a neon sign, and a favorite from the cast who comes along with their lines. SUR with Scheana is the main
  one, until someone picks for themselves. `eras.css` has the colors and `eras.js` the rest, all drawn by hand: no photos, lyrics or
  logos, and only lines the cast is known for go in quotation marks. A photo someone puts on a cast member is kept in their browser
  only. The plain look is `train.css` alone, so anything for the looks stays under `[data-era]`, or `[data-kind]` for one category.
- **Station map**: under a subway station (or PATH in Manhattan) in the directions, its outline, entrances, elevators and escalators on
  the street map (`stationmap.js`), from the MTA's open data. There are no public floor plans.
- `node build.js` writes the station, bus stop, street and store lists from public data (they aren't committed).
  `highways.json` is made by hand with `node tools/highways.js` when highways change, and `platforms.json`, for where to stand,
  with `node tools/platforms.js` when subway stations do.
- `node tests/onoff.cjs 393` and the others there check it in a phone-sized browser, with made-up Google answers. They need
  Playwright and the station lists from `node build.js`.

## Privacy

All data stays in your browser. Clearing your browser's site data for this page
removes every saved recording.
