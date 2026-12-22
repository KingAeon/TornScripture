# IMM Phase 1 · Incomplete trade pricing

**Draft for review.** This candidate starts from main at `da65f019659bb9c5e267a9ed809603d5bd50b3f3` (IMM 0.19.41). It keeps the published metadata for testing. Choose and verify the release version separately before merging. The PR identifies the exact candidate commit.

## Scope

A $10,000 offer for two item types was compared with a $990 target for the only recognized type. The manifest reported a +$9,010 difference. Trade Exit Audit could assign all the cash to that type and declare a winner. The profit preview could also treat the single matched line as the whole sale.

The trade scanner now keeps unknown types in its coverage count, including grouped mobile rows and catalog entries with no market price. It reports known subtotals, withholds the full difference and percentage, and suspends exit recommendations while any line remains unpriced. That also keeps a partial percentage out of the default trader note. An empty manifest retains its own state. Item Market and overseas scans only report a catalog mismatch after a populated catalog was searched.

The two cash fields remain independent. Missing cash stays unknown. If the other side also offers detected items, the panel can still show the cash difference, but IMM has no supported cash-only sale proceeds to pass to the ledger. A zero-dollar offer cannot create a live unit quote. Past trade logs and completed trades no longer supply fresh exit recommendations. A log URL still cannot establish completion.

The preview uses previously recorded values when available. For an incomplete transaction it skips projected profit. The release’s FIFO planner, sale writers, confirmation controls, completion rules, API recovery, and storage formats remain unchanged. There are no new network requests, permissions, timers, listeners, observers or persistent keys.

## Field-test correction

Chrome testing of the first draft (`fda6997d`) found two misleading messages. An open trade displayed three explicit empty rows opposite three blank placeholders. The scanner saw one readable offer column and asked for diagnostics. Separately, three historical receipts with unpriced items prompted the user to price them for a live comparison.

The revised draft shows “🟡 Trade open — Neither party has added an offer yet.” when the active editor and both native columns support it. It distinguishes one offer from two without naming a party based on a placeholder. The visual state never supplies a cash value, trade ID or participant to the Ledger. Conflicting edit links, missing columns and unrecognized layouts keep the existing fallback. Property-only offers without clear item or cash data may continue to use that fallback.

Past receipts take precedence over unpriced-item advice. The history label alone cannot establish completion. An explicit expiry alert in the trade area can show “Trade expired” when no active editor is visible. A countdown, missing offer or old notification is insufficient. The expiry alert wording and layout still need confirmation on Torn.

## Automated checks

The complete 213-file baseline matched Git tree `c3cf08587ed5e1ab60f2fa84b34e0efbc7ae2f9b`. Node v24.24.0 ran the following checks.

| Command | Result |
| --- | --- |
| `node --check TornScripture-Item-Market-Margin.user.js` | Passed |
| `node --test tests/*.test.js` before the patch | 472/472 passed |
| `node --test tests/*.test.js` on the first draft | 492/492 passed |
| `node --test tests/imm-trade-pricing.test.js` | 26/26 passed |
| `node --test tests/imm-trade-pricing.test.js tests/imm-api-trade-recovery.test.js` | 259/259 passed |
| `node --test tests/*.test.js` with the correction | 498/498 passed |
| `git diff --cached --check` | Passed |

The original 20 fixtures produced 16 failures and four passing controls on the public baseline with only the test-mode `scanPage` export added. The expanded 26 fixtures produced five failures and 21 passes on the first draft. These cases exercise the userscript in an isolated Node VM with synthetic page elements and memory-only storage. They do not certify real device behavior.

## Manual checks before release

Use the exact PR head in an isolated test profile with the production copy disabled. Keep a backup of local Ledger and trader data. Repeat on TornPDA and desktop. No trade submission or purchase is needed.

1. Open Most Popular with an empty test catalog. Check the detected tile count and one sync hint. There should be no name-mismatch warning. Leave the production catalog alone.
2. View an item trade with an unpriced type. Check the priced count, known subtotals and observed cash. Verify there is no full difference, payout percentage, winner, removal suggestion or projected profit. Rescan and reload. No lots or sales should change.
3. View a fully priced single-type offer with both cash fields known. Verify per-unit rounding, target and difference. In a group with two priced types, verify that the whole offer is never attributed to just one type.
4. View a trade with items on both sides. Verify the mixed-offer notice and unavailable sale estimate. Open a historical log and check for the absence of live recommendations. Reopen it and check for duplicate records.
5. Open an existing empty trade through View. Confirm the empty-trade message without a side-detection error, projected profit or record button. Check one- and two-sided offers when available. Confirm the panel updates on rescan. Avoid reloading a trade initiation link.
6. Check an unpriced receipt for the history notice with live comparisons off. Check an explicitly expired trade for the expiry notice, then return to a different open trade. The expired state should clear. No sale should be created.
7. Compare Ledger Integrity, lots and sale counts with the starting snapshot. Check that touch controls, the companion report and the panel position still work.

## Limits and rollback

- This change can only account for rows Torn exposes and IMM recognizes. It does not rebuild the market parser, velocity calculation or drag handler.
- A separate baseline issue surfaced in the tests. During a normal page scan the pending-sale writer checks the page type before the scanner assigns it. The direct writer accepts a complete trade, but the scan can skip saving the snapshot. This patch leaves that sequence unchanged. Review it separately with identity, stale snapshot, completion, duplicate and FIFO checks before enabling any extra writes.
- The divergent Black Ledger draft #139 also edits the audit function. Preserve its historical-price restrictions during any later reconciliation.
- To roll back the test, disable this copy and re-enable the [pinned 0.19.41 build](https://raw.githubusercontent.com/KingAeon/TornScripture/da65f019659bb9c5e267a9ed809603d5bd50b3f3/TornScripture-Item-Market-Margin.user.js). No schema migration or storage reset is needed. Do not run two copies at once.
