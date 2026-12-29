import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import rateLimit from '@fastify/rate-limit';
import {
    buildEyeSuggestionsGraphQLQuery,
    isValidGitHubLogin,
} from './eye-graphql.js';

describe('Eye suggestions GraphQL parameterization (#205)', () => {
    it('validates GitHub logins strictly and rejects GraphQL injection strings', () => {
        assert.equal(isValidGitHubLogin('octocat'), true);
        assert.equal(isValidGitHubLogin('a'), true);
        assert.equal(isValidGitHubLogin('evergreeners-dev-1'), true);

        const malicious = [
            'octocat") { viewer { email } } #',
            'user"with"quotes',
            '-leading-hyphen',
            'trailing-hyphen-',
            'has space',
            'a'.repeat(40),
            '',
            null,
            undefined,
        ];

        for (const bad of malicious) {
            assert.equal(isValidGitHubLogin(bad), false, `Expected invalid login: ${String(bad)}`);
        }
    });

    it('builds a parameterized GraphQL query using variables without interpolating logins', () => {
        const payload = buildEyeSuggestionsGraphQLQuery([
            'octocat',
            'evil") { viewer { email } } #',
            'torvalds',
            'OCTOCAT',
        ]);

        assert.ok(payload);
        assert.deepEqual(payload.variables, { u0: 'octocat', u1: 'torvalds' });
        assert.match(payload.query, /^query\(\$u0: String!, \$u1: String!\)/);
        assert.match(payload.query, /u0: user\(login: \$u0\)/);
        assert.match(payload.query, /u1: user\(login: \$u1\)/);
        assert.equal(payload.query.includes('octocat'), false);
        assert.equal(payload.query.includes('torvalds'), false);
        assert.equal(payload.query.includes('viewer'), false);

        assert.equal(buildEyeSuggestionsGraphQLQuery(['bad"login', '']), null);
    });
});

describe('@fastify/rate-limit route enforcement (#205)', () => {
    it('returns 429 once per-route rate limits are exceeded', async () => {
        const app = Fastify();
        await app.register(rateLimit, {
            global: true,
            max: 120,
            timeWindow: '1 minute',
            cache: 1000,
        });

        app.post(
            '/api/account-has-password',
            { config: { rateLimit: { max: 2, timeWindow: '1 minute' } } },
            async () => ({ exists: false })
        );

        try {
            const r1 = await app.inject({ method: 'POST', url: '/api/account-has-password' });
            const r2 = await app.inject({ method: 'POST', url: '/api/account-has-password' });
            const r3 = await app.inject({ method: 'POST', url: '/api/account-has-password' });

            assert.equal(r1.statusCode, 200);
            assert.equal(r2.statusCode, 200);
            assert.equal(r3.statusCode, 429);
            assert.equal(r1.headers['x-ratelimit-limit'], '2');
        } finally {
            await app.close();
        }
    });
});
