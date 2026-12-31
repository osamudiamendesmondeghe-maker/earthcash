# Earth Cash Firestore Security Specification

## Data Invariants
1. Every document under `/accounts/{userId}` and its subcollections (`orders`, `webhooks`) belongs exclusively to `request.auth.uid == userId`.
2. Switching `activeEnvironment` (`sandbox` | `live`) uses a dedicated action branch allowing only `['activeEnvironment', 'updatedAt']`, mathematically preventing balance mutation during environment switches.
3. Terminal order statuses (`settled`, `failed`, `cancelled`) are locked against further client edits.
4. All timestamps (`createdAt`, `updatedAt`) must equal `request.time`.
5. No email, balance, or order data is readable by any other signed-in or unauthenticated user.
6. All string fields enforce explicit `.size()` boundaries and IDs match `^[a-zA-Z0-9_\-]+$`.
