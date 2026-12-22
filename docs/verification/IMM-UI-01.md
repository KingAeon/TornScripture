# IMM-UI-01 implementation evidence

Refs: https://github.com/KingAeon/TornScripture/issues/153

Mode: implementation / verification. Tier 2. Candidate remains unmerged;
project-assistant review and the owner's TornPDA/desktop manual gates are pending.
The draft PR records the resulting exact head and pinned installation URL.

## Baseline and preflight

- Repository: `KingAeon/TornScripture`, full clean checkout.
- Exact base/main: `d4eeac67bdfe7b8e11793cf857cd8f504c93e9b0`.
- Branch: `fix/imm-ui-census-panel-drag`, directly from that base.
- Runtime: Node `v24.22.3`, Git `2.56.1`.
- Baseline IMM `0.19.40`; candidate `0.19.41`, all five version markers updated.
- GitHub authenticated connector verified isolated branch publication capability.
  Local Git HTTPS push lacks credentials; it is not used to publish the candidate.
- Open-PR scan found no duplicate IMM UI correction. Existing historical drafts
  remain untouched; #153 is the owner-selected Tier 2 side implementation.
- Baseline syntax PASS, focused 64/64 PASS, full repository 461/461 PASS.

## Diagnosis and changes

Price Check previously set the modal-open flag and deferred rendering to
`scheduleTorn` -> `decorateBook` -> `renderFavoriteCaptureCarousel`. That path
requires a valid generation-bound decoration host, including open Tools in
compact mode. The synthetic delegated-click regression fails on the baseline
when no usable host exists: no dialog is created on the first click.

The existing modal owner now injects its existing style and renders immediately
in `openTraderRefreshDialog`. Deferred book decoration still obeys the existing
generation gates. Repeated opens reuse the same dialog ID; close clears the
existing flag and removes the dialog, so delayed decoration cannot reopen it.
This confirms the lifecycle dependency in a synthetic fixture; it does not
claim reproduction of the owner's exact TornPDA timing.

Expanded-panel movement extends the existing launcher pointer owner and its
7-pixel threshold. The noninteractive header text is the drag surface; the
collapse button and body controls retain their existing actions. Capture stays
on the stable panel during header rerender. Expanded position is free within
viewport bounds, independently of the collapsed launcher's edge-snapped position.
Invalid/missing preferences retain the existing default CSS anchoring. Reset
panel position is a native keyboard-accessible button in the panel actions.

Viewport/visualViewport offsets, measured safe-area insets and rendered scale
are reused. Rerenders, resize and orientation changes clamp saved positions.
Oversized content anchors the header's drag surface inside the safe area.
Cancellation, capture loss and mode changes clear the transient gesture without
committing a partial move. Opening Census alone starts no queue or request.

## Storage and runtime surface

| Surface | Change |
| --- | --- |
| New localStorage key | `tornscripture-imm-panel-position-v1` |
| Value | `{ "schemaVersion": 1, "left": number, "top": number }`, finite nonnegative rendered viewport CSS-pixel coordinates, rounded to integers and bounded to 100000 |
| Writes | Completed expanded drag; clamp of a previously saved position |
| Reset | Removes only this key; restores default CSS anchoring |
| Existing launcher key | Unchanged and independent |
| Trader, Ledger, capture storage/export schemas | Unchanged; no migration |
| Event registrations | Unchanged: document capture pointerdown/move/up/cancel, lostpointercapture and click; passive window resize/orientationchange and visualViewport resize/scroll (10 total) |
| Event behavior | Same delegated handlers now recognize the expanded header and reset button; interactive header descendants and body targets excluded from dragging |
| Timers, polling, observers | None added or removed |
| APIs, endpoints, gameplay actions, dependencies, grants | None added or removed |
| DOM ownership | Existing panel and Census IDs retained; header `data-tsimm-panel-drag` and reset `data-tsimm-panel-reset` attributes added |
| Update/download URLs | Still point to main; main and friends' installed build remain unchanged |

## Automated verification

Commands from the repository root:

```bash
node --check TornScripture-Item-Market-Margin.user.js
node --check tests/imm-goblin-god-launcher.test.js
node --check tests/imm-ui-census.test.js
node --check tests/imm-native-pricelist-management.test.js
node --test tests/imm-goblin-god-launcher.test.js tests/imm-ui-census.test.js tests/imm-carousel-identity-precedence.test.js tests/imm-carousel-zero-price-mismatch.test.js tests/imm-native-pricelist-management.test.js tests/imm-native-trader-deals.test.js tests/trader-deals-coexistence.test.js
node --test tests/*.test.js
git diff --check
```

Results: syntax PASS, focused **75/75 PASS**, full **472/472 PASS**
(21 suites), whitespace PASS. No skipped or cancelled tests. The existing
release-version assertions were updated to the exact candidate patch version;
production identity and main URL assertions remain in force.

The new Census fixture executes the entire existing watchlist owner and its
registered click handler in a VM with inert timers and a synthetic DOM. It
covers immediate open without a decoration host, duplicate prevention,
dismissal with delayed tasks, repeated reopen, 72-hour freshness, distinct
stale/all disabled states, eligibility and read-only storage on open.
Expanded-panel fixtures cover mouse/touch coordinates, scaling, independence,
persistence/reload, reset, invalid/blocked storage, rerender, safe areas,
visual viewport offsets, rotation/oversize, threshold, capture loss/cancel,
mode switch, detached panels, generated clicks and control/scroll exclusion.
The existing repeated-binding check still requires exactly ten registrations.
Dedicated core checks preserve closed Tools, stale-generation, dossier and
detached-host gates.

Failing-before check: run the new Census test with `TSIMM_TEST_SCRIPT` pointing
to the exact baseline source. All three immediate-open tests fail at the
intended first-click assertion. The expanded-header movement regression also
fails before the change; the original 11 launcher tests pass on the baseline.

A real-browser smoke was attempted but did not execute: `/usr/bin/chromium`
points to a missing binary. `python -m playwright install chromium` could not
retrieve the official browser download in this workspace. The temporary smoke
harness is not included. No browser or TornPDA PASS is claimed.

## Protected diff inspection

Complete product and test diff inspected; no unrelated product edits.
The following function spans were compared byte-for-byte against the exact
base (from each named declaration to the following top-level declaration):

| Function | Result / SHA-256 |
| --- | --- |
| `recordTradeSale` | Unchanged / `255628ba4736223ac8ecc66afb0989199b6d39ce104f19d5d311d9d8bbe896d2` |
| `pricedTradeRenderRowBadge` | Unchanged / `0b3379d471c7719a2786d3c6d8d5ff72df239f86005b261f3e540c06bbf9bdcd` |
| `pricedTradeEnsureNativeMaxButton` | Unchanged / `42e6e2338116617c31f207302ca292c90d35caa7fff7670d24bf276b026c76d3` |
| `normalizeLedger` | Unchanged / `d912c5d932c578c3c0fe134dd9970c069a0c1cdd950769802617bcc070e9238c` |

`bindLauncherInteractions`, `traderBookDecorationHost`,
`startSavedTraderCaptureCarousel` and `retryFailedTraderCaptureCarousel` also
compare unchanged. The capture selection, queue/start/cancel/retry, 72-hour
threshold, parsing, accounting and API paths are preserved. Safety boundary
and metadata permissions remain accurate. No private data or credentials enter
the candidate.

## Required owner manual gate

1. Preserve the installed main build and export a local backup of trader/Ledger
   data before installing the PR's exact-head raw candidate in TornPDA.
2. Item Market -> Traders -> Price Check: first tap shows Census; check counts,
   including hidden/avoided/unsupported and fresh/stale states. Close/reopen
   repeatedly, return to the book, switch Tools/display mode and rerender. No
   delayed reopen, duplicate dialog, capture, network or navigation merely on open.
3. Start a capture only by explicit Start; verify the existing stale/all choice,
   cancel and retry behavior with owner-controlled supported price pages.
4. Drag the expanded header with a finger. Confirm body scrolling, inputs and
   buttons work; a stationary tap and collapse control do not start a drag.
5. Collapse/expand and move the launcher: each position remains independent.
   Reload, rotate, resize/zoom and verify the header can be reached. Activate
   Reset panel position (including keyboard on desktop); only expanded position
   returns to default. Existing launcher and trader/Ledger data remain unchanged.
6. Repeat a desktop mouse/resize smoke in Tampermonkey or Violentmonkey.

Risks/limits: touch event delivery, viewport/safe-area behavior and page scaling
are fixture-tested; actual TornPDA and desktop browser behavior remain unproven.
Blocked storage falls back safely for the current session; it cannot guarantee
persistence or deletion across reload. This work has not been merged/released.

## Rollback

Reinstall IMM `0.19.40` from the pinned baseline:

https://raw.githubusercontent.com/KingAeon/TornScripture/d4eeac67bdfe7b8e11793cf857cd8f504c93e9b0/TornScripture-Item-Market-Margin.user.js

The older build ignores the separate expanded-position preference. No trader or
Ledger migration/restore is needed; keep the backup until the manual gate passes.
Do not merge, release or change main without a separate owner decision.
