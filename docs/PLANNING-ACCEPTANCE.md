# Group trip planning · acceptance record

This is the functional checklist for sections 1–10. Release gates and production verification are tracked separately. Every example in this document uses synthetic data. Keep private source text, comparison values, browser data, access links and screenshots of real trips out of this repository.

**PASS** means the stated observation has evidence at the layer shown. **FAIL** identifies a known discrepancy. **BLOCKED** means a check still needs evidence, equipment or approval. A code inspection can confirm a control exists. It cannot establish that people can use it on every device.

[Walkthrough and screenshots](evidence/planning/README.md) · [Release procedure](PLANNING-ROLLOUT.md) · [Actor and storage matrix](PROPOSAL-STORAGE.md)

## Evidence key

| Key | Where to reproduce |
| --- | --- |
| Intake | [Raw example](../src/domain/planImport.fixture.ts), [review tests](../src/domain/planImportReview.test.ts), [legacy syntax](../src/domain/planImport.test.ts), [planner API](../src/server/planner.test.ts), [live chat fixtures](../src/server/ai/liveChat.test.ts) |
| Import UI | [Paste and save](../e2e/import-review.spec.ts), [shared browser helper](../e2e/import-review.ts), [planner recovery](../e2e/planner.spec.ts), [review controls](../src/features/import/ImportItinerary.tsx), [row controls](../src/features/import/ReviewRow.tsx) |
| Journey | [Time, nights, transfers and map](../src/domain/journey.test.ts), [calendar](../src/domain/calendar.test.ts), [browser and downloads](../e2e/journey.spec.ts) |
| Readiness | [Task behavior](../src/domain/readiness-tasks.test.ts), [schema and rollback](../src/domain/readiness.test.ts), [task editor](../src/features/todo/NextTask.tsx) |
| Money | [Arithmetic](../src/domain/budget.test.ts), [browser and persisted quote](../e2e/planning-budget.spec.ts), [overview](../src/features/planning/Overview.tsx), [rooms](../src/features/planning/RoomPlan.tsx), [quote editor](../src/features/planning/EstimateEditor.tsx) |
| Share | [Two-browser walkthrough](../e2e/proposal.spec.ts), [organizer](../src/features/proposal/Organizer.tsx), [guest](../src/features/proposal/Invitation.tsx), [story](../src/features/proposal/story.ts), [response sheet](../src/features/proposal/Reply.tsx) |
| Responses | [Response center](../src/features/proposal/ResponseCenter.tsx), [tallies](../src/features/proposal/responses.test.ts), [roles, writes and revisions](../src/server/proposals.test.ts), [projection and diffs](../src/server/proposalProjection.test.ts) |
| Boundaries | [Authorization](../src/server/account.test.ts), [trip API](../src/server/api.test.ts), [storage tests](../src/server/proposalStore.test.ts), [record, permission and retention design](PROPOSAL-STORAGE.md) |
| Guide | [Classic guide](../src/server/preview.test.ts), [classic slides](../src/features/share/presentation.test.ts), [share controls](../src/features/trip/ShareTrip.tsx), [browser](../e2e/sharing.spec.ts) |
| Worker | [Production-build guest scenarios](../e2e-production/proposal.spec.ts), [history, offline and guide](../e2e-production/auth-history.spec.ts), [cache rules](../src/sw/sw.ts) |

## 1. Whole experience

| Check | Expected | Observed |
| --- | --- | --- |
| 1A · PASS | Paste once, review, correct, save, publish and get a private reply | Import UI and Share start at the text box, persist a trip, publish from a verified owner and submit from a separate anonymous context. |
| 1B · PASS | Read the commitment quickly and express uncertainty privately | The compact invitation includes dates, route, time off, optional budget, a caveat and Respond. The guest submitted Maybe, an availability issue, a private question and a declined extra. Only the organizer and respondent could read the answer. |
| 1C · PASS | Revise, reconfirm and travel from the same plan | Share holds the first version until republishing. Journey reads the same saved trip for Today, transfers, tasks, driver text and downloads. |
| 1D · PASS | Keep development independent of booking, paid searches and real travelers | Deterministic intake, scripted model responses, isolated browser accounts and a temporary database supplied the test data. No booking, real invite or provider call is required. |

## 2. Baseline and preservation

| Check | Expected | Observed |
| --- | --- | --- |
| 2A · PASS | Compare the reference with the current release path | The starting checkout matched `462de04`. The subsequent compatible reader in `2d4a748` adds optional fields, strict operation support, storage limits and replay tests before the richer writers. |
| 2B · PASS | Investigate incomplete intake without hard-coding a row count | The old planner prompt excepted imports from its starter suggestion limit. It still accepted a valid incomplete response with a small wire shape. Intake exercises omissions directly. The historical provider’s exact cause remains unproven. |
| 2C · PASS | Reproduce truncation, early-hour and currency risks | The previous composer and existing-trip importer had different limits. Import UI bypasses clipping. Journey tests pin padded times, AM/PM, currencies, flight activity and night coverage. |
| 2D · PASS | Separate editors, travelers, money and replies | Intake creates exactly the author as a member. The guide no longer calls editors attendees. Estimates, payments, votes, responses and confirmed attendance have separate sources. |
| 2E · PASS | Give the closing action a truthful purpose | Baseline browser inspection found an attendance question with no answer control. Guide now offers exploration. Share opens the response sheet from the final slide. |
| 2F · PASS | Preserve the existing product and architecture | Existing trip operations, React screens, TypeScript, Zod, Redis and memory stores, service worker, guest and Google sessions, planner, receipt ledger, booking intake, offline undo, packing, discussions and guide remain in place. Full regression status is listed in section 10. |

## 3. Import and recovery

| Check | Expected | Observed |
| --- | --- | --- |
| 3A · PASS | Reach paste and conversational planning immediately | New trip offers both paths. Plan exposes paste near the top. Both use the same typed review. A structured or long conversation paste opens local review before any provider request. |
| 3B · PASS | Understand common chat and explicit formats | Intake covers Markdown headings, lists, tables, ISO and weekday dates, day numbers, repeated days, ranges, overnight stays, multiple currencies, local scripts, links and pipe metadata. Uncertain lines remain inspectable. |
| 3C · PASS | Preserve large input and explain limits | The review accepts up to 60,000 characters and 200 mapped rows per section. There is no clipping at the old composer limit. A local split preserves text in order, including long lines and surrogate pairs. Review the saved remainder as a separate section. |
| 3D · PASS | Work locally, keep provider use explicit and cancellable | Import UI checks for zero planner calls. Conversational requests use an abort controller, Pause, bounded output and retry limits. The narrow move edit works without a key. |
| 3E · PASS | Treat the source as data | Intake scrubs card and recognized credential patterns per string. Server schemas reject extra membership and invalid pricing fields. Source text cannot run a purchase, publish a link or invoke tools. Only explicit booking metadata proposes a reservation state. |
| 3F · PASS | See the mapping, unresolved count and original text | Review shows day and city groups, selected counts, issue navigation, paired source excerpts or mobile disclosure, and separate schedule, cost, preparation and idea filters. Headings and narrative have their own line references. |
| 3G · PASS | Correct an individual result without re-pasting | Row controls edit, split, merge compatible neighbors, exclude and restore. Matched rows show differences. Errors block saving selected invalid rows. Counts distinguish additions, updates and skips. |
| 3H · PASS | Account for meaningful input, including a multi-leg sentence and meeting instructions | Intake checks every nonempty example line against rows or context. One line can yield multiple legs. The meeting instruction remains actionable without a fabricated time. |
| 3I · PASS | Recover partial model output before creation | A valid lean draft missing repeated sessions, a pickup, prices and other stops triggers review. Matching consumes each draft item once. The save guard blocks the incomplete draft and review rebuilds from the retained source, avoiding duplicate corrections. |
| 3J · PASS | Preserve unresolved work and distinguish local from synced | Save draft, reload, browser Back, interrupted requests, retry, guest-to-account handoff and cross-device signed-in recovery are covered. Older mappings fall back to their source. Existing-trip pending edits use the member outbox. No readiness claim follows a save. |
| 3K · PASS | Keep identities stable and show meaningful diffs | Intake exercises reordering, a changed checkout, station, zone and quote. Different days remain distinct. Two repeated pastes select no additions. Confirmed reservations default to Keep booking and demand row-level approval before generic apply can proceed. |
| 3L · PASS | Prevent accidental or partial writes and support focused undo | Client busy guards, draft identity, server validation and atomic operations protect each section. The one-item change adjusts both endpoints. Undo preserves a concurrently changed unrelated note. Overlap checks leave explicit free time intact. |
| 3M · PASS | Protect existing trip assumptions | A regression reproduced headcount and time off changing alongside an unrelated schedule addition. Existing-trip review now compares current and proposed headcount, time off, route, exchange rates and exclusions. Each requires opt-in. A mobile check changed only headcount. Stale approval expires if the underlying value changes and unrelated currency pairs survive. |
| 3N · PASS | Keep rich fields through every boundary | The internal review schema validates again on creation. Estimates, preparation, stay and journey fields survive storage, member reads, manual edits and undo. New fields are additive. The planner’s provider schema remains lean. Guide and proposal projections separately constrain output. |

## 4. Travel, stays and readiness

| Check | Expected | Observed |
| --- | --- | --- |
| 4A · PASS | Keep a single leg with both local endpoints | Journey covers origin, destination, service, mode, terminals, stations, pickup, transfer notes and separate zoned start and end. A same-date arrival remains visible. Duration is calculated from instants. A target is labeled separately and unknown time stays open. |
| 4B · PASS | Respect explicit clocks and warn about ambiguous times | Padded midnight and morning times, AM/PM, midnight rollover, Date Line travel, and missing or repeated DST hours have regression tests. Quick entry exposes editable guesses. The editor offers first and second occurrences for repeated times. |
| 4C · PASS | Compute the next event, day, active phase and coverage consistently | The final flight remains active until its landing. Transit, accommodation, missing nights, optional alternatives and after-midnight physical arrival are distinct in Journey. Removing accommodation exposes the gap. |
| 4D · PASS | Keep transport modes and stop types distinct | Classifier checks distinguish trains, flights, vans, homestays and shopping. Scheduled legs retain their own identity and the connection to a subsequent pickup. |
| 4E · PASS | Avoid false precision on the map | Separate endpoint keys preserve both pins. Missing pins and flight segments break road lines. Existing attribution and route fallbacks remain. Mobile Journey runs without map tiles. |
| 4F · PASS | Explain conflicts and transfer risk | Tests cover connection buffers, different stations, overlaps and missing predecessors. Concurrent lodging and optional sessions do not create activity conflicts. The app does not certify protected connections. Only an explicit shared ticket combines charges. |
| 4G · PASS | Scan days or jump to a city and inspect practical details | Day navigation and expandable rows expose local events, connections, explicit free windows and the sleeping plan. Journey checks pickup details, bag and exit notes, reserved nights and the local-script driver card. Text, copy and directions remain available without needing a rendered map. |
| 4H · PASS | Separate capacity, amenities and terms from occupancy | The room editor lists property, unit, zoned arrival and departure, rooms, physical beds by type, permitted guests, requests, meals, sharing and payment terms. Unknown capacity and consent needs appear explicitly. Personal preferences use the private reply. |
| 4I · PASS | Reprice a room change and persist it with the stay | Money changed a synthetic quote to a nightly basis, adjusted rooms and reloaded. The saved room quantity and charge agreed. The ledger stayed empty. |
| 4J · PASS | Manage preparation within To-do | The task editor supports unassigned or named responsibility, local due date and zone, dependencies, item link, source, check date and next action. Cycles are rejected atomically. Broken links remain visible. Local deadlines separate overdue, soon and blocked work. |
| 4K · PASS | Lead with the prerequisite and keep booking decisions explicit | Readiness ranks actionable dependencies before downstream purchases. Today and Overview open the task. Proposed, quote requested, to book, booked and canceled stages are separate from payments and attendance. No deadline or vote executes a purchase. |
| 4L · PASS | Keep practical information available offline to authorized members | Overview shows the last saved time, pending count and connection requirements. Journey downloads retain local script and calendar endpoints. Worker reopens a saved booking offline, excludes proposal pages, and handles account changes. |

## 5. Estimated costs and payments

| Check | Expected | Observed |
| --- | --- | --- |
| 5A · PASS | Enter the budget from a concise per-person figure | Overview leads to group range, paid, remaining, original line amounts, quantity and assumptions. Partial pricing is labeled. Missing amounts display Price needed. |
| 5B · PASS | Preserve a quote’s scope and source | Estimate editor and schema retain exact or ranged amounts, currency, quantity, per-person, group, nightly, vehicle and daily bases, covered people, category, opt-in, source, date, item or bundle, terms and inclusions. |
| 5C · PASS | Compare headcounts without changing the published trip | Scenario buttons and a custom count show bed, vehicle and minimum-rate warnings. A separate action changes planned size. Responses and confirmations leave the published basis untouched. |
| 5D · PASS | Round once and reconcile every share | Money multiplies the source amount and divides integer minor units deterministically. The synthetic USD 710 total divides into two USD 118.34 shares and four USD 118.33 shares. |
| 5E · PASS | Resolve explicit currency and handle missing exchange rates | Intake and Journey distinguish RMB, CNY and JPY from the shared symbol, using relevant context or asking for clarification. Money keeps separate totals without a rate, supports dated directional conversions and labels approximations. Expense FX remains separate. |
| 5F · PASS | Count inclusions, allowances, tickets and receipts once | Included amounts have a parent. One priced reservation replaces its estimate across bundled legs. A linked deposit reduces remaining once. Settlements and unrelated expenses do not count. A booking alone produces no payment. |
| 5G · PASS | Keep extras off until selected | A synthetic USD 45 personal option adds USD 135 for three participants and zero to the base plan. Overview shows per-participant and group increments, and warns when a minimum is missed. |
| 5H · PASS | Show only approved estimates, scope, freshness and caveats | The proposal uses a frozen range, currency, group basis, reviewed line labels, exclusions and the oldest complete check date or a reconfirmation warning. Hiding prices removes the whole budget. Private charges stay out of both modes. |
| 5I · PASS | Express independent preferences for several extras | In a one-day invitation a guest declined one activity and selected another. The personal estimate counted only the chosen extra. Both answers persisted after reload. Hidden prices stayed out of supplements and the personal estimate. Withdrawal removed the private answers. |

## 6. Sharing, decisions and revisions

| Check | Expected | Observed |
| --- | --- | --- |
| 6A · PASS | Explain three ways to share | Share trip prioritizes asking for responses before departure and the guide later. Guide and editor links have separate permission text. Group copy carries no passcode or editor invitation. |
| 6B · PASS | Review the invitation before publishing | Controls edit title, safe cover and crop, route, pitch, caveat, highlights and order, questions, options, weekdays off and named-zone deadline. Prices start hidden. Invalid local deadlines fail validation. |
| 6C · PASS | Preview the exact approved output safely | The server builds both preview and publication from saved trip facts and reviewed settings. Phone and full-width modes include the itinerary and story. Share checks that preview has no live submit control or issued link. |
| 6D · PASS | Publish deliberately and share reliably | Publish and Copy link are separate. A busy guard and versioned writes protect retries. Native cancellation is neutral. Blocked clipboard exposes selectable text. Guest print and PDF use the approved projection. |
| 6E · PASS | Make access management independent | Audience, current revision and state are visible. Close, reopen, rotate and revoke have explicit controls. The guide has independent access. The owner is told downloaded copies and screenshots remain outside revocation. |
| 6F · PASS | Answer key questions without playing slides | The first view shows a cover or route fallback, trip dates and length, route, time off, uncertainty, optional estimate and safe-area response action. An inferred workweek is labeled and editable without assuming public holidays. |
| 6G · PASS | Tell a coherent, complete story | The storyboard starts with the invitation, then route, selected highlights, commitment, approved amounts, unresolved questions and response. Repeated training days combine with links back to each day. The itinerary keeps each session and labels optional ideas. |
| 6H · PASS | Provide a direct final action and accessible controls | Share tests the final slide, one-tap Respond, Edit my response, Escape and focus return. The story includes explicit navigation, swipes, keyboard, progress, opt-in play, pause and replay. The guide keeps its own preview, read-only close and recap. |
| 6I · PASS | Make a basic response brief and explain privacy | Display name and in, maybe or out are required. Declining skips extra questions. Optional availability, budget, sharing, training, activity interest and a private note go only to the organizer and respondent. There is no enrollment or outbound email. |
| 6J · PASS | Preserve a private question’s context | Day, item and cost-line controls attach a scoped reference. The original label survives a removed stop. An unavailable topic is explained before sending. |
| 6K · PASS | Preserve the answer on failure and support edits or withdrawal | A dropped request kept the note in memory with a retry prompt. Receipt followed a successful server write. The sheet explains closed, expired, unavailable and offline states. Edits and withdrawals use the current browser and answer version. |
| 6L · PASS | Reach response status and distinguish attendance from identity | Share and the organizer’s pre-trip link open the response center. Invited and waiting appear only with a roster. Replied, in, maybe, out, reconfirmation and explicit confirmations are independent. Unmatched group replies remain self-reported. |
| 6M · PASS | Act on blockers without publishing private feedback | Filters, context, resolution, manual reminder copy and explicit confirmation are available. Task creation starts with generic text and requires review. The sanitizer rejects copied private details. Downgrade or withdrawal flags prior confirmation. Votes and member discussions remain separate. |
| 6N · PASS | Preserve an active revision while drafting | Share confirms a changed end date leaves the original link unchanged before publication. The preview shows a compact diff. The server stores each answered revision, flags material date, overnight, price and required-stop changes, and leaves spelling corrections current. |
| 6O · PASS | Require review of stale submissions | A stale form shows updated facts, preserves its draft and requires review before resubmission. The earlier private answer survives until a valid replacement. Withdrawn and declined replies do not receive unnecessary reconfirmation requests. |

## 7. Privacy, authorization and integrity

| Check | Expected | Observed |
| --- | --- | --- |
| 7A · PASS | Require a verified organizer | Boundaries and Responses deny anonymous users, members, same-name accounts and legacy ownerless trips. A guest creator can bind ownership on the original device after sign-in with time-limited proof. A passcode alone confers no organizer access. |
| 7B · PASS | Preserve the guide as a separate capability | Existing guide and slideshow remain read-only. A proposal has its own opaque address and fragment capability. Guest requests cannot access trip operations, receipts or private photos. A fragment alone cannot upgrade a guide. |
| 7C · PASS | Keep private responses outside the trip | Records are stored separately. Tests exclude private sentinels from the guide, trip responses, member history, assistant input, unrelated guest views and cache entries. Only a separately reviewed task enters the group plan. |
| 7D · PASS | Protect a respondent even when names or links are shared | Server-issued HttpOnly credentials bind later edits to the browser and account. Two matching names remain distinct. A forwarded personal link cannot reveal an existing answer. Owner reissue retires the prior link and starts blank. |
| 7E · PASS | Authorize at the point of writing | Tests exercise stale versions, competing guest edits, closure, deadline, revocation during submission, rotation and a trip edit during publication. The conditional write includes owner, trip, record state and server time. Replaying an accepted request is idempotent. |
| 7F · PASS | Bound and protect requests and logs | Strict payloads, body limits, origin checks, throttling, session validation and redacted error logging reject invalid input. The capability stays out of page HTML and request URLs. A request fingerprint replaces the raw retry key in storage. |
| 7G · PASS | Give owners control over retention | Withdrawal removes private answers. Owners can delete a reply permanently. The storage policy describes expiration after closing or revocation, owner loss and orphan cleanup. The current app has no general trip deletion endpoint. Any future deletion must also remove related private records. |
| 7H · PASS | Project only approved facts into each guest surface | [Projection](../src/domain/pitch.ts) and [server checks](../src/server/proposalProjection.ts) omit names from member records, room preferences and assignments, exact addresses and pickup fields, credentials, raw notes, contacts, links, receipts and actual payments. Only approved local covers are used. Organizer copy still requires human review. |
| 7I · PASS | Avoid disclosure in hidden money mode | The server excludes budget records and screens exposed labels for price text. Tests inspect guest JSON, HTML, serialized shell, print media, copied invitation text and private storage. Social metadata does not use private trip data. |
| 7J · PASS | Reauthorize cached validators and active tabs | The public signal is independent of other people’s responses. Guest permissions are checked before a 304. Polling, focus, reconnect, history restore and an account switch trigger checks. Worker verifies revoked access disappears in connected tabs and on Back. |
| 7K · PASS | Keep private assets and guest pages out of persistent caches | Worker excludes guest documents, APIs, receipts and private thumbnails. Tests inspect Cache Storage and local/session storage, offline navigation and response headers. The ordinary guide retains its separate revocation checks. |
| 7L · PASS | Maintain memory and Redis parity through rollback | Both stores passed competing commits, owner and deadline checks. The isolated Redis test performed a snapshot, restart, fresh app connection, replay and read-only rollback followed by re-enable. It verified retention and orphan cleanup. |
| 7M · PASS | Keep existing trips and queues readable | Readiness replays legacy operations with additive fields, undoes changes and pauses new writes while applying an older operation. Planning and proposal writes have separate gates. No bulk conversion of existing data is required. |

## 8. Usability and presentation

| Check | Expected | Observed |
| --- | --- | --- |
| 8A · PASS | Keep navigation familiar | Home prioritizes the active trip. Plan opens Overview in one action. Today leads with the most important prerequisite before departure and the ticket during travel. Plan, Add, To-do, Trip, Map, Ideas and Posts remain reachable. |
| 8B · PASS | Preserve Voyroo’s visual language | Shared brand, Atkinson type, semantic colors, tabular clocks, mint and forest actions, marigold ticket, aligned schedule rows, existing sheets and sidebar are reused. Dense review becomes two columns when space permits. |
| 8C · PASS | Make the primary phone flows usable | The synthetic walkthrough covers a long itinerary, response sheet, short keyboard-sized viewport, visible focused question, one-tap final action, Escape and return focus. Imported rows and invitation pages fit all four target widths. |
| 8D · PASS | Follow a warning or quote and return to the same place | Both Money browser checks passed. Returning from the linked stop and connection warning restored the prior panel, comparison state, expanded rows, keyboard focus and vertical position within three pixels. |
| 8E · PASS | Provide keyboard, progress, errors and non-color cues | Keyboard navigation, explicit status labels and checkmarks, native modal focus management, announced errors and progress, opt-in playback, reduced-motion styling and selectable copy fallback are present. Automated checks cover import, budget, invitation and response. A one-day invitation with a failed cover, reduced motion and 200% CSS text fit the test viewport. Enter opened the sheet and Escape returned focus. |
| 8F · BLOCKED | Verify device-level access and full AA behavior | Browser run results cover the tested states only. Real 200% per-tab zoom was measured separately from CSS text size in an isolated Chromium profile at effective widths of 640, 360 and 320 px. No horizontal overflow was measured on the invitation, response or expanded preferences. Physical phones, system keyboards, screen-reader speech and OS large-text settings remain untested. This is not a full AA certification. |
| 8G · PASS | Cover loading, partial, empty, retry and stale states | The walkthrough and tests cover no scheduled stops, missing prices, unresolved mappings, save failures, retry, duplicate submission, offline work, revoked access and a changed proposal. |
| 8H · PASS | Keep imagery honest and secondary work deferred | Cover choice and vertical crop use local assets or the route and dates. Image errors select the fallback. The invitation reserves media space. Organizer tools, maps and assistant calls load on demand. Public covers do not assert which room was reserved. |
| 8I · PASS | Compare the same mobile workload | Three cold samples per build at 390×844, 4× CPU slowdown, 80 ms latency and 2 Mbps down / 750 kbps up gave the medians below. |
| 8J · PASS | Capture responsive evidence using invented content | Baseline and revised screens were captured at 360×800, 390×844, 768×1024 and 1440×900. Additional views include dark, Sunlight, long review, schedule, invitation, response, last slide and a 360×460 keyboard-sized window. These are browser emulations. |

| New-trip page | Reference | Revised | Difference |
| --- | ---: | ---: | ---: |
| First contentful paint | 544 ms | 504 ms | −40 ms |
| Navigation duration | 5,042 ms | 5,077 ms | +35 ms |
| Transferred resources | 1,163,178 bytes | 1,176,613 bytes | +13,435 bytes |

The added resources increased transfer size by about 1.2%. At the configured download rate that volume takes roughly 54 ms before parallelism. The median navigation change was smaller and first paint improved. Three samples cannot establish a causal attribution or predict field performance.

## 9. Acceptance scenarios

Use the synthetic source linked above to replay these cases. The private comparison sheet is deliberately kept outside this repository.

| Check | Expected | Observed |
| --- | --- | --- |
| 9A · PASS | Cover the entire first paste | Intake and Import UI preserve the date span, planned headcount and weekdays off. Only the creator joins. Preparation dates do not stretch the trip. There are no invented bookings or filler. |
| 9B · PASS | Understand nights, room capacity and pending consent | Journey and Money distinguish transit, reserved dates, a late physical arrival, a requested stay, beds versus occupants and gaps after removing the last stay. |
| 9C · PASS | Keep each leg and local script usable | Separate flights, rail services and road transfers survive reload. A pickup without a precise time stays open. The local destination survives driver text, printable guide and member exports. |
| 9D · PASS | Respect clock math and travel state | Journey checks endpoint zones, elapsed durations, distinct connection buffers, same-date landing, the selected local day and an airborne final flight. |
| 9E · PASS | Retain repeated windows and correct classification | Repeated days preserve all morning and evening sessions. Padded early departures stay in the morning. Shopping stays separate from food. |
| 9F · PASS | Reconcile the base price and included fares | The synthetic example’s rail references total CNY 790 and feed one allowance. A meal inclusion produces no extra charge. Base currency totals are distinct from payments. |
| 9G · PASS | Compare optional participation | A synthetic three-person selection adds USD 330 in the UI. The base figure excludes the optional activity. No quote or availability is marked confirmed by an opt-in. |
| 9H · PASS | Replace a room allowance and reconcile uneven shares | Money replaces the allowance once, applies the room-night multiplier and reconciles the minor-unit remainder exactly. |
| 9I · PASS | Re-paste twice, change just one event and undo | Import UI observes zero selected additions both times, moves the synthetic window to 14:15–18:15, compares all other items and estimates, then checks exact restoration. |
| 9J · PASS | Read and answer from summary or last slide | Guest link requires no account. Hidden preview omits money. Approved preview carries the estimate. Response is reachable from both views, and leaving the sheet returns to the story. |
| 9K · PASS | Reconcile the roster and changes of mind | The response suite tests an unanswered invite, mixed responses, a changed answer, separate confirmations and an unchanged published sizing basis. |
| 9L · PASS | Test revision privacy | A revised departure commitment remains a draft until publication. Affected respondents must reconfirm. Prior private answers survive stale attempts and remain scoped to the authorized parties. |
| 9M · PASS | Avoid fitting one source | The offline evaluation also exercises a no-flight, unpriced walking itinerary and a different EUR-budget trip. Both produce valid reviewed drafts and flag intentionally omitted source details. |

## 10. Verification layers

| Check | Expected | Observed |
| --- | --- | --- |
| 10A · PASS | Prove the regression with independent source checks | Intake feeds raw text into the same review and creation paths as the app. It checks omitted details, time and currency ambiguity, conflicting rows, invalid dates and prices, large input, changed quotes, partial drafts and repeated imports. |
| 10B · PASS | Verify persistence and concurrency on both backends | An isolated run of 18 focused suites passed 170 checks, including [outbox replay](../src/client/outbox.test.ts), per-activity responses, eight intake review checks and real Redis 7.4.2 over a temporary Unix socket. |
| 10C · PASS | Test authority and output boundaries | Boundaries, Responses and Worker cover owner, member, ownerless, viewer, respondent, identically named guest, wrong capability and unrelated trip. Cases assert denial, isolation, redaction, private print behavior, no cache entries and stale-response safety. |
| 10D · PASS | Exercise through browser and persisted state | The isolated Chromium import review suite passed all three checks. Both budget checks and the one-day multi-option case passed after the room quantity and return-navigation fixes. The proposal walkthrough uses different browser contexts and checks API readback. |
| 10E · PASS | Test a local production build with its real worker | Chromium passed seven worker and history checks. Mobile WebKit 26.6 over local HTTPS passed both proposal checks. These results cover the local build only. |
| 10F · PASS | Keep planner verification deterministic | `npm run planner:eval -- --offline` exercises three local cases. Scripted provider responses and local rules are separate from live model reliability. No paid evaluation was performed. |
| 10G · PASS | Include the full release suite and preserve the protected checks | The compatible reader passed 469 unit and integration tests, 66 browser checks and five production-build checks. The feature branch adds the new browser cases to CI and includes offline planner evaluation in the static checks. The exact final runs and disposition are tracked separately in the release record, sections 11 and 12. |
| 10H · PASS | Walk through the synthetic journey and inspect presentation | The [walkthrough and before/after evidence](evidence/planning/README.md) includes the final action, reduced keyboard space, dark mode, Sunlight and a long trip. Manual device limitations are tracked under 8F. |
