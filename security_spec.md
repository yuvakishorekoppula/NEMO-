# NEMO Firestore Security Specification

## Data Invariants
1. Every document under `/users/{userId}` and its subcollections belongs exclusively to `userId == request.auth.uid` with a verified email (`request.auth.token.email_verified == true`).
2. Every subcollection document (`incomes`, `expenses`, `budgets`, `goals`, `conversations`, `messages`, `notifications`) requires the parent `/users/{userId}` document to exist (Master Gate via `exists(...)` on writes).
3. All document IDs (`userId`, `incomeId`, `expenseId`, `budgetId`, `goalId`, `threadId`, `messageId`, `notifId`) must match `^[a-zA-Z0-9_-]+$` and be <= 128 chars.
4. `createdAt` is always server-validated (`== request.time`) and immutable on update; `updatedAt` is server-validated (`== request.time`) on every create and update.
5. All strings enforce strict `.size()` limits; arrays (`completedSections`) are bounded and allowlisted via `.hasOnly(...)`; numeric financial amounts enforce positive or non-negative bounds.
6. Updates strictly enumerate allowed fields using `incoming().diff(existing()).affectedKeys().hasOnly(...)` inside action-scoped branches.

## Dirty Dozen Adversarial Payloads
1. Unauthenticated read/write to `/users/uid1`.
2. Authenticated user `uid2` reading `/users/uid1/expenses/exp1` (cross-tenant IDOR).
3. Authenticated user `uid1` with `email_verified: false` attempting write.
4. Shadow field injection (`isAdmin: true`) on `/users/uid1` create or update.
5. Client-forged `createdAt` timestamp not equal to `request.time`.
6. Mutating `createdAt` or `userId` on `/users/uid1/expenses/exp1` update.
7. Oversized `description` (> 160 chars) or `content` (> 4000 chars) denial-of-wallet string.
8. Negative `amount: -50` on `incomes` or `expenses` create.
9. Invalid ID path variable (`../../admin`) on document create.
10. Unlisted/unknown array element in `completedSections: ['hack']`.
11. Orphaned message creation under `/users/uid1/conversations/missingThread/messages/m1` where parent thread does not exist.
12. Blanket `list` query by `uid2` on `/users/uid1/conversations` without matching `userId`.
