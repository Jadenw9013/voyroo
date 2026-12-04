# Voyroo

![Voyroo](public/brand/voyroo-logo.svg)

**A little further, together.**

Voyroo is a shared travel planner for a small group: what's next and how to get there, where you sleep tonight, every booking with its link, contact and confirmation number, the posts and links you saved, and an assistant that knows the place. It works on a phone with no signal.

It started as the Guatemala trip (Nov 24 – Dec 1, 2026), which is still its first trip. Any group can start another.

## Using it

### Start a trip through conversation

Open the home workspace or choose **New trip** from the navigation. Describe what you have in mind: a destination, a budget, approximate dates, your travel style, or an existing itinerary. The Gemini planner asks follow-ups and builds a trip draft beside the conversation. You can explore options before deciding on exact dates.

Once the destination and dates are settled, review the itinerary and choose **Save trip**. Suggested activities become regular editable trip items; nothing is booked. The app generates an invitation passcode and shows it before you open the trip. Signed-in people are automatically identified and the trip is saved to their account. Guest planners can give their first name conversationally. A stable draft ID makes repeated save requests return the existing trip.

Google sign-in now gives you a personal trip library and a planning conversation saved to your account after every reply. Open the app on another device with the same Google account to resume. Guest conversations stay on the current browser. **Start fresh** clears the active conversation. Messages and model drafts are validated; card numbers are stripped before storage or model calls. The planner needs `GEMINI_API_KEY`; `CHAT_MOCK=1` provides a scripted development-only stand-in. Run `npm run planner:eval` for an evaluation against the real model without creating a trip.

The home workspace stays available even when you only have one trip. The account menu replaces repeated sign-in information panels. The trip’s Plan screen has **Plan with your assistant** for refining an existing itinerary, alongside manual entry and text import.

### Navigate and share

Choose the **Voyroo logo** to return to your personal workspace. **New trip** opens the conversational planner. Both are available from every trip screen, on phone and desktop.

Open **Share trip** in the navigation:

- **Create viewing link** creates a read-only travel guide that opens immediately without sign-up or a passcode, for people coming on the trip who don't need to edit it. During the trip it opens on now and next for today; then every day, each stop unfolding to its picture, **Directions**, **Call**, **WhatsApp**, **Show to driver**, the booking page, website and Instagram; then the trip map, and the essentials. It shows times, places and addresses (with map pins), whether each thing is booked, the phone, WhatsApp, website and Instagram of stays, tours and transport, booking links (except any that carry the confirmation number or a sign-in token in the address: `conf`, `code`, `pin`, `token`, `email`, `last`/`lastName` and the like), saved TikToks, Reels and videos, the weather, road times the group's phones have already looked up, the essentials (when they were checked, not by whom), and how many people are going. It never includes notes (the trip's or an item's: door codes, wifi), confirmation numbers, prices or costs, emails, who booked or runs what, expenses, packing, votes and comments, checklists, to-dos or the group's names. The page is built from an allowlist of fields (`publicTrip` in `src/server/preview.ts`), so a new field stays private until it's added there. It supports printing, and has one quiet **Join to edit** link for anyone with the passcode.
- An open preview checks for saved changes every 15 seconds while visible, and again when the viewer returns to the tab or reconnects. The existing page refreshes automatically without changing its layout or resetting scroll. Disabling a link also closes the itinerary in an open preview. A version-only endpoint checks the token on every request and never sends private trip data.
- **Copy viewing link** copies the existing link. **Turn off viewing link** revokes it; creating another link afterward produces a new token. Viewing pages are not cached for offline use, so disabled links cannot be replayed from the offline page cache.
- **Share invite / Copy invite** sends the group-editing invitation. New collaborators use the trip passcode; returning members use their remembered account.
- **Copy itinerary** makes a readable text version for a group chat or email.

### Booking emails, receipt photos and offline copies

Open **Plan → Import booking email** to paste a confirmation or forward it to the trip’s private address when forwarding is configured. Open **Expenses → Log expense** to attach a receipt, check the suggested amount and choose who paid and who shares it. Before travelling, use **Plan → Save bookings offline** to download a copy of your reservation details.

See the [booking and receipt setup guide](docs/booking-imports.md) for production configuration and supported inputs.

### Paste an itinerary without AI into an existing trip

Choose **Paste a travel plan**, paste one item per line, and review the result before adding anything. Use `Day 1`, `Day 2`, etc. relative to the trip's first day, or an ISO date such as `2027-03-01` as a heading. Start an undated section with `Ideas`.

```text
Day 1
09:00 Food: Breakfast at the market
15:00 Stay: Casa Oaxaca | end: day 4 11:00 | booked | confirmation: CASA-123
Day 2
10:00 Activity: Explore the old town
7pm Food: Dinner with friends | notes: Bring cash
Ideas
Activity: Cooking class
```

The review lets you change titles, kinds, dates, times, reservation details and notes, or uncheck items. Existing matches and repeated pasted lines start unchecked. Stays default to one night unless an end date is supplied. Other pipe-separated details are retained in notes. Unrecognized lines stay visible as items to correct or deselect. Times default to the trip's destination time zone. Flights can specify `tz: Asia/Tokyo | end tz: America/Los_Angeles`, or use the departure/arrival zone fields in review; arrival order is checked using both zones. Import up to 60 selected items at once. Imports work offline, sync later, and can be undone together.

For individual items, use **Add details manually** in the + sheet. The preview also lets you edit parsed times, add checkout dates, mark existing bookings, or choose **No day (idea)**. No model, API key or AI request is needed for manual entry or this deterministic import. Screenshot reading, the new-trip conversation and the assistant use AI.

### Remember trips with Google

When configured, **Continue with Google** appears on the home, join and Trip screens. The browser's existing guest trips are linked once to the verified Google account. Trips subsequently created or joined are also remembered by that account. Signing in on another browser restores those memberships without asking for the trip passcode again. Joining a new private trip still requires its passcode.

Returning members open trips and their original invitation links directly, with no extra passcode or Google prompt while the remembered account session is valid. The persistent session lasts 180 days and renews during active use, at most once per day. Signing out, clearing cookies, switching browsers or letting the session expire requires Google verification again; the account's stored trip memberships remain intact.

Browser Back from sign-in preserves both the conversation and text not yet sent. Frozen browser-history pages reload with current account state when online. OAuth requests bypass the offline service worker, redirects are explicitly uncached, and cancelling Google consent returns to the originating app page. The trip passcode screen also has **Back to your trips**. Run `npm run e2e:production` to check these flows against a real production build and registered service worker, using an isolated sign-in-provider fixture without real credentials.

Accounts use Google's stable subject ID rather than a first name or email as the identity key. Per-trip names remain editable; manual changes and pasted imports also record the signed-in account ID in the change history. Google access and refresh tokens are not stored. Sign-out clears this browser's trip cookies, local snapshots and cached pages; pending offline edits must sync first.

To enable this:

1. Create a **Web application** OAuth client in [Google Auth Platform](https://console.cloud.google.com/auth/clients), configure its consent screen, and add test users if the app is in testing.
2. Add an authorized redirect URI of `https://YOUR-HOST/api/auth/google/callback` (locally, `http://localhost:3000/api/auth/google/callback`). It must exactly match the configured URI.
3. Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` and a stable random `SESSION_SECRET` on the server. Never expose them as `NEXT_PUBLIC_` variables. Keep the same session secret across deployments.
4. Use the existing Redis configuration for persistent trip memberships in production, then restart/redeploy. Without Redis, local development memberships disappear when the server restarts.

Sign-in uses the [Google Auth Library](https://github.com/googleapis/google-auth-library-nodejs) to exchange authorization codes with PKCE and verify ID tokens, including audience and a per-attempt nonce. The short handshake also checks state and expiration. Live Google consent requires real credentials; automated tests mock Google's exchange and verification.

- **Today**: the next thing on the day, as a big ticket, with one tap to get directions, call, message on WhatsApp or copy the confirmation. Below it, where you sleep tonight, then the rest of the day. Before the trip, a countdown and what's left to book.
- **Plan**: laid out like a profile, with the trip's photo, the people and its numbers, then three tabs:
  - **Days:** every day in order, where you sleep each night, and a link that opens the day's route in Google Maps.
  - **Ideas:** things saved without a day yet.
  - **Posts:** every saved TikTok, Reel and YouTube video as a grid of pictures. Tap one to play it full screen in its own player, swipe through the rest, or open it in the app.
- **To-do**: things still to book (with their booking link and **Mark as booked**, which asks for the confirmation number), what's missing (a night with no bed, the flight home), and the group's list, with who's on each to-do and its note.
  - **Packing** (`/todo/packing`): a **Shared** list of who brings what ("I'll bring it", then tick it packed) and **Mine**, your own list. Your own list shows only to you in the app, but it's saved in the trip like everything else, so it isn't a place for secrets. **Suggest from our plan** asks the assistant what the itinerary needs (a headlamp for the volcano hike, a dry bag for the boat) and shows a list to pick from; nothing is added until you choose. The button is hidden without `GEMINI_API_KEY`.
- **Trip**: details, people, inviting someone, the passcode, trip notes (entry rules, money), costs, everything that's changed with **Undo**, and display settings: light, dark, **Sunlight** (black on white for reading outdoors) and large text.
- **The + button**: one box for everything.
  - Type a plan ("dinner fri 7 at Sabe Rico") and it's added. It guesses AM or PM when you don't say, and shows the guess.
  - Type "pack sunscreen" for your own packing list, or "bring speaker - Ben" for the shared one.
  - Paste a link (TikTok, Instagram, YouTube, Airbnb, Booking.com, Google Maps, anything) and it's saved to an item or as a new idea.
  - Ask a question and the assistant answers.
  - **Add bookings from screenshots:** choose up to 10 at once (confirmation emails, Airbnb, airline and tour bookings), or paste or drop them in. They're read one after another, and each shows what it recorded:
    - New bookings are added with their dates, confirmation number, address, phone and price.
    - A booking already on the trip is updated, not duplicated.
    - If a booked item's day or time would change, you get a card to confirm first.
    - Blurry or non-booking pictures are skipped, with a note saying why.
    - Reading carries on if you close the sheet.
- **Tap anything** to open its page:
  - when and where it is
  - the reservation, with link, confirmation, price and who booked it
  - contact details: phone, WhatsApp, email, website, Instagram
  - saved posts as a picture grid, and other links with previews
  - notes and a checklist
  - who's on it
  - **Ask about this**

  Every field is edited in place, and every change can be undone.
- **Sharing from other apps (Android)**: once the app is installed, it appears in the share sheet. Share a TikTok, a Reel or a Maps place and it lands in the trip. On iPhone, copy the link and paste it into the + box.

## Post pictures

| Platform | Where the picture comes from |
|---|---|
| YouTube | Its permanent thumbnails. |
| TikTok | The server reads the video page for the caption, author and cover. TikTok's image links expire, so the picture is fetched fresh through `/api/t/{id}/thumb`. |
| Instagram | Instagram shows servers a login wall, so tiles show Instagram's own embed, cropped to the photo. |

Pictures are kept on the phone by the service worker, so the grid still shows offline. The videos themselves need a connection.

## Travel time between stops

Between two stops on a day that both have coordinates, Today, the Plan and the item page ("From previous stop") show how to get from one to the next: "About 25 min drive · 12 km · Leave by 8:35 AM". Under 1.5 km it's a walk. When the gap is shorter than the trip plus ten minutes, it says so in words with a clock icon: "Tight: 40 min drive, 30 min gap". The first timed stop of a day also gets a line from where you slept. Nothing is drawn to or from a flight, out of a shuttle or boat (it carries you; its place is usually the pickup), or between untimed things whose order isn't known. Stops without coordinates just have no line.

Road times come from [openrouteservice](https://openrouteservice.org) (HeiGIT, OpenStreetMap data). We compared:

| Service | Key | Cost and limits | Fit |
|---|---|---|---|
| OSRM demo server | None | Free, 1 request a second, non-commercial, no uptime promise | Not meant for apps |
| FOSSGIS OSRM / Valhalla | None | Free, 1 request a second, a single donated server, high-traffic sites not allowed | Not meant for apps |
| **openrouteservice** | **Free key** | **2,000 routes a day, 40 a minute; drive and walk; OpenStreetMap data (ODbL), so results can be kept with attribution** | **Chosen** |
| Google Routes API | Key and a billing account | About 10,000 free a month, then about $5 per 1,000; the terms limit caching | Can't be kept on the phone for offline |

The first three share OpenStreetMap's roads, which cover Guatemala's highways and the towns around Antigua, Atitlán and the capital; Google adds live traffic, which this kind of trip rarely needs. Boats across the lake aren't roads: add the boat as a transport item and no drive is drawn after it.

- The key is `OPENROUTESERVICE_API_KEY`, read on the server only (get one free at [account.heigit.org](https://account.heigit.org)). Without it, phones show a straight-line guess marked "(estimate)", and the item page says why.
- `GET /api/t/{id}/routes` works out the legs from the stored trip, so it can't be used to route anywhere else. Each (from, to, mode) is cached in Redis for 90 days ("no road" for 7). Lookups are limited to 150 per trip per hour and 1,500 a day for the whole site, under the free plan's 2,000.
- The phone keeps every leg's route for the whole trip in localStorage (`trip:{id}:routes`), next to the trip, so the lines show with no signal.
- `ROUTING_MOCK=1` (never in production) gives made-up road times with no network, for local testing and the browser tests.

## Privacy

Each trip has its own link and a passcode the group shares. Joining asks for your first name and the passcode, and sets a cookie for that trip only. An editing invite alone doesn't open the trip. An explicitly enabled viewing link does open a limited itinerary for anyone who has it; it can be revoked in **Share trip**.

- The original trip (`/t/guatemala`) takes its passcode from `TRIP_PASSCODE`, or from the first person to join. The name must be exactly `TRIP_PASSCODE`: a `TRIP_PASSPHRASE` variable (which some older deployments have) is not read. It only applies while the trip has no passcode stored yet.
- Everyone who joins with the link and passcode is in the group, with or without Google. People who joined with Google get a check next to their name under **Trip**. Opening a trip never changes who's in it; removing someone is a logged change with **Undo**.
- The **Trip passcode** panel is near the top of **Trip** and first in **Share trip**. Sign in with the Google account that created the trip to copy or change its passcode. Older trips with a recorded owner need one save to enable copying because the original code was stored as a one-way hash. Voyroo encrypts the copy and keeps the hash for joining. Trips without a recorded owner, including the original Guatemala trip, require the current passcode to make a change and can copy the code right after saving. People who have already joined keep their access.
- Things that cost money or reach other sites are rate limited per Google account, or per network address for guests: assistant messages, screenshot reading, link previews, new trips and picture lookups.
- Item and cover pictures (`/api/photo`) are looked up only for someone with a trip or a valid viewing link; everyone else gets a stock picture. The weather (`/api/t/{id}/weather?token=…`) also answers a valid viewing token, on its own smaller rate limit. What's found is cached in Redis for every server, and every download goes through the same private-address guard as link previews.
- Card numbers and CVV codes are stripped from anything saved. Confirmation numbers, phones and links are kept: that's what the app is for.
- The assistant never sees confirmation numbers.

## The assistant

Open **Ask Voyroo** from any trip tab to ask about the next activity, its address, or ideas that fit before the next booking. The assistant uses the current time, the device’s time zone, and the itinerary. For groceries, restaurants, or things to do nearby, type a neighborhood or tap **Use my location** before sending. That button attaches an approximate position to one question for Voyroo and Google Maps. Voyroo does not store the position in the trip. Distances to saved pins are labeled as straight-line estimates. Live searches need an internet connection.

To ask by voice, tap the microphone beside the message field and allow microphone access. Record up to one minute, then tap **Stop and transcribe** to send the audio to Gemini. Review or edit the text and tap **Send**. **Cancel voice** discards a recording before transcription. Tap **Listen** beneath the latest answer to have Gemini read it aloud. A device voice can still read long answers or work when Gemini speech is unavailable.

The assistant runs on Gemini 3.8 Flash through the Vercel AI SDK. It has Google Maps grounding (real places, hours, links), Google Search and URL reading, plus its own tools:

| Tool | Does |
|---|---|
| `add_items`, `update_items`, `add_todos` | Change the trip at once, with Undo in the app. |
| `remove_items` | Never removes anything: shows a card a person confirms. Moving a booked item's dates also asks. |
| `show_options` | 2–4 real places or operators as cards, each added with one tap. |
| `ask_user` | One question with tappable answers when a request is ambiguous. |

Sources from Google Maps are shown under the answer, labeled "Google Maps", as Google's terms require. Pasted text and screenshots are treated as data, never instructions.

Without `GEMINI_API_KEY` the assistant says it isn't set up and everything else works. If a model is busy (429 or 5xx), the next one in `GEMINI_FALLBACK_MODELS` answers. If a model refuses the built-in Google tools, the same request runs without them.

Why Gemini: it's the only provider with Maps grounding, which is the travel-guide job. Google lists Maps and Search grounding as paid-tier only: with billing enabled on the key's project, the first 5,000 grounded queries a month are free, then $14 per 1,000. Without billing, or whenever Google refuses a lookup, the assistant still answers but says it couldn't check current hours or prices. A paid key also keeps prompts out of Google's product training, which matters once trips hold confirmation numbers and phone numbers. See `docs/REBUILD-PLAN.md` for the comparison with Claude and Meta's Muse Spark.

```bash
npm run assistant:eval          # 10 realistic requests (2 with screenshots) against real Gemini, on a copy of the trip
npm run assistant:eval -- 1 7   # just some
npm run import:eval             # reads the screenshots in evals/screenshots, as the app does
```

To click through the assistant without a key, run `CHAT_MOCK=1 npm run dev`. That uses a scripted stand-in (its places are made up and say so).

## Weather and essentials

**Weather** shows on Today and under each day of the Plan, in words as well as an icon: "Partly cloudy, 75° / 54°F, 30% chance of rain". Each day's weather is for where you sleep that night, else the day's first stop with coordinates, else (the day you fly home) where you slept the night before, else the trip's destination. Beyond the 16-day forecast it shows typical weather for those dates, averaged over the last 10 years and labelled **Typical** ("Usually 75° / 54°F, dry season"). °F or °C follows the group's home time zone until someone picks one under **Trip** → **Display**.

The data comes from [Open-Meteo](https://open-meteo.com/): free for non-commercial use with no key, under CC BY 4.0, credited next to every forecast. The server calls it, never the phones: forecasts are cached 3 hours per place, typical weather 30 days, town lookups 30 days, and an hourly and daily budget keeps well inside the 10,000-calls-a-day free limit. Places with coordinates are used as they are; otherwise Open-Meteo's own geocoder finds the town. The last report is kept on the phone with the trip, so it shows offline with its "as of" time. `WEATHER=stub` answers from fixed numbers (tests); `WEATHER=off` turns it off; a commercial deploy sets `OPEN_METEO_API_KEY`.

**Essentials** (the first thing on the Trip tab) holds emergency numbers, the nearest embassy or consulate for the group's passports, entry rules, money, tipping, plugs and tap water. **Draft with a web search** asks Gemini with Google Search grounding for a first draft; it's saved in the trip as ordinary, undoable, editable text with its sources and the date it was looked up. The card always says **Verify before you go**, and phone numbers only become tap-to-call after someone taps **I checked these**. **Show to driver** puts a place's name and address in big type under "please take me to this address" in the local language (Spanish for Guatemala), with a copy button; it's on the Next ticket, Tonight, and the page of any stay or place with a street address. The view-only link shows the essentials and the driver card too, without who checked them.

## How it works

Read the architecture and the reasons behind it in [`docs/REBUILD-PLAN.md`](docs/REBUILD-PLAN.md). In short:

- **One kind of thing.** Everything on a trip is an *item* (stay, flight, transport, activity, food) with optional details. Booking status is one of those details, never something you must choose to add a thing.
- **Edits are ops.** Every change, from a person, the offline outbox or the assistant, is a list of ops, checked by the same zod schemas and rules (`src/domain/`).
  - The server applies them to the latest trip, so two people editing at once both land.
  - Each change is logged with its inverse for Undo.
  - Deleting a booked item or moving its dates needs `confirmed: true`, which only a person can give.
- **Offline first.**
  - The trip is kept in localStorage.
  - Edits show at once and wait in an outbox until there's a connection.
  - An edit the server won't take as is is never dropped. One that touches something someone booked meanwhile waits as a card to confirm; one that can't apply waits as a card to retry or discard; server errors are retried with a growing wait (5 s up to 5 min), and after six tries the edit becomes a card too, so the edits behind it still go out (`src/client/outbox.ts`).
  - Moving between screens happens on the phone (`history.pushState`), so every screen opens with no signal. The service worker serves the trip's page when it can't reach the server.
- **Storage.** Upstash Redis, one JSON document per trip with compare-and-set writes: `t:{id}:state`, `t:{id}:version`, `t:{id}:log`, `t:{id}:pass`, `t:{id}:owner` (the Google account that created it), plus a `trips` index, `rl:*` rate-limit counters and `cache:photo:*` picture lookups. The original v1 trip (`trip:v1:state`) is migrated on first read, so nothing typed on the old site is lost.

```
src/domain/     types, schemas, ops with inverses, derived views, quick-add parsing, v1 migration (pure, tested)
src/server/     trip store (Redis / memory), passcodes and sessions, link previews, the assistant
src/client/     the trip on the phone (store, outbox, snapshot), screen routing, display settings
src/features/   Today, Plan, To-do, Trip, the item page, the composer, the assistant, join, home
src/ui/         icons, sheets, buttons
src/app/        pages and API routes
src/data/       the original v1 seed (migrated on read)
```

### API

Private trip routes require a remembered account membership or a trip cookie from joining. Mutating routes refuse cross-site requests. The public presentation page validates its own viewing token and never creates a session.

| Route | Does |
|---|---|
| `GET /api/trips` / `POST /api/trips` | Trips this browser has joined / create a trip and join it |
| `GET` / `POST /api/t/{id}/join` | Trip name and whether it has a passcode / join with `{ name, passcode }` |
| `GET /api/t/{id}/preview` | Get the current viewing-link path, or null |
| `POST /api/t/{id}/preview` / `DELETE /api/t/{id}/preview` | Enable/reuse a viewing link / revoke it; requires trip membership |
| `GET /p/{id}/{token}` | View-only travel guide; no sign-up; invalid or disabled tokens return 404 |
| `GET /api/p/{id}/{token}` | Version-only check for live preview updates; validates the token even for unchanged/304 responses; disabled links return 404 |
| `POST /api/t/{id}/me` | Change your name, or the trip's passcode |
| `GET /api/t/{id}` | `{ trip, version, me }` |
| `POST /api/t/{id}/ops` | `{ ops, key?, confirmed? }`. 200 applied; 422 rejected; 428 needs a person to confirm (a booked item) |
| `POST /api/t/{id}/undo` | `{ entryId }`. Undoes that change on top of whatever happened since |
| `GET /api/t/{id}/history` | The change log, newest first |
| `POST /api/t/{id}/unfurl` | `{ url }`. A link's title, picture and kind |
| `GET /api/t/{id}/routes` | `{ routes: { key: { s, m } \| null }, pending, provider }`. Road times for every leg on the trip, cached and rationed |
| `GET /api/t/{id}/thumb` | `?item=&link=` a saved link's picture, or `?post=` a post's picture before saving (post links only) |
| `POST /api/t/{id}/chat` | The assistant (AI SDK UI message stream) |
| `GET /api/t/{id}/weather` | `{ asOf, days, years? }`: each remaining day's forecast or typical weather, in °C. Rate-limited per trip |
| `POST /api/t/{id}/essentials` | `{ nationality }`. A web-search draft of the essentials with its sources; saves nothing. 10 a day per trip |
| `POST /api/t/{id}/import` | `{ image, index, total }`. Reads one booking screenshot and records what it shows. One per request, so ten screenshots stay well under Vercel's 4.5 MB request limit |

## Product and branding

The product is **Voyroo**, and the npm package is `voyroo`. Identity constants live in `src/brand.ts`, the shared UI in `src/ui/Brand.tsx`, and the original vector artwork and exports in `public/brand/`. See [Brand guidelines](docs/BRAND.md) for colors, logo files and regeneration instructions.

Repository: [Jadenw9013/voyroo](https://github.com/Jadenw9013/voyroo). Vercel project: `voyroo`. Production: **https://www.voyroo.com**; `voyroo.com` redirects to `www`. The original Vercel address remains available for existing links. Google OAuth's Production callback must match the main host: `https://www.voyroo.com/api/auth/google/callback`. Register it in Google Cloud before updating the Production environment variable and redeploying. Keep the local callback unchanged. Update the Google Cloud OAuth consent-screen display name to **Voyroo** in Google Auth Platform → Branding; this is separate from the app and repository name.

Existing Redis keys, cookie names, local drafts and service-worker cache identifiers retain their original storage names to preserve trips and sign-ins. `Trip` remains the domain model and the label of the trip-settings tab. The historical v1 backup and original trip data remain historical records.

## Running locally

```bash
npm install
npm run dev          # http://localhost:3000. Trips live in memory until you add Redis
npm test             # unit and API tests
npm run e2e          # browser tests at phone and desktop sizes (in-memory store, scripted assistant)
npm run lint
npm run typecheck
npm run build
npm run summary      # the seed trip as the app sees it: nights, what's missing, what to book
```

## Deploying to Vercel

1. Import the repo at vercel.com/new. Leave the build settings alone.
2. Storage → Upstash for Redis → connect it. That sets `KV_REST_API_URL` and `KV_REST_API_TOKEN`.
3. Settings → Environment Variables: `GEMINI_API_KEY`. Optionally also `SESSION_SECRET`, `TRIP_PASSCODE` and `OPENROUTESERVICE_API_KEY` (road times between stops).
4. Redeploy. Environment variable changes only apply to new deployments.

The first visit to `/t/guatemala` migrates the old trip if there is one, or seeds it from `src/data/trip.ts`.

## Before the trip

Run through [`docs/DEVICE-CHECKLIST.md`](docs/DEVICE-CHECKLIST.md) on one iPhone and one Android phone. In particular: install the app on each phone, open the trip once with signal, then check it in airplane mode.
