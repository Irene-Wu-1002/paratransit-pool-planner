# Paratransit Pool — Ride Planner

A working prototype of a paratransit booking app for riders in New York City, built for Cornell Tech Product Studio. Riders can book a door-to-door ride, see a real driving route on a map, get matched into a **shared ride**, and manage their upcoming trips.

The app is designed for older adults and riders with disabilities. Accessibility comes first: large text options, large touch targets, visible focus rings, screen-reader announcements, and one clear primary action per screen.

> **This is a prototype.** It doesn't connect to any paratransit provider. Bookings and booking references stay in the browser, and nothing is sent to a real booking system. Shared-ride matching is real, but the other riders are made-up examples: some are hand-written, and the rest are placed along each trip's own route.

## Features

- **Book a ride in three steps:** trip details, travel needs, review.
  - Address search with live suggestions for the Access-A-Ride service area: the five boroughs, plus 3/4 mile past the city line into Nassau and Westchester (no New Jersey). Places outside it are listed last, marked, and can't be booked. For stores with many branches, such as CVS, the closest ones come first. "From" is sorted by distance from the rider's location if they allow it, or from the "To" address if not. "To" is sorted by distance from the "From" address.
  - Choose a pickup time or an arrive-by time, plus an optional appointment time. Pickup times must be at least 1 hour from now, and arrive-by times at least 2 hours. Pickup is also at least 1 hour after booking, and the app says when that makes an arrive-by ride late.
  - Travel needs: mobility device (none, cane/walker, wheelchair), companions, service animal, entrance, unit, driver instructions and notes.
  - On the travel-needs step, you can save your needs as defaults for future bookings.
- **Route preview:** an interactive map and an estimated driving time and distance for each trip.
- **Shared-ride matching:** before confirming, each ride is matched with other ride requests. The rider sees every stop with its time, the van's real route, and the minutes sharing adds (20 at most).
- **My trips:** upcoming and past rides, ride status, modify booking, and cancel. Cancelling shows a warning about late-cancellation rules, and you can undo a cancellation.
- **Saved places:** nicknamed addresses (Home, Clinic, and so on) for faster booking.
- **Text size:** Standard, Large or Largest. You can change it from the top bar or from Settings.
- **Help:** plain-language answers about booking, pickup windows and shared rides.

## Tech stack

- [React 19](https://react.dev/) + TypeScript, built with [Vite 8](https://vite.dev/)
- [Tailwind CSS v4](https://tailwindcss.com/) via `@tailwindcss/vite` (no Tailwind or PostCSS config file)
- [MapLibre GL](https://maplibre.org/) for maps, [Lucide](https://lucide.dev/) for icons
- [Atkinson Hyperlegible Next](https://fonts.google.com/specimen/Atkinson+Hyperlegible+Next) as the typeface
- Originally scaffolded in **Figma Make** (see `.figma/make/` and `AGENTS.md`)
- Deployed with **Firebase Hosting**

### External services

All of these are free, public, keyless services. Address search gets the text a rider types and a rough location (about 1 km) for the rider or the other end of the trip. The rider's own location is never saved. Routing gets the two trip locations, the sample riders' locations, and points along the trip's route. Notes, needs and names stay in the browser.

| Purpose | Service |
| --- | --- |
| Address search | [Photon](https://photon.komoot.io/) (OpenStreetMap data), limited to the NYC area. Optionally Google Places; see below |
| Driving routes | [OSRM public demo server](https://project-osrm.org/), rate-limited to one request per second |
| Map tiles | [OpenFreeMap](https://openfreemap.org/) "liberty" style |

The public OSRM and Photon servers are meant for demos and light use. A real deployment would need its own hosted geocoding and routing.

### Optional: Google address search

OpenStreetMap is missing many NYC clinics and stores, and Photon matches only names. Address search can use [Google Places API (New)](https://developers.google.com/maps/documentation/places/web-service/place-autocomplete) instead:

1. In Google Cloud, turn on **Places API (New)** for a project with billing set up. At prototype scale, usage stays within the monthly free amounts.
2. Create an API key. Restrict it to **Places API (New)** and to the app's sites as HTTP referrers (for example `paratransit-pool-planner.web.app/*` and `localhost:*`). The key ships inside the web app, so these restrictions are what protect it.
3. Put it in `.env.local` (git ignores it), then restart the dev server or rebuild:

   ```bash
   VITE_GOOGLE_MAPS_API_KEY=your-key
   ```

Without the key, Photon is used as before. With it, suggestions come from Google Autocomplete, and a place's location is looked up only when the rider picks it. Both calls share one session token, so Google bills them as one session. "Google Maps" is credited under the suggestions.

Google's terms don't allow showing Places results on a non-Google map. This is a prototype setup. The OpenFreeMap map shows only "Pickup" and "Drop-off" for places that came from Google. Two things still don't follow the terms: those places' coordinates are drawn on that map, and saved places and trips keep Google names and addresses in the browser, where only the place ID may be kept long term. Before real use, switch the map to Google Maps and store place IDs instead.

## Getting started

**Requirements:** Node.js 22 and pnpm. Versions are pinned in `.mise.toml`, so if you use [mise](https://mise.jdx.dev/), run `mise install`. npm also works, because a `package-lock.json` is checked in too.

```bash
pnpm install
pnpm dev
```

The dev server runs at <http://localhost:8443> (or at the port in `$PORT`).

### Scripts

| Command | What it does |
| --- | --- |
| `pnpm dev` | Starts the Vite dev server with hot reload |
| `pnpm build` | Builds the production app into `dist/` |
| `pnpm preview` | Serves the built `dist/` locally |
| `pnpm format` | Formats the code with oxfmt |
| `pnpm deploy:firebase` | Builds and deploys to Firebase Hosting (project `paratransit-pool-planner`) |

### Tests

The tests are plain Node scripts with no test framework and no network access. They need a Node version that runs TypeScript files directly (Node 22.18+ or 23.6+):

```bash
node src/lib/dateInput.test.ts     # date and time parsing and validation
node src/lib/time.test.ts          # booking notice (1 hour pickup, 2 hours arrive-by) and pickup estimates
node src/lib/pool.test.ts          # shared-ride matching rules
node src/lib/routeRiders.test.ts   # placing riders along a trip's route
node src/lib/geocode.test.ts       # closest-first ordering in address search (Photon and Google)
node src/lib/serviceArea.test.ts   # Access-A-Ride service area (NYC + 3/4 mile into Nassau and Westchester)
```

### Deploying

`firebase.json` serves `dist/` as a single-page app: every path rewrites to `index.html`, hashed assets are cached long-term, and `index.html` is never cached. To deploy, sign in to Firebase (`npx firebase-tools login`) with access to the `paratransit-pool-planner` project, then run `pnpm deploy:firebase`.

## How it works

### Routing

The app uses **hash routes** (`#/trips`, `#/plan/2`), so the browser Back button works and the app needs no server-side routing.

| Route | Screen |
| --- | --- |
| `#/` | Home |
| `#/plan/1` … `#/plan/3` | Booking flow (trip details, travel needs, review) |
| `#/saved/:id` | Booking confirmation |
| `#/trips` | My trips |
| `#/trip/:id` | Ride status and trip details |
| `#/shared/:id` | Shared-ride information |
| `#/help` | Help |
| `#/account` | Settings (text size, name, saved places, remove saved data) |
| `#/e3` | Ride-comparison research session (study mode only) |

### Data storage

There is no backend and no login. All of a rider's data (preferences, saved places, trips and any in-progress booking) is saved in the browser's `localStorage` under the key `paratransit-pool:planner:v1`. Clearing site data resets the app, and so does **Settings → Remove all saved information**. A sample upcoming ride (Roosevelt Island Senior Center → Weill Cornell Medical Center) is added the first time the app loads, so there's something to look at.

### Shared-ride matching

`src/lib/pool.ts` matches a ride with one or two other riders. They come from two places:

- **Sample riders** (`src/lib/sampleRiders.ts`): 67 hand-written requests that repeat every day, at real places. Most are on the Brooklyn waterfront (Red Hook to DUMBO, every 20 minutes north and every 45 minutes south). The rest are around Roosevelt Island, Queens, the Upper East Side, Midtown and southern Brooklyn. They are always tried first, so these demo areas behave the same as before.
- **Route riders** (`src/lib/routeRiders.ts`): when no sample rider fits, up to two riders placed along the trip's own route, so a ride anywhere in the city can be shared. Their stops are on local streets of the route (never on highways, bridges or tunnels), away from both ends and from each other. The first rider rides most of the way; the second rides a shorter middle part. Their needs (mobility, companions) are random but give way to fit the van. Their times are set from the van's drive so the trip can work, but the match still has to keep every rule below. The same route always gets the same riders. Routes under 1.2 km get none, since sharing them adds more than it saves.

1. Only sample riders whose trips come within 4 km of this trip are checked, up to 47 of them. The others count as too far out of the way.
2. One OSRM table request gets the driving time between every pickup and drop-off, route riders included. The server times at most 100 points at once, which is why there's a limit of 47.
3. The app tries every group of one or two sample riders, in every stop order. If none works, it tries both route riders together, then each alone. If that still fails (usually because slow boarding costs more than sharing saves on a short trip), it tries them once more as riders who board quickly, with no mobility device or companions.
4. It keeps only plans that follow all of these rules:
   - Arrive-by riders are dropped off on time, and at most 30 minutes early.
   - Pick-up-at riders are picked up within their 10-minute window.
   - Riders, companions and wheelchairs on board fit the van: 5 seats and 2 wheelchair spaces.
   - No rider's trip is more than 20 minutes longer than riding alone.
   - Sharing saves more driving than it adds to the trip of the person booking.
   - The pickup window opens at least 1 hour after booking.
5. It picks the plan with the most driving saved, less the minutes added for the person booking. If no plan works, the rider rides alone. With route riders this is rare: very short trips, a van already full, or a time too soon to share.

The match sets the pickup window and is saved with the booking. Changing notes keeps it; changing the places, time, mobility or companions makes a new match. If travel times can't be loaded, the rider can still book, and 20 extra minutes are allowed.

Driving times leave out live traffic. Boarding times, van size and the limits above are assumptions, set at the top of `pool.ts`. Saved driving counts trips with riders on board, not empty driving between trips. Booked rides keep their own stops, so changing the rules, sample riders or route riders doesn't affect them. Raising `POOL_VERSION` drops every saved match and changes the pickup windows of rides already booked.

## User research modes

The app has URL parameters for running usability studies. Each study session stores its data separately from normal use, so participants never see each other's data.

| URL | Use |
| --- | --- |
| `#/?study=P01` | Study session for participant `P01`, using the current (simplified) interface |
| `#/?study=P01&nav=original` | The same participant on the **original** navigation, kept unchanged as the E2 comparison baseline |

Both parameters stay in the URL as the participant moves through the app. Study-session data is stored under `paratransit-pool:e2:<variant>:<id>`.

**E3 ride-comparison study** (`E3Study.tsx`, `e3.ts`): a guided session where a participant compares their current itinerary with an optimized shared-ride option and chooses one. It appears under Settings only in study mode. It supports rehearsal and formal sessions, validates the setup before a session starts, logs choice events with timestamps, and exports results as CSV. Sessions are stored under `paratransit-pool:e3:v1`. Nothing booked or changed in an E3 session affects a real ride.

## Project structure

```
├── E3Study.tsx, e3.ts       E3 ride-comparison study (UI and logic)
├── index.html               Vite HTML shell
├── firebase.json            Firebase Hosting config
├── public/                  Static assets (favicon)
└── src/
    ├── main.tsx             Entry point
    ├── App.tsx              App shell: top bar, tab bar, routing
    ├── index.css            Tailwind import, theme tokens, fonts, text-size scaling
    ├── screens/             Home, Planner, Saved, Trips, TripDetail, Help, Account
    ├── components/          Address search, date/time fields, route map and preview, text size, shared UI
    ├── lib/
    │   ├── store.tsx        App state, localStorage persistence, hash navigation
    │   ├── types.ts         Data model (Place, Trip, Draft, Prefs…)
    │   ├── geocode.ts       Address search (Photon, or Google Places with a key)
    │   ├── serviceArea.ts   Access-A-Ride service area check (city limits in nycBoundary.ts)
    │   ├── routing.ts       OSRM routing with caching and rate limiting
    │   ├── pool.ts          Shared-ride matching
    │   ├── sampleRiders.ts  Made-up ride requests to match with
    │   ├── routeRiders.ts   Riders placed along a trip's own route
    │   ├── usePool.ts       Loads travel times and matches as the rider edits
    │   ├── pickup.ts        Pickup window and arrival
    │   ├── dateInput.ts     Typed date and time parsing
    │   ├── time.ts          New York–time date and time helpers
    │   └── *.test.ts        Node test scripts
    └── legacy/              Earlier prototype, kept for reference (not imported by the app)
```

## Accessibility notes

When you change the UI, keep these behaviors:

- Every route change scrolls to the top and moves focus to the page's `<h1>`.
- Status messages and toasts are announced through a polite `aria-live` region.
- Text size scales the whole page through `html[data-text]` (115% for Large, 130% for Largest), so use `rem`-based sizes.
- Touch targets are at least 48px.
- On phones, the bottom tab bar hides while the on-screen keyboard is open.
- The sticky top bar respects the device's safe-area inset.
- Map and route details are collapsed by default. Journey time is always shown as text, so riders never need the map.

## Attribution

Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors. Routing by [OSRM](https://project-osrm.org/). Map tiles by [OpenFreeMap](https://openfreemap.org/).
