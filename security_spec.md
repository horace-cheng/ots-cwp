# Security Specification

## Data Invariants
1. A **User** document can only be created or modified by the user themselves.
2. A **Post** must have a valid `authorId` matching the authenticated user.
3. A **Post** can only be modified or deleted by its author.
4. A **Comment** must be associated with a valid `postId` and its `authorId` must match the authenticated user.
5. A **Like** can only be created by an authenticated user and must correctly reference the `userId`.
6. Terminal state locks: Once a post is "published" (default state for now), its `authorId` and `createdAt` are immutable.

## The Dirty Dozen Payloads

1. **Identity Spoofing (Post)**: Attempt to create a post with a different `authorId`.
2. **Identity Spoofing (User)**: Attempt to update another user's profile.
3. **Ghost Field (User)**: Attempt to add a `role: 'admin'` field to a user profile.
4. **Invalid Type (Post)**: Attempt to set `likes` to a string instead of an integer.
5. **Orphaned Comment**: Attempt to create a comment for a non-existent post.
6. **Resource Exhaustion**: Attempt to write a 2MB string into `bio`.
7. **Bypassing Verification**: Attempt to write as a user with an unverified email (if `email_verified` is strictly required).
8. **Immutability Breach**: Attempt to change the `authorId` of an existing post.
9. **State Shortcut**: Attempt to update `updatedAt` with a client-provided timestamp instead of `request.time`.
10. **Shadow Like**: Attempt to like a post on behalf of another user.
11. **Malicious ID**: Attempt to create a post with a document ID containing path traversal characters.
12. **PII Leak**: Attempt to list all users' private emails.

## Test Runner
(A `firestore.rules.test.ts` would be implemented here in a full TDD environment).
