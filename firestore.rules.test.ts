/**
 * Phase 0 Dirty Dozen Security Specification Matrix
 * Maps each adversarial payload from security_spec.md to the rule gate that rejects it.
 */
export interface AdversarialPayloadCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  payload?: Record<string, unknown>;
  expectedOutcome: 'PERMISSION_DENIED';
  enforcedByGate: string;
}

export const DIRTY_DOZEN_CASES: AdversarialPayloadCase[] = [
  {
    id: 1,
    name: 'Unauthenticated List',
    operation: 'list',
    path: '/workspaces/ktng_tspm_main/items',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByGate: 'isVerifiedUser() requires request.auth != null',
  },
  {
    id: 2,
    name: 'Unverified Email Spoof',
    operation: 'get',
    path: '/workspaces/ktng_tspm_main',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByGate: 'isVerifiedUser() requires request.auth.token.email_verified == true',
  },
  {
    id: 3,
    name: 'Cross-Tenant PII Read',
    operation: 'get',
    path: '/users/victimUid/private/info',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByGate: 'isOwner(userId) || isAdmin()',
  },
  {
    id: 4,
    name: 'Self-Admin Escalation',
    operation: 'create',
    path: '/admins/attackerUid',
    payload: { uid: 'attackerUid', grantedBy: 'attackerUid' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByGate: 'admins/{userId} allow write: if isAdmin()',
  },
  {
    id: 5,
    name: 'Membership Role Escalation',
    operation: 'update',
    path: '/workspaces/ktng_tspm_main/members/user1',
    payload: { role: 'ADMIN' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByGate: 'members allow update: if isAdmin() || isWorkspaceOwner()',
  },
  {
    id: 6,
    name: 'Shadow Ghost Field Injection',
    operation: 'create',
    path: '/workspaces/ktng_tspm_main/items/100',
    payload: { code: '100', isBypass: true },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByGate: 'isValidStockItem() enforces data.keys().hasOnly(...)',
  },
  {
    id: 7,
    name: 'Identity Spoofing on Audit Log',
    operation: 'create',
    path: '/workspaces/ktng_tspm_main/auditLogs/999',
    payload: { updatedByUid: 'victimUid' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByGate: 'updatedByUid == request.auth.uid',
  },
  {
    id: 8,
    name: 'Backdated Server Timestamp',
    operation: 'create',
    path: '/workspaces/ktng_tspm_main/transactions/1',
    payload: { createdAt: '2020-01-01T00:00:00Z' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByGate: 'incoming().createdAt == request.time',
  },
  {
    id: 9,
    name: 'ID Poisoning & Size Exhaustion',
    operation: 'create',
    path: '/workspaces/ktng_tspm_main/items/bad$id',
    payload: { code: 'x'.repeat(200) },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByGate: 'isValidId(itemId) && data.code.size() <= 64',
  },
  {
    id: 10,
    name: 'Immortal Field Tampering',
    operation: 'update',
    path: '/workspaces/ktng_tspm_main/items/100',
    payload: { code: 'MUTATED' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByGate: 'incoming().createdAt == existing().createdAt && affectedKeys().hasOnly(...)',
  },
  {
    id: 11,
    name: 'Terminal Revision Bypass',
    operation: 'update',
    path: '/workspaces/ktng_tspm_main/revisions/1',
    payload: { status: 'PENDING_MANAGER' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByGate: '!(existing().status in [EXECUTED, REJECTED_BY_MANAGER, REJECTED_BY_ADMIN])',
  },
  {
    id: 12,
    name: 'Unmatched Collection Write',
    operation: 'create',
    path: '/arbitraryCollection/doc1',
    payload: { foo: 'bar' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByGate: 'Global catch-all match /{document=**} { allow read, write: if false; }',
  },
];
