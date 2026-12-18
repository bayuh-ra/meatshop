# Requesting stock from a location (label only) — design

Approved by Hannah, 2026-12-18.

## Why

Locations (`branches.type = 'storage'`, e.g. "Inventory" LOC-1) hold stock in real life, but nobody there uses the app
and the system records no stock for them. Today a request to a location waits for someone at the location to press
**Send it**, which never happens (and would fail: the location has no stock on record). Branches need to ask the location
on paper and record what arrives.

## Approaches

- **A. Location is a label (chosen).** Request, print a paper form, receive what arrived with its own amounts and expiry
  dates. Stock is added to the branch only; the location's stock is never touched. Works with nobody at the location.
  Cost: the system never knows what is left at the location.
- B. Location keeps its own stock. Receive would move stock out of the location. Needs every delivery into the location
  recorded first, which nobody does; every receive would fail. Rejected for now.

## Design

Applies only when the sending side (`fromBranch`) is a location. Branch ↔ branch transfers are unchanged.

1. **Request** — same Request stock form. Status `requested`. The requesting branch sees **Print request form**,
   **Receive** and **Cancel request** (instead of the location's Send it / Decline, which nobody can press).
2. **Print request form** — A4 page printed from the browser: shop name, "Stock request", transfer number, date, from
   (location), to (branch), requested by, note; a table of product, code, amount requested, and blank columns "Amount
   sent" and "Expiry" for the location to write in; signature lines Prepared by / Released by / Received by.
3. **Receive** — one screen listing the requested products, amount prefilled with the request. Staff enter the amount that
   arrived (0 = not sent), an expiry date for each product sent, and an optional lot code. Save → status `received`:
   - each product sent becomes a new batch at the branch (movement `transfer_in`, linked to the transfer, no unit cost);
   - nothing is taken from the location;
   - at least one product must arrive (all 0 → use Cancel request instead).
4. **Cancel request** — by the requesting branch while `requested`; status `cancelled`, nothing moves.
5. **History** — each line shows "10 kg requested · 9.6 kg received".

## Decisions (Hannah's or confirmed by her)

- Location is a label (Hannah).
- Send stock lists locations, marked "(location)" (added Dec 18, option A). Stock leaves the branch at once, earliest expiry first, and the transfer is marked received straight away (no one receives it in the app; received_by stays empty). The location's stock is not tracked. After sending, the app opens a printable A4 delivery form (amount sent, expiry dates, blank "Amount received", signatures); history rows show Sent → At location and a Print delivery form link.
- Who: staff of the requesting branch with Inventory → Update (own branch only), and Admins.
- No migration: what arrived is saved in the existing `stock_transfer_lines.batches` JSON (`[{ quantity, expiryDate,
  batchCode? }]`); `quantity` keeps the amount requested.

## Left to the builder

- Exact print layout and wording beyond the items above; follows the app's tokens (no hex), printable in black and white.
- Expiry date rules match Receive delivery (required, not before the received day).
