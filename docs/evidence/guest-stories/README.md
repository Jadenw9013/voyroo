# Guest slideshow review

The screenshots use fictional February and May 2031 trips. No guest token or traveler data appears here. Chromium ran against local stores with external image search disabled. The earlier release used the same February schedule and had no place photos available under these conditions.

| Before at 390 px | After at 390 px | Guest map |
| --- | --- | --- |
| ![Previous image fallback](before-island.jpg) | ![Lagoon with time and map control](island-phone.jpg) | ![Five illustrated stops and a jump list](map-phone.jpg) |

[Phone cover](cover-phone.jpg) · [Desktop highlight](island-desktop.jpg) · [Desktop map](map-desktop.jpg) · [Invitation](invite-phone.jpg) · [No verified photo or map point at 320 px](no-pin.jpg)

## Checked behavior

- [x] Prioritize distinct experiences and preserve dates, tentative labels and unscheduled ideas. A bag drop is excluded.
- [x] When the Railay image fails, show the selected point. When the cooking class has no approved photo or pin, highlight the date.
- [x] Jump from map to photo, switch back to a locator, and use arrow keys, Home, End and Escape. Keep navigation within the viewport.
- [x] Check invitation replies, review-only data, keyboard focus and viewing-link revocation. A revoked image request receives no content.
- [x] Keep proposal map requests local. Run the regional map checks and the screen-reader and contrast checks on the guest views.
- [x] Confirm new and prior proposal storage formats survive reads and Redis restarts.

Run `npx playwright test e2e/stories.spec.ts e2e/sharing.spec.ts e2e/proposal.spec.ts` on the local test server. Set `VOYROO_STORY_SHOTS` to an absolute directory to capture the sample views. The comparison came from commit `67f6c18`.

## Credits

The Hong Island Lagoon photo by Vladimir Pankratov is cropped for the display under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The Railay photograph by Vyacheslav Argenberg is cropped under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The Krabi seascape by Mo Baghdadi is CC0. See the [originals, authors and licenses](../../../public/places/credits.html) and [map credits](../../../public/atlas/credits.html). The regional overview uses simplified coastline geometry for orientation. No travel times or turn-by-turn directions are inferred from it.
