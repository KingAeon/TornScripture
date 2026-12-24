# IMM Phase 1 · Incomplete trade pricing

**Draft for review.** This candidate starts from main at `da65f019659bb9c5e267a9ed809603d5bd50b3f3` (IMM 0.19.41). It keeps the published metadata for testing. Choose and verify the release version separately before merging. The PR identifies the exact candidate commit.

## Scope

A $10,000 offer for two item types was compared with a $990 target for the only recognized type. The manifest reported a +$9,010 difference. Trade Exit Audit could assign all the cash to that type and declare a winner. The profit preview could also treat the single matched line as the whole sale.

The trade scanner now keeps unknown types in its coverage count, including grouped mobile rows and catalog entries with no market price. It reports known subtotals, withholds the full difference and percentage, and suspends exit recommendations while any line remains unpriced. That also keeps a partial percentage out of the default trader note. An empty manifest retains its own state. Item Market and overseas scans only report a catalog mismatch after a populated catalog was searched.

The two cash fields remain independent. Missing cash stays unknown. If the other side also offers detected items, the panel can still show the cash difference, but IMM has no supported cash-only sale proceeds to pass to the ledger. A zero-dollar offer cannot create a live unit quote. Past trade logs and completed trades no longer supply fresh exit recommendations. A log URL still cannot establish completion.

The preview uses previously recorded values when available. For an incomplete transaction it skips projected profit. Phase 1C also checks completion before a live sale can reach the FIFO planner for recording. The existing FIFO allocation algorithm, API recovery transaction and storage formats are unchanged.

## Field-test correction

Chrome testing of the first draft (`fda6997d`) found two misleading messages. An open trade displayed three explicit empty rows opposite three blank placeholders. The scanner saw one readable offer column and asked for diagnostics. Separately, three historical receipts with unpriced items prompted the user to price them for a live comparison.

The revised draft shows “🟡 Trade open — Neither party has added an offer yet.” when the active editor and both native columns support it. It distinguishes one offer from two without naming a party based on a placeholder. The visual state never supplies a cash value, trade ID or participant to the Ledger. Conflicting edit links, missing columns and unrecognized layouts keep the existing fallback. Property-only offers without clear item or cash data may continue to use that fallback.

Past receipts take precedence over unpriced-item advice. The history label alone cannot establish completion. An explicit expiry alert in the trade area can show “Trade expired” when no active editor is visible. A countdown, missing offer or old notification is insufficient. The exact definitive expiry alert still needs confirmation on Torn.

## Phase 1C · Trade status and ledger protection

In the Phase 1B Chrome check, two old editor tabs retained their Add links and unchanged countdowns. Rescanning still showed open trades. Fresh View links reported possible expiration. The trade list showed no current trades. These observations establish a stale page and unavailable trades. Only a definitive Torn notice can establish expiration.

A separate in-memory test on `dfa48a7e` used 10 items costing $75 each. With one offer and no money, the panel showed a $750 loss and the manual writer consumed all 10 units if invoked. A $990 offer could also be recorded before completion. Scanning those offers alone left lots untouched.

| Evidence | Expected behavior |
| --- | --- |
| Unchanged countdown for a matching editor | Honor the earliest observed deadline for the current ID in this tab. At that point, show “Trade status may be out of date. Check Trades.” Hide live verdicts and sale actions. |
| No reliable countdown | Do not invent a deadline. Independent completion checks still apply. |
| Torn reports no trade found and possible expiration | Show “Trade unavailable. It may have expired.” |
| Empty trade index | Show “No active trades.” An unfamiliar layout still gets diagnostics. |
| Open, one-sided or historical offer | No live sale recording. A supported positive offer can show estimated profit. An unpaid offer shows no projected loss. |
| Final trade notice | Recheck the notice and current ID before recording. Require positive proceeds, complete pricing and full tracked quantities. Preserve deduplication and recorded profit. |

The editor countdown reuses the existing scheduled scan and visibility rescan. It adds no polling, gameplay actions, reloads, network endpoints, listeners, observers, storage keys or schema changes. Closing the tab loses the deadline. The warning can be early or late because Torn displays rounded minutes, a tab may sleep, or IMM may first observe an already old page.

An active editor, a log URL and completion words embedded in other page text cannot authorize a sale. A pending snapshot must have the same unambiguous ID as the current trade. Missing lots require review before recording. The independently confirmed missed-sale and API recovery paths remain available. A final message in an unfamiliar layout may require recovery instead of automatic recording.

## Phase 1D · Current trades and pending sales

The current-trades index can contain two visible lists for one trade. With no editor open, a visible native Torn View link inside a current list now gives “Open a trade to inspect its offers.” Duplicate rows and multiple IDs do not select a partner, count trades or establish a sale. An empty index keeps its own message. A page with no usable evidence keeps its diagnostic.

The pending-sale writer checks the page type before a normal scan assigns it. A valid offer can therefore go unsaved. In an isolated replay, a seller offered 10 units at a cost of $75 each. The buyer offered $990 and withdrew the payment. A same-ID completion message then arrived without item rows.

| Simulated path | Sales created | Units left |
| --- | --- | --- |
| Existing scan order, no saved offer | 0 | 10 |
| Invoking the writer after each scan | 1 at the withdrawn $990 | 0 |

The second path kept an obsolete offer when the payment disappeared. A matching trade ID proves which trade finished. It cannot establish the final contents. Keep the existing write order. Do not enable more snapshot writes without independent evidence of the final terms, invalidation on changes and duplicate protection. A missed sale may still need reviewed recovery. No real inventory was used.

## Phase 1D · Manual Priced Trade safeguards

Manual arming remains in place. A recent selection previously verified two anonymous pickers with different trade IDs. A matching saved name could also override a contradictory live player ID. This change limits a manual selection to one verified trade. Automatic trader recognition and multi-trade switching remain separate design work.

| Evidence | Expected behavior |
| --- | --- |
| Name alone, unrelated page link or a conflicting player ID | Keep ordinary valuation available. Do not attribute a saved price list to the current trader. A direct View may lack a profile link. |
| Manually selected trader and open editor | Require the original Trader Book entry and an unambiguous numeric player ID. All visible Add links must agree on the trade and belong to one side. Verify the opposite heading against a profile in that heading or the scoped initiation notice. |
| Item selection with hidden partner | The current picker scan, native Add URL and verified trade ID must match. An older scan, rearming, a changed or ambiguous book entry or another trade cannot supply prices. |
| Expiration, completion, a stale or unavailable view | Stop using the matching selection. A different trade cannot inherit its prices. No badge or MAX control should remain on the wrong trade. |

The existing tab session gains two optional fields, `verifiedTradeId` and `verifiedUntil`. Older sessions begin unverified. Picker verification ends at the earliest of the original 15-minute handoff limit, the selection's expiry or the observed editor deadline. The existing scanner handles the deadline. The route listeners clear old annotations before rescanning. The picker ID stays separate from the ledger trade ID. No new storage key, persistent schema migration, listener, observer, network call or gameplay action is required. Manual Trader Book editing and the companion script are outside this change.

## Automated checks

The complete 213-file baseline matched Git tree `c3cf08587ed5e1ab60f2fa84b34e0efbc7ae2f9b`. Node v24.24.0 ran the following checks.

| Command | Result |
| --- | --- |
| `node --check TornScripture-Item-Market-Margin.user.js` | Passed |
| `node --test tests/*.test.js` before the patch | 472/472 passed |
| `node --test tests/*.test.js` on the first draft | 492/492 passed |
| `node --test tests/*.test.js` before Phase 1C | 498/498 passed |
| `node --test tests/*.test.js` on Phase 1C | 511/511 passed |
| `node --test tests/*.test.js` on Phase 1D, list and snapshot control | 514/514 passed |
| `node --test tests/imm-trade-pricing.test.js` on Phase 1D | 52/52 passed |
| `node --test tests/imm-trade-pricing.test.js tests/imm-api-trade-recovery.test.js` on Phase 1D | 285/285 passed |
| `node --test tests/*.test.js` on Phase 1D | 524/524 passed |
| `git diff --cached --check` | Passed |

The original 20 fixtures produced 16 failures and four passing controls on the public baseline with only the test-mode `scanPage` export added. The expanded 26 fixtures produced five failures and 21 passes on the first draft. Against the unmodified Phase 1B userscript, 12 of the 13 added checks failed. The independent missed-sale control passed. These cases exercise the userscript in an isolated Node VM with synthetic page elements and memory-only storage. They do not certify real device behavior.

With only test exports added to Phase 1C, 12 of the 13 Phase 1D additions failed. The existing scan order correctly skipped the unconfirmed snapshot. The new cases exercise the index, editor, picker and rendered badge with a native checkbox stand-in, including rescans, route switches, player ID conflicts and termination. The 23 protected functions compared with Phase 1C include the sale writer, snapshot writer, FIFO planner, API recovery transaction, badge renderer and MAX controls. Their bodies are unchanged.

## Manual checks before release

Use the exact PR head in an isolated test profile with the production copy disabled. Keep a backup of local Ledger and trader data. Repeat on TornPDA and desktop. No trade submission or purchase is needed.

1. Open Most Popular with an empty test catalog. Check the detected tile count and one sync hint. There should be no name-mismatch warning. Leave the production catalog alone.
2. View an item trade with an unpriced type. Check the priced count, known subtotals and observed cash. Verify there is no full difference, payout percentage, winner, removal suggestion or projected profit. Rescan and reload. No lots or sales should change.
3. View a fully priced single-type offer with both cash fields known. Verify per-unit rounding, target and difference. In a group with two priced types, verify that the whole offer is never attributed to just one type.
4. View a trade with items on both sides. Verify the mixed-offer notice and unavailable sale estimate. Open a historical log and check for the absence of live recommendations. Reopen it and check for duplicate records.
5. Open an existing empty trade through View. Confirm the empty-trade message without a side-detection error, projected profit or record button. Check one- and two-sided offers when available. Confirm the panel updates on rescan. Avoid reloading a trade initiation link.
6. Check an unpriced receipt for the history notice with live comparisons off. Check an explicitly expired trade for the expiry notice, then return to a different open trade. The expired state should clear. No sale should be created.
7. Keep a View tab open across its displayed deadline. Check the warning on return and after Scan page. Reopen the same ID from Trades if available. Check the possible-expiration wording and the empty index. A different active trade must not inherit that warning.
8. In an isolated profile with matching lots, compare an open item offer with no money and a priced offer with positive cash. Neither can show a Record completed sale action. Only the latter can show an estimated profit. Keep testing read-only. Check actual completion and retry with fixtures or an independently available confirmed example.
9. Check a populated Trades list, its empty state and a single View. The list should give navigation guidance with no preview, false error or sale action.
10. In a controlled test with a consenting partner, arm a known trader. Confirm the native profile and editor ID agree. Check item selection, scroll, rescan and return. Look for one badge per item with the expected saved price. Check that a direct View with no proof withholds saved prices. Leave native quantities and checkboxes untouched.
11. Switch to a second trade with a different price for the same item, then return. Test same-tab and separate-tab navigation, an unknown partner and a replacement trade with the original partner. Verify no price or MAX button leaks across IDs. The second trader still needs manual arming. Check that reopening the first picker cannot extend the original 15-minute limit. A wrong price at any point blocks release.
12. Compare Ledger Integrity, lots and sale counts with the starting snapshot. Check that touch controls, the companion report and the panel position still work.

## Limits and rollback

- This change can only account for rows Torn exposes and IMM recognizes. It does not rebuild the market parser, velocity calculation or drag handler.
- The divergent Black Ledger draft #139 also edits the audit function. Preserve its historical-price restrictions during any later reconciliation.
- To roll back the test, disable this copy and re-enable the [pinned 0.19.41 build](https://raw.githubusercontent.com/KingAeon/TornScripture/da65f019659bb9c5e267a9ed809603d5bd50b3f3/TornScripture-Item-Market-Margin.user.js). No schema migration or storage reset is needed. Do not run two copies at once.
