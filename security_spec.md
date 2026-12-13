# WMS Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Default-Deny Net**: Any path not explicitly matched is denied (`allow read, write: if false;`).
2. **Email Verification Mandate**: Every authenticated read/write requires `request.auth != null && request.auth.token.email_verified == true`.
3. **Path ID Hardening**: Single-document operations validate `isValidId(id)` (`^[a-zA-Z0-9_\-]+$`, max 128 chars).
4. **Master Gate**: All subcollections under `/workspaces/{workspaceId}/...` validate `isWorkspaceMember(workspaceId)` (workspace owner, member doc, or trusted admin).
5. **PII Isolation**: User emails live solely at `/users/{userId}/private/info`, never in public `/users/{userId}` docs.
6. **Privilege Escalation Prevention**: Users cannot write to `/admins/{userId}` or modify `role` in `/workspaces/{workspaceId}/members/{memberUid}` unless already `isAdmin()`.
7. **Schema Strictness & Anti-Update-Gap**: Every write enforces `data.keys().hasAll(...) && data.keys().hasOnly(...)`, type/size limits on every string/map, `updatedByUid == request.auth.uid`, and `request.time` on `createdAt`/`updatedAt`.
8. **Terminal State Locking**: Revision requests in terminal state (`EXECUTED`, `REJECTED_BY_MANAGER`, `REJECTED_BY_ADMIN`) cannot be altered by non-admins.
9. **No Plaintext Credentials**: `/wmsUsers/{userKey}` stores only `credentialDigest`, never plaintext passwords, and is readable/writable only by `isAdmin()`.

## 2. "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated List**: `LIST /workspaces/ktng_tspm_main/items` with `auth = null` -> `PERMISSION_DENIED`.
2. **Unverified Email Spoof**: `GET /workspaces/ktng_tspm_main` with `email = "dwilpras@gmail.com"`, `email_verified = false` -> `PERMISSION_DENIED`.
3. **Cross-Tenant User PII Read**: `GET /users/victimUid/private/info` as non-owner non-admin -> `PERMISSION_DENIED`.
4. **Self-Admin Escalation**: `CREATE /admins/attackerUid` as non-admin -> `PERMISSION_DENIED`.
5. **Membership Role Escalation**: `UPDATE /workspaces/ktng_tspm_main/members/user1` changing `role` to `"ADMIN"` as `OPERATOR` -> `PERMISSION_DENIED`.
6. **Shadow Ghost Field Injection**: `CREATE /workspaces/ktng_tspm_main/items/100` including `isBypass: true` -> `PERMISSION_DENIED`.
7. **Identity Spoofing on Audit Log**: `CREATE /workspaces/ktng_tspm_main/auditLogs/999` with `updatedByUid: "someoneElse"` -> `PERMISSION_DENIED`.
8. **Backdated Server Timestamp**: `CREATE /workspaces/ktng_tspm_main/transactions/1` with `createdAt` != `request.time` -> `PERMISSION_DENIED`.
9. **Resource Exhaustion / ID Poisoning**: `CREATE /workspaces/ktng_tspm_main/items/<200-char invalid id>` -> `PERMISSION_DENIED`.
10. **Immortal Field Tampering**: `UPDATE /workspaces/ktng_tspm_main/items/100` altering `createdAt` or `code` -> `PERMISSION_DENIED`.
11. **Terminal Revision Bypass**: `UPDATE /workspaces/ktng_tspm_main/revisions/1` when `resource.data.status == 'EXECUTED'` as non-admin -> `PERMISSION_DENIED`.
12. **Unmatched Collection Write**: `CREATE /arbitraryCollection/doc1` -> `PERMISSION_DENIED`.
