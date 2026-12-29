import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyUserInviteStatus, parseBulkInviteUserIds } from './oms-invites.js';

test('classifyUserInviteStatus prioritizes accepted over active pending and ignores revoked/expired invites', () => {
    const now = new Date('2026-12-28T12:00:00.000Z');
    const future = new Date('2027-01-10T12:00:00.000Z');
    const past = new Date('2026-12-20T12:00:00.000Z');

    const map = classifyUserInviteStatus(
        [
            { userId: 'u_pending', status: 'pending', expiresAt: future },
            { userId: 'u_expired', status: 'pending', expiresAt: past },
            { userId: 'u_revoked', status: 'revoked', expiresAt: future },
            { userId: 'u_accepted_first', status: 'accepted', expiresAt: past },
            { userId: 'u_accepted_first', status: 'pending', expiresAt: future },
            { userId: 'u_accepted_second', status: 'pending', expiresAt: future },
            { userId: 'u_accepted_second', status: 'accepted', expiresAt: past },
        ],
        now
    );

    assert.equal(map.get('u_pending'), 'pending');
    assert.equal(map.get('u_expired'), undefined);
    assert.equal(map.get('u_revoked'), undefined);
    assert.equal(map.get('u_accepted_first'), 'accepted');
    assert.equal(map.get('u_accepted_second'), 'accepted');
});

test('parseBulkInviteUserIds trims, deduplicates, and enforces batch limits', () => {
    assert.deepEqual(parseBulkInviteUserIds(['  u1 ', 'u2', 'u1', '', 42 as unknown as string]), {
        ok: true,
        userIds: ['u1', 'u2'],
    });

    const notArray = parseBulkInviteUserIds('u1');
    assert.equal(notArray.ok, false);

    const empty = parseBulkInviteUserIds(['', '   ']);
    assert.equal(empty.ok, false);

    const tooMany = parseBulkInviteUserIds(['a', 'b', 'c'], 2);
    assert.equal(tooMany.ok, false);
});
