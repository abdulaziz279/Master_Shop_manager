# LedgerShop Security Specification

## 1. Data Invariants
1. A user account document `/users/{userId}` can only be read, created, updated, or deleted by the owning authenticated verified user (`request.auth.uid == userId`).
2. A store `/stores/{storeId}` belongs to an `ownerId` matching the creating user's `request.auth.uid`, and `ownerId` is immutable.
3. Sub-collections (`cashiers`, `products`, `sales`, `dailyCloses`, `messages`, `notifications`) are strictly gated on store membership (`/stores/{storeId}/members/{request.auth.uid}`) or store ownership (`ownerId == request.auth.uid`).
4. `/syncKeys/{syncKeyId}` prohibits `list` operations so sync keys cannot be enumerated or scraped. Only exact-key `get` is permitted for verified signed-in users.
5. Every `create` and `update` enforces `isValid[Entity](incoming())`, strict `hasAll`/`hasOnly` keys on create, `affectedKeys().hasOnly(...)` on update, string `.size()` bounds, regex IDs, and server-side timestamp integrity (`request.time`).
6. Self-escalation is blocked on `/stores/{storeId}/members/{memberUid}`: a non-owner joining via sync key can only register as `role: 'cashier'` with a matching `syncKey`.
7. Completed sales (`/stores/{storeId}/sales/{saleId}`) and daily close archives (`/stores/{storeId}/dailyCloses/{dateKey}`) are immutable audit records (only the store owner can delete them during a wipe/delete store action).

## 2. Dirty Dozen Malicious Payloads (All Must Yield `PERMISSION_DENIED`)
1. Reading `/users/other-uid` from a different user account.
2. Creating `/users/my-uid` with a spoofed `uid: "victim-uid"` or extra shadow field `isAdmin: true`.
3. Listing `/syncKeys` to scrape all store sync keys.
4. Joining `/stores/storeA/members/my-uid` with `role: "owner"` when caller is not the store owner.
5. Joining `/stores/storeA/members/my-uid` with a wrong `syncKey: "SYNC-WRONG"`.
6. Creating a product `/stores/storeA/products/p1` with a 2KB poisoned `name` or negative `price`.
7. Creating a product with a spoofed `ownerId` or client-forged `createdAt` timestamp.
8. Updating a store's `ownerId` field to hijack store ownership.
9. Sending a chat message `/stores/storeA/messages/m1` with `senderUid` set to another user's UID.
10. Sending a chat message with an invalid `channel: "admin_override"` or `text` > 800 chars.
11. Listing `/stores/storeA/sales` by an authenticated user who is NOT a member or owner of `storeA`.
12. Deleting `/stores/storeA` or `/stores/storeA/products/p1` as a non-owner cashier member.
