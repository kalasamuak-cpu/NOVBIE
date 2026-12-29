# NOVBIE 2.0 Security Specification (Phase 0)

## Data Invariants
1. Public user profiles (`/users/{userId}`) must never store PII (`email`, `phone`). Email is strictly isolated in `/users/{userId}/private/info`.
2. Usernames (`/usernames/{username}`) are globally unique lowercase identifiers matching `^[a-z0-9._]{3,24}$` and can only be claimed/released by the owning `request.auth.uid`.
3. Friend requests (`/friendRequests/{requestId}`) can only be read by `fromUid` or `toUid`, created only when `fromUid == request.auth.uid` and `toUid != fromUid` and not blocked by recipient, and accepted/declined only by `toUid`.
4. Friends (`/users/{userId}/friends/{friendUid}`) can only be read by `userId`, and only created when a matching accepted friend request exists between `userId` and `friendUid`.
5. Conversations (`/conversations/{convId}`) and their subcollections (`/messages`, `/typing`) are strictly accessible only to UIDs present in `participantIds` (bounded `<= 50`), and direct conversations enforce block checks on message creation.
6. Messages (`/conversations/{convId}/messages/{msgId}`) require `senderId == request.auth.uid` on create; only the original sender can edit/delete message text, while participants can update `readBy`, `starredBy`, or `reactions`.
7. Notifications (`/notifications/{notifId}`) are readable/updatable/deletable only by `resource.data.userId == request.auth.uid`.
8. Calls (`/calls/{callId}`) and ICE candidate subcollections are strictly restricted to `callerId` and `calleeId`.

## Dirty Dozen Adversarial Payloads
1. Unauthenticated read of `/users/u1/private/info` -> PERMISSION_DENIED.
2. Authenticated user `u2` reading `/users/u1/private/info` -> PERMISSION_DENIED.
3. User `u1` creating `/users/u1` with `uid: "u2"` (Identity Spoofing) -> PERMISSION_DENIED.
4. User `u1` updating `/usernames/taken_name` already owned by `u2` -> PERMISSION_DENIED.
5. User `u1` injecting a 1KB junk string into a document ID -> PERMISSION_DENIED (`isValidId`).
6. User `u1` adding a shadow field `isAdmin: true` on `/users/u1` -> PERMISSION_DENIED (`hasOnly`).
7. User `u1` sending a friend request with `status: "accepted"` directly -> PERMISSION_DENIED.
8. User `u1` accepting their own outgoing friend request -> PERMISSION_DENIED.
9. Blocked user `u2` sending a message in a direct conversation with `u1` -> PERMISSION_DENIED.
10. Non-participant `u3` listing or reading `/conversations/c1/messages` -> PERMISSION_DENIED.
11. Participant `u2` editing `text` of a message sent by `u1` -> PERMISSION_DENIED.
12. User `u2` reading or listing `/notifications` belonging to `u1` -> PERMISSION_DENIED.
