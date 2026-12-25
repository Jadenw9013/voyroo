# From a paste to a group decision

These are synthetic local Chromium captures. The baseline is `462de04`. Each comparison uses the same local fixture, dimensions and screen settings. New screens have an after view only. No real invitation, passcode, traveler or provider data is included. The 390 px comparison and proposal captures use dark mode. The 768 px versions of those screens use Sunlight. Import and connection detail use the light theme. The narrow Share capture includes the brief loading state for the guide link.

| Screen | 360 × 800 | 390 × 844 | 768 × 1024 | 1440 × 900 |
| --- | --- | --- | --- | --- |
| New trip | [Before](before/new-360.jpg) · [After](after/new-360.jpg) | [Before](before/new-390.jpg) · [After](after/new-390.jpg) | [Before](before/new-768.jpg) · [After](after/new-768.jpg) | [Before](before/new-1440.jpg) · [After](after/new-1440.jpg) |
| Itinerary | [Before](before/plan-360.jpg) · [After](after/plan-360.jpg) | [Before](before/plan-390.jpg) · [After](after/plan-390.jpg) | [Before](before/plan-768.jpg) · [After](after/plan-768.jpg) | [Before](before/plan-1440.jpg) · [After](after/plan-1440.jpg) |
| Share trip | [Before](before/share-360.jpg) · [After](after/share-360.jpg) | [Before](before/share-390.jpg) · [After](after/share-390.jpg) | [Before](before/share-768.jpg) · [After](after/share-768.jpg) | [Before](before/share-1440.jpg) · [After](after/share-1440.jpg) |
| Guide close | [Before](before/last-360.jpg) · [After](after/last-360.jpg) | [Before](before/last-390.jpg) · [After](after/last-390.jpg) | [Before](before/last-768.jpg) · [After](after/last-768.jpg) | [Before](before/last-1440.jpg) · [After](after/last-1440.jpg) |
| Paste review | [After](after/import-360.png) | [After](after/import-390.png) | [After](after/import-768.png) | [After](after/import-1440.png) |
| Transit review | [After](after/legs-360.png) | [After](after/legs-390.png) | [After](after/legs-768.png) | [After](after/legs-1440.png) |
| Long trip | [After](after/schedule-360.jpg) | [After](after/schedule-390.jpg) | [After](after/schedule-768.jpg) | [After](after/schedule-1440.jpg) |
| Connection | [After](after/journey-360.png) | [After](after/journey-390.png) | [After](after/journey-768.png) | [After](after/journey-1440.png) |
| Invitation editor | [After](after/edit-360.jpg) | [After](after/edit-390.jpg) | [After](after/edit-768.jpg) | [After](after/edit-1440.jpg) |
| Friend’s view | [After](after/invite-360.jpg) | [After](after/invite-390.jpg) | [After](after/invite-768.jpg) | [After](after/invite-1440.jpg) |
| Final slide | [After](after/decision-360.jpg) | [After](after/decision-390.jpg) | [After](after/decision-768.jpg) | [After](after/decision-1440.jpg) |
| Private reply | [After](after/response-360.jpg) | [After](after/response-390.jpg) | [After](after/response-768.jpg) | [After](after/response-1440.jpg) |
| Organizer | [After](after/responses-360.jpg) | [After](after/responses-390.jpg) | [After](after/responses-768.jpg) | [After](after/responses-1440.jpg) |

### Walkthrough

1. Open **Plan a new trip → Paste an itinerary**. Check the source next to the suggested schedule, costs and preparation. Resolve warnings and choose changes. Save the trip and reopen it. Repeating the same import twice adds no duplicate stops.
2. Open **Plan → Trip overview**. In [sleeping arrangements](after/overview-360.jpg), review capacity and missing nights. In [the budget](after/budget-360.jpg), compare group sizes, extras and source prices. Opening a linked stop and going back preserves the comparison.
3. As a verified organizer, open **Share → Ask for responses**. Choose the invitation, optional interests and deadline. The estimate starts hidden. Preview first, explicitly publish, then copy the message. The guide and membership invitation remain separate.
4. A second browser opens the link without joining. Respond directly or from the last slide. Answer Maybe, choose activities and ask a private question. The [short viewport](after/keyboard.jpg) keeps the focused field visible. A dropped request preserves the text until retry. A durable save shows a receipt.
5. The organizer reviews the blocker, explicitly confirms a traveler, changes the return date and previews the difference. The guest sees the old trip until republication. Stale drafts need review. Reconfirming succeeds, then revoking access closes the connected page.
6. A separate one-day case blocks the cover image, enlarges text to 200%, uses the keyboard to open and dismiss the reply, selects one of two paid extras, checks private print exclusion, reloads the choices and withdraws. Production-build tests cover worker caches, account changes, offline and Back.

See [acceptance evidence](../../PLANNING-ACCEPTANCE.md) and [release operations](../../PLANNING-ROLLOUT.md). All phone and tablet dimensions are emulated. A smaller viewport reproduces keyboard space without simulating an operating-system keyboard.

### Page zoom

[Reply at 200% browser zoom](after/page-zoom-200.png) shows the browser's full 640 × 873 pixel surface with a 320 × 436 CSS layout. An isolated Chromium profile verified 100% and 200% at three window widths, separately from text resizing. All 72 keyboard checks kept focus visible and inside the open dialog. Escape returned focus to Respond. No horizontal overflow was measured.
