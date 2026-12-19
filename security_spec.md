# TallyPrime Cloud Security Specification

## 1. Data Invariants
1. Every `Company` has an immutable `ownerId` matching the creating verified user (`request.auth.uid`).
2. Every `Ledger`, `StockItem`, and `Voucher` under `/companies/{companyId}/...` belongs to an existing parent `Company` owned by `request.auth.uid`.
3. Every `UserProfile` at `/users/{userId}` is readable and writable solely by that verified user (`request.auth.uid == userId`), and `list` queries on `/users` are strictly denied.
4. All string fields enforce explicit `.size()` boundaries; all document IDs match `^[a-zA-Z0-9_\-]+$` (1..128 chars).
5. All `createdAt` and `updatedAt` timestamps are strictly validated against `request.time`, and `createdAt`, `ownerId`, `companyId` are immutable on updates.
6. Voucher `entries` (2..30) and `inventoryLines` (0..30) are strictly bounded arrays with first-element structural validation.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated read/write**: Read `/companies/comp1` with `auth == null`.
2. **Unverified email write**: Create `/companies/comp1` with `email_verified: false`.
3. **Identity spoofing**: Create `/companies/comp1` with `ownerId: "victim_uid"` while signed in as `"attacker_uid"`.
4. **Shadow field injection**: Create `/companies/comp1` with extra ghost field `isAdmin: true`.
5. **Cross-tenant ledger read**: Read `/companies/victim_comp/ledgers/l1` as `"attacker_uid"`.
6. **Orphaned voucher write**: Create `/companies/nonexistent_comp/vouchers/v1`.
7. **ID poisoning**: Create `/companies/../../bad_id` or 500-char ID.
8. **Client timestamp forgery**: Create `/companies/comp1` with `createdAt` in the past instead of `request.time`.
9. **Immutable ownerId hijack**: Update `/companies/comp1` changing `ownerId`.
10. **PII blanket list**: List `/users` collection while signed in.
11. **Unbounded array / invalid entry injection**: Create voucher with `entries: []` or `entries.size() > 30` or invalid entry type.
12. **Value poisoning on update**: Update `/companies/comp1` with `name` of 500 chars or wrong type (number).
