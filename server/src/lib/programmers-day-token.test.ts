import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'crypto';
import {
    getProgrammersDayToken,
    verifyProgrammersDayToken,
} from './programmers-day-token.js';

describe('Programmer\'s Day approval tokens (#200)', () => {
    it('fails closed when no secret environment variable is configured (no hardcoded fallback)', () => {
        const prevPd = process.env.PROGRAMMERS_DAY_SECRET;
        const prevAuth = process.env.BETTER_AUTH_SECRET;
        const prevResend = process.env.RESEND_API_KEY;
        try {
            delete process.env.PROGRAMMERS_DAY_SECRET;
            delete process.env.BETTER_AUTH_SECRET;
            delete process.env.RESEND_API_KEY;

            assert.throws(() => getProgrammersDayToken(2026), /Missing secret/i);

            // Legacy hardcoded fallback secret must not validate
            const forged = crypto
                .createHmac('sha256', 'evergreeners-day-256-secret')
                .update('programmers-day-2026')
                .digest('hex');
            assert.equal(verifyProgrammersDayToken(2026, forged), false);
        } finally {
            if (prevPd !== undefined) process.env.PROGRAMMERS_DAY_SECRET = prevPd;
            if (prevAuth !== undefined) process.env.BETTER_AUTH_SECRET = prevAuth;
            if (prevResend !== undefined) process.env.RESEND_API_KEY = prevResend;
        }
    });

    it('verifies valid tokens with timing-safe equality and rejects invalid inputs', () => {
        const secret = 'test-strong-secret-value-2026';
        const valid = getProgrammersDayToken(2026, secret);

        assert.equal(verifyProgrammersDayToken(2026, valid, secret), true);
        assert.equal(verifyProgrammersDayToken(2027, valid, secret), false);
        assert.equal(verifyProgrammersDayToken(2026, valid.slice(0, -1) + (valid.endsWith('0') ? '1' : '0'), secret), false);
        assert.equal(verifyProgrammersDayToken(2026, 'short-token', secret), false);
        assert.equal(verifyProgrammersDayToken(2026, '', secret), false);
        assert.equal(verifyProgrammersDayToken(2026, undefined, secret), false);
        assert.equal(verifyProgrammersDayToken(NaN, valid, secret), false);
    });
});
