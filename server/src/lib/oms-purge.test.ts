import test from 'node:test';
import assert from 'node:assert/strict';
import { isOmsMockUser } from './oms-purge.js';

test('isOmsMockUser identifies seeded OMS test accounts and ignores real Evergreeners users', () => {
    assert.equal(isOmsMockUser({ id: 'oms_seed_01', email: 'zainab@oms-test.evergreeners.dev' }), true);
    assert.equal(isOmsMockUser({ id: 'oms_seed_99', email: 'other@example.com' }), true);
    assert.equal(isOmsMockUser({ id: 'usr_abc123', email: 'TEST@OMS-TEST.EVERGREENERS.DEV' }), true);

    assert.equal(isOmsMockUser({ id: 'usr_real_1', email: 'talk2icedmist@gmail.com' }), false);
    assert.equal(isOmsMockUser({ id: 'usr_real_2', email: 'member@evergreeners.dev' }), false);
    assert.equal(isOmsMockUser({ id: 'usr_real_3', email: null }), false);
});
