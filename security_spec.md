# Security Specification — Nodi Rokkha

## 1. Data Invariants
1. **CMS & Observatory Integrity**: `site_config`, `erosion_zones`, `impact_milestones`, `community_events`, and `alert_logs` can only be created or deleted by verified Admins (`isAdmin()`).
2. **Citizen Registration & PII Isolation**:
   - Residents can create a registration document in `citizen_registrations` only when authenticated with a verified email, setting `uid == request.auth.uid` and `verificationStatus == 'pending'`.
   - Residents cannot self-approve (`verificationStatus: 'approved'`) or read other residents' phone numbers or NID numbers.
   - Only `isAdmin()` can list all citizens, approve/reject `verificationStatus`, or edit `adminNotes`.
3. **Donations**:
   - Authenticated donors can create a donation only with `donorUid == request.auth.uid`, `status == 'completed'`, `amountBdt > 0`, and non-empty `receiptRef` and `paymentSignature`.
   - Only `isAdmin()` can update `status` (`allocated`, `delivered`) or `allocationNote`.
4. **Volunteer Registration & Atomicity**:
   - Volunteers sign up at `/community_events/{eventId}/volunteers/{request.auth.uid}` only if the parent `community_events/{eventId}` exists, with `attendanceStatus == 'registered'`.
   - Updating `community_events/{eventId}.registeredCount` by `+1` for non-admins requires `existsAfter(/databases/$(database)/documents/community_events/$(eventId)/volunteers/$(request.auth.uid))` so counters cannot be inflated without a matching volunteer record.
5. **Path & Timestamp Integrity**:
   - All document IDs match `^[a-zA-Z0-9_-]+$` (`<= 128` chars).
   - `createdAt` / `updatedAt` timestamps equal `request.time`.

## 2. Adversarial Payloads Blocked by Rules
1. Unauthenticated write to `erosion_zones` -> DENIED.
2. Citizen creating `citizen_registrations` with `verificationStatus: 'approved'` -> DENIED.
3. Citizen reading another user's `citizen_registrations` doc (NID/phone PII) -> DENIED.
4. Citizen listing `citizen_registrations` without `uid == request.auth.uid` filter -> DENIED.
5. Non-admin updating `site_config/main` -> DENIED.
6. Non-admin injecting shadow field `isVerified: true` into `donations` -> DENIED (`hasOnly` check).
7. Unverified email user claiming admin role via email string -> DENIED (`email_verified == true` check).
8. Oversized 10KB string in `zoneId` path variable -> DENIED (`isValidId`).
9. Citizen modifying `createdAt` during profile update -> DENIED (immortal field check).
10. Volunteer incrementing `registeredCount` on `community_events` without creating their volunteer doc -> DENIED (`existsAfter`).
11. Donor creating a negative or zero `amountBdt` donation -> DENIED.
12. Non-admin creating an `alert_logs` entry -> DENIED.
