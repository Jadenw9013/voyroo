# Proposal privacy and operations

An organizer publishes a reviewed snapshot. Later edits to the private trip stay private until the organizer previews and publishes another version. Publishing, answering, matching and confirming do not enroll travelers or change bookings, expense splits, planned headcount, or the ordinary guide.

## Access and storage

| Actor | Read | Write |
| --- | --- | --- |
| Verified Google creator with active trip membership | Proposal settings, links, snapshot, roster and all private replies | Preview, publish, manage access, reconcile and delete |
| Editor, shared passcode holder, legacy guest or ordinary guide viewer | No proposal access through that role | None |
| Holder of a current invitation | Approved snapshot and public state | One response per browser identity while open |
| Respondent using their original browser and account | Their own answer and review state | Replace or withdraw only their own answer while open |
| Holder of a forwarded, claimed individual link | Approved snapshot and invitation-in-use notice | None without the original respondent credential |

New guest trips receive a 30-day signed HttpOnly creator proof. Its random digest is stored at creation in `t:<id>:creator`, separately from the trip and passcode. A verified Google callback must also have the matching signed guest session. It atomically consumes the proof once and sets the owner only if none exists. Signing out clears the proof. Legacy trips without a recorded owner or creation proof keep their existing access rules and cannot activate proposals. Names and passcodes cannot establish ownership.

A proposal has one server-only record at `t:<id>:proposal`. Its envelope holds a random compare-and-set stamp, owner identity and JSON payload. Schema 1 contains the following fields.

- A frozen allowlisted projection, owner settings, encrypted routing address, revocable group and individual capabilities, and optional closure instant.
- A private mutation version, last organizer version and a separate published revision. A private edit does not advance the public revision or ordinary trip version.
- Up to 200 invitation entries and 300 response records. Each response has a separate random ID, a one-way reference to a browser credential, its own edit version, answered revision, private answers, optional roster match, context label and review, resolution, withdrawal and confirmation state.
- The last 256 request fingerprints for retry detection. These contain digests of the scoped request key and payload. They omit raw retry keys, answers and invitation URLs.

Treat all Redis values and backups as sensitive. The organizer needs the active share links, so the private record contains their capabilities. No proposal payload goes into trip history, member data, account indexes, offline snapshots, assistant inputs, analytics or the classic guide. A manually approved task becomes a normal group task. Its initial text is generic, and only the reviewed text is copied.

## Requests and invariants

The organizer endpoint is `/api/t/<trip-id>/proposal`. The guest route is `/r/<opaque-address>#<capability>`. The application uses the existing session secret with a separate purpose for AES-GCM routing addresses. A route alone grants no access. The browser sends the fragment in `X-Proposal-Token` only to the matching guest API. The server checks the address, capability, trip and owner before returning the projection or a 304. Do not collect request bodies, cookies, that header, full browser locations, referrers or invitation text in logs or telemetry.

A first authorized visit issues a distinct HttpOnly, same-site, account-bound respondent credential with a 180-day lifetime. Production cookies require a secure context. A separate non-authorizing browser fingerprint detects stale forms after account changes. Sign-out clears credentials. Losing a cookie or changing device can require the organizer to reissue an invitation. Reissue invalidates the old invitation and unmatches the previous reply for private review. It never reveals that reply through the fresh link. Group replies remain self-reported until reconciled.

An organizer preview and a publication both rebuild from the saved trip and strict settings. Publication compares the trip version again inside the committing script. An accepted response must target the reviewed revision, current browser and current answer version. Withdrawal advances the edit version even when the visible answer is empty. A stale form receives a conflict and cannot overwrite the current answer. The owner can review a previously confirmed traveler after a withdrawal, downgrade or material change. Minor corrections leave unaffected replies current.

The same Redis script checks trip existence, the owner, the expected proposal stamp, applicable trip version and reply deadline against Redis time before writing. Competing writes must re-read and reauthorize. Closing or revoking can safely follow an intervening reply but cannot override a newer organizer decision. A lost success may be retried with the same request key. New responses, changes to existing responses and organizer activity never affect another visitor’s group-link validator.

Closing stops replies and leaves the approved version readable. Reopening requires a future deadline or no deadline. Rotation changes all links. Revocation immediately denies future guest requests, independently of the ordinary guide. Online views check again on focus, reconnection, history restoration and every 15 seconds. No system can recall saved copies or screenshots.

## Photos and map locations

Presentation code matches the approved snapshot against a fixed local photo catalog and a small table of public places. Unknown activities get no substitute photo. The explicit Route & dates cover is photo-free. Photo files and [credits](../public/places/credits.html) ship with the app. No private image URL, trip coordinate, geocoder request or invitation credential is needed to render these visuals. Neither local image paths nor map data are added to the guest response.

The new Destination photo selection is exposed as `destination` in the current editor and guest API. At rest, both schema-1 cover fields remain `route` with one private `destinationCoverRevision` marker on the envelope payload. An older reader can still show the route, dates and response controls. Current readers restore the selection only for a matching revision and two route covers. The next write drops any stale marker. No migration or rewrite of existing records is required.

Maps use approximate locations for orientation. Whole labels and known aliases match locally. A matching name inside an address is insufficient. Coordinates are rounded to a hundredth of a degree. Most cities come from the public-domain [Natural Earth populated places dataset](https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-populated-places/) ([v5.1.2 source](https://github.com/nvkelso/natural-earth-vector/blob/v5.1.2/geojson/ne_10m_populated_places_simple.geojson)). Additional locations were checked against these public references.

- Coastal Thailand includes [Ao Nang](https://www.wikidata.org/wiki/Q375819), [Railay](https://en.wikipedia.org/wiki/Railay_Beach), [Phra Nang](https://www.thailandee.com/en/visit-thailand/phra-nang-beach-railay-712), [Ao Thalane](https://www.thailandee.com/en/visit-thailand/ao-thalane-krabi-541), [Hong Island](https://krabinature.com/ko-hong-island-krabi/), [Phuket Old Town](https://www.lovethailand.org/travel/en/70-Phuket/4234-Sino-Portuguese-historic-buildings-of-Phuket-Old-Town.html), [Maya Bay](https://mapcarta.com/28896436), [Ko Phi Phi Le](https://www.wikidata.org/wiki/Q612821), [Ko Phi Phi Don](https://www.wikidata.org/wiki/Q1777778), [Ko Poda](https://en.wikipedia.org/wiki/Ko_Poda) and [Koh Lanta](https://www.wikidata.org/wiki/Q2726603).
- Other regional landmarks include [Krabi Walking Street](https://www.thailandee.com/en/visit-thailand/krabi-town-walking-street-krabi-628), [Black Crab Night Market](https://www.wikidata.org/wiki/Q141901358), [Tiger Cave Temple](https://mapcarta.com/27683564), [Kuala Lumpur City Centre](https://en.wikipedia.org/wiki/Kuala_Lumpur_City_Centre) and [Dengfeng](https://en.wikipedia.org/wiki/Dengfeng).
- Guatemala includes [Lake Atitlán](https://en.wikipedia.org/wiki/Lake_Atitl%C3%A1n), [Panajachel](https://en.wikipedia.org/wiki/Panajachel), [San Marcos La Laguna](https://www.wikidata.org/wiki/Q2402793), [Santa Catalina Arch](https://commons.wikimedia.org/wiki/Category:Arco_de_Santa_Catalina,_Antigua_Guatemala) and [Volcán de Fuego](https://en.wikipedia.org/wiki/Volc%C3%A1n_de_Fuego).

## Retention and rollback

- Open proposals without a deadline persist until closed, revoked or deleted with the trip. At expiry, closure or revocation the entire proposal has a 90-day retention window. Redis uses an absolute expiration, and memory checks the same boundary. Reopening or publishing a new active link before deletion keeps the record. Organizer review alone does not extend the closed window.
- Withdrawal removes the private note, context and preferences. It retains the name, prior attendance status, match and version for reconciliation. The organizer can permanently remove the individual response. Remove a roster entry separately if its name should also be deleted.
- A deleted trip or missing owner makes the proposal inaccessible. Reads remove an orphaned record. Any future trip-deletion operation or manual erasure must delete both proposal and creator keys alongside the trip in the same operation, so an unread orphan cannot remain. The current app has no general trip-deletion endpoint.
- Set `VOYROO_PROPOSAL_WRITES=0` and redeploy the compatible reader to pause publication, roster changes and respondent writes. The default is enabled. Reads, previews, closing, revocation and private deletion remain available. Keep proposals readable during a rollback. Preserve newer records and their original session key. Never restore an older database snapshot over newer trip edits. Re-enable only after the release checks pass.
- Maintain a stable `SESSION_SECRET` across a deployment. Changing it invalidates account cookies, respondent credentials and sealed addresses. If it must change, organizers can sign in again and replace links. Respondents may require new individual invitations. Do not share credentials or Redis between production and untrusted previews.

## Redis compatibility and evidence

Use the existing single logical Redis endpoint with support for atomic multi-key Lua, server time and absolute millisecond expiration. The scripts declare every accessed key in the key list. They leave the existing trip key names untouched. [Upstash documents its Lua API](https://upstash.com/blog/lua-scripting-on-upstash-redis-atomic-operations-over-http). An [OSS Redis Cluster requires same-slot keys](https://redis.io/docs/latest/management/scaling/). Voyroo’s existing trip keys span slots. A direct sharded OSS Cluster would require a separate compatible key migration for the whole store. Do not enable such a topology as a configuration-only change.

The opt-in test below starts a disposable local Redis process without a TCP listener. It uses only a fresh protected Unix socket and synthetic records. It checks atomic races, expiry, owner/creator isolation, a snapshot, a server restart, a new app connection, retry detection, read-only rollback, retained replies and orphan cleanup. The temporary directory is removed after the test.

```sh
VOYROO_REDIS_TEST_BIN=/path/to/redis/bin npm test -- src/server/proposalStore.test.ts
npm test -- src/server/proposals.test.ts src/server/proposalProjection.test.ts src/features/proposal/responses.test.ts src/server/account.test.ts
npm run e2e:production
```

Use the normal CI isolation checks before any rollout. Verify application and Redis support in an isolated environment. Local checks provide no evidence about deployed credentials or live provider availability. Monitor aggregated HTTP status counts for proposal routes, particularly unexpected 401/403/404 denials, 409 conflicts, 429 throttling and 5xx errors. A privacy or authority failure requires halting rollout immediately, revoking affected access and restoring a compatible safe reader. Pausing writes alone cannot stop disclosure through a faulty reader.
