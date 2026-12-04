# KH Shop Zone — Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. **Strict Admin Authorization**: Only verified Google accounts with `email == 'khshopzone@gmail.com'` or `email == 'hossenmdkamalhossen499@gmail.com'` (`email_verified == true`) may modify modular `storeConfig` docs (`settings`, `categories`, `policies`, `payments`, or legacy `main`), `products`, `orders` (read/update/delete), or `orderSummaries`/`parcelStats` updates/deletes.
2. **Public Catalog vs Private PII Isolation**: Modular `storeConfig/*` documents and `products` contain zero PII and are publicly readable via explicit `get`/filtered `list`. Customer PII (`customerName`, `customerPhone`, `customerAddress`, `senderNumber`, `paymentScreenshot`) is isolated inside `orders/{orderId}` which blocks all non-admin reads (`get` and `list`).
3. **Atomic Split Creation**: Every customer checkout `create` on `orders/{orderId}` must atomically create its non-PII counterpart `orderSummaries/{orderId}` (`existsAfter`), preventing orphaned order records.
4. **Order Integrity on Create**: Visitors can only create orders with `status == 'Pending'` and `serverCreatedAt == request.time`. They cannot backdate timestamps, inject arbitrary status values, or overwrite existing orders.
5. **Transaction ID Uniqueness**: Online payments record their normalized `trxId` in `usedTrxIds/{trxId}` (no `update` allowed), preventing concurrent or duplicate TrxID reuse.
6. **Non-PII Parcel Tracking**: Customer parcel/return lookup uses SHA-256 phone hashes in `parcelStats/{phoneHash}` and Order ID lookups in `orderSummaries/{orderId}` with zero blanket `list` queries.

## 2. Dirty Dozen Payloads (Expected: `PERMISSION_DENIED`)
1. Unauthenticated `get` or `list` on `/orders` or `/orders/KH-1001` (PII leakage attempt).
2. Signed-in non-admin Gmail (`attacker@gmail.com`) attempting `create`/`update` on `/storeConfig/main` or `/storeConfig/settings`.
3. Signed-in admin email with `email_verified: false` spoofing token attempting write on `/products/p1`.
4. Unauthenticated user attempting `delete` on `/products/prod-watch-01`.
5. Customer checkout creating `/orders/KH-FAKE1` with `status: 'Confirmed'` or `'Delivered'` (state shortcutting).
6. Customer checkout creating `/orders/KH-FAKE2` with a client-forged `serverCreatedAt` timestamp instead of `request.time`.
7. Customer checkout creating `/orders/KH-FAKE3` with an extra shadow field `isVerified: true` (Ghost Field attack).
8. Customer checkout creating `/orders/KH-FAKE4` without matching atomic `/orderSummaries/KH-FAKE4` (Sync bypass).
9. Visitor attempting `create` on `/orders/` with oversized doc ID > 128 chars or invalid regex characters (`../admin`).
10. Visitor attempting `update` on `/parcelStats/{phoneHash}` inflating `deliveredCount` or decrementing `totalOrders`.
11. Visitor attempting `update` on `/usedTrxIds/9A7B2K1L4P` to overwrite a previously used transaction ID.
12. Visitor attempting `list` on `/orderSummaries`, `/parcelStats`, or `/storeConfig` to scrape documents.
