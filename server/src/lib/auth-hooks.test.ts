import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { APIError } from 'better-auth/api';
import { enforcePasswordLoginPolicy } from './auth-hooks.js';

describe('enforcePasswordLoginPolicy (#204)', () => {
    const users = new Map<string, { passwordLoginDisabled: boolean | null }>([
        ['locked@evergreeners.dev', { passwordLoginDisabled: true }],
        ['enabled@evergreeners.dev', { passwordLoginDisabled: false }],
        ['legacy@evergreeners.dev', { passwordLoginDisabled: null }],
    ]);

    const lookup = async (email: string) => users.get(email) ?? null;

    it('rejects direct /sign-in/email requests when passwordLoginDisabled is true (case-insensitive)', async () => {
        await assert.rejects(
            () =>
                enforcePasswordLoginPolicy(
                    { path: '/sign-in/email', body: { email: '  LOCKED@Evergreeners.DEV  ', password: 'secret' } },
                    lookup
                ),
            (err: unknown) => {
                assert.ok(err instanceof APIError);
                assert.equal(err.statusCode, 403);
                assert.match(err.message, /Password sign-in is disabled/i);
                return true;
            }
        );
    });

    it('allows /sign-in/email when passwordLoginDisabled is false, null, or user is unknown', async () => {
        await assert.doesNotReject(() =>
            enforcePasswordLoginPolicy(
                { path: '/sign-in/email', body: { email: 'enabled@evergreeners.dev', password: 'secret' } },
                lookup
            )
        );

        await assert.doesNotReject(() =>
            enforcePasswordLoginPolicy(
                { path: '/sign-in/email', body: { email: 'legacy@evergreeners.dev', password: 'secret' } },
                lookup
            )
        );

        await assert.doesNotReject(() =>
            enforcePasswordLoginPolicy(
                { path: '/sign-in/email', body: { email: 'nobody@evergreeners.dev', password: 'secret' } },
                lookup
            )
        );
    });

    it('does not block non-password auth paths such as GitHub OAuth sign-in', async () => {
        let lookupCalled = false;
        await assert.doesNotReject(() =>
            enforcePasswordLoginPolicy(
                { path: '/sign-in/social', body: { provider: 'github', email: 'locked@evergreeners.dev' } },
                async () => {
                    lookupCalled = true;
                    return { passwordLoginDisabled: true };
                }
            )
        );
        assert.equal(lookupCalled, false);
    });
});
