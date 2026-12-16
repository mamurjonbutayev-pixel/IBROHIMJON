# Firestore Security Specification — SMART SCHOOL TIMETABLE

## 1. Data Invariants
1. **Master Gate Membership**: Every subcollection under `/schools/{schoolDocId}` (`classes`, `subjects`, `rooms`, `teachers`, `loads`, `timetableEntries`, `timetableMeta`) requires the caller to be a verified authenticated user (`email_verified == true`) who is either a platform administrator (`isAdmin()`) or has an active membership document at `/schools/{schoolDocId}/members/{request.auth.uid}` (or owns the parent school document).
2. **PII Isolation**: `/users/{userId}` and `/invites/{inviteId}` contain user emails. Blanket `list` is forbidden; reads are restricted to `isOwner(userId)` (or matching verified invite email) and `isAdmin()`.
3. **Anti-Privilege-Escalation**: Non-admin users cannot create `/admins/{userId}`, cannot create `/users/{userId}` with `role: 'admin'` unless verified against a matching `/invites/{inviteId}` document whose `email == request.auth.token.email`, and cannot modify `role`, `uid`, `schoolDocId`, or `createdAt` on `/users/{userId}` updates.
4. **Strict Keys & No Ghost Fields**: Every `create` checks `data.keys().hasAll(...) && data.keys().hasOnly(...)` and every `update` uses `affectedKeys().hasOnly(...)` wrapped inside `isValid[Entity](incoming())`.
5. **Path Variable & Length Hardening**: All document IDs (`userId`, `inviteId`, `schoolDocId`, `classId`, `subjectId`, `roomId`, `teacherId`, `loadId`, `entryId`, `metaId`) must match `^[a-zA-Z0-9_\\-]+$` and `.size() <= 128`. All strings enforce exact `maxLength` bounds matching `firebase-blueprint.json`.
6. **Temporal Integrity & Immutability**: `createdAt == request.time` on create; `createdAt == existing().createdAt` and `updatedAt == request.time` on update; `schoolDocId`, `schoolId`, and `ownerId`/`uid` remain immutable after creation.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unverified Email Write**: Authenticated user with `email_verified: false` attempts to create `/schools/school_1/classes/100`. Must return `PERMISSION_DENIED`.
2. **Self-Assigned Admin Role**: Non-admin user attempts to create `/users/{uid}` with `role: "admin"` and no valid invite. Must return `PERMISSION_DENIED`.
3. **Ghost Field ("Shadow Update")**: School member updates `/schools/school_1/classes/100` including an extra shadow field `isVerified: true`. Must return `PERMISSION_DENIED`.
4. **PII Blanket List Scrape**: Non-admin user runs `list` on `/users` or `get` on `/users/{otherUid}`. Must return `PERMISSION_DENIED`.
5. **Email Spoofing Admin Bypass**: Token carries `email: "mamurjonbutayev@gmail.com"` with `email_verified: false`. Must return `PERMISSION_DENIED`.
6. **ID Poisoning (1KB ID)**: User attempts to create `/schools/school_1/subjects/<1024_char_id>` or ID containing `/` / `$`. Must return `PERMISSION_DENIED`.
7. **Value Poisoning (1MB Name / Wrong Type)**: User updates `/schools/school_1/subjects/1` with `name: <2000_char_string>` or `difficulty: "hard"`. Must return `PERMISSION_DENIED`.
8. **Orphan Subcollection Write**: User attempts to create `/schools/nonexistent_school/classes/1` where parent school does not exist. Must return `PERMISSION_DENIED`.
9. **Cross-School Tenant Hijack**: Member of `school_A` attempts to read or write `/schools/school_B/teachers/1` or change `schoolDocId` on update. Must return `PERMISSION_DENIED`.
10. **Unbounded Array Exhaustion**: User creates `/schools/school_1/teachers/1` with `unavailableSlots` array of 150 strings (> 100 limit) or invalid element type `[123]`. Must return `PERMISSION_DENIED`.
11. **Timestamp Forgery**: User creates `/schools/school_1/rooms/1` with a client-supplied past timestamp instead of `request.time`. Must return `PERMISSION_DENIED`.
12. **Privilege Escalation via Self-Update**: Metodist user updates `/users/{uid}` changing `role` from `"metodist"` to `"admin"`. Must return `PERMISSION_DENIED`.
