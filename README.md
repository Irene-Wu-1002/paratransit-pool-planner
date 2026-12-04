# Paratransit Pool — Ride Planner

A clickable prototype of a paratransit booking app for riders in New York City, built for Cornell Tech Product Studio. Riders can book a door-to-door ride, see a real driving route on a map, review what a **shared ride** would look like, and manage their upcoming trips.

The app is designed for older adults and riders with disabilities. Accessibility comes first: large text options, large touch targets, visible focus rings, screen-reader announcements, and one clear primary action per screen.

> **This is a prototype.** It doesn't connect to any paratransit provider. Bookings, booking references and shared-ride stops are simulated in the browser, and nothing is sent to a real booking system.

## Features

- **Book a ride in three steps:** trip details, travel needs, review.
  - Address search with live suggestions for the Access-A-Ride service area: the five boroughs, plus 3/4 mile past the city line into Nassau and Westchester (no New Jersey). Places outside it are listed last, marked, and can't be booked. For stores with many branches, such as CVS, the closest ones come first. "From" is sorted by distance from the rider's location if they allow it, or from the "To" address if not. "To" is sorted by distance from the "From" address.
  - Choose a pickup time or an arrive-by time, plus an optional appointment time. Pickup times must be at least 1 hour from now, and arrive-by times at least 2 hours. Pickup is also at least 1 hour after booking, and the app says when that makes an arrive-by ride late.
  - Travel needs: mobility device (none, cane/walker, wheelchair), companions, service animal, entrance, unit, driver instructions and notes.
  - On the travel-needs step, you can save your needs as defaults for future bookings.
- **Route preview:** an interactive map and an estimated driving time and distance for each trip.
- **Shared-ride information:** estimated shared pickup and drop-off points along the route, and the extra time a shared ride may add (up to 20 minutes).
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

All of these are free, public, keyless services. Address search gets the text a rider types and a rough location (about 1 km) for the rider or the other end of the trip. The rider's own location is never saved. Routing gets the two trip locations. Notes, needs and names stay in the browser.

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
node src/lib/sharedStops.test.ts   # shared-stop selection and route parsing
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

### Shared-ride stops

Shared stops aren't real pickups. `src/lib/sharedStops.ts` picks plausible points along the OSRM route on local streets, skipping highways, bridges, tunnels and ramps. The points are spread along the route and are the same every time for a given trip. Every screen uses the same set of points for that trip.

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
    │   ├── sharedStops.ts   Shared-stop estimates and journey breakdown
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
