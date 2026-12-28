import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import {
    computeGitHubWebhookSignature,
    registerRawJsonBodyParser,
    verifyGitHubWebhookSignature,
    type RawBodyRequest,
} from './github-webhook.js';

describe('GitHub webhook signature verification (#202)', () => {
    const secret = 'whsec_test_secret_123456';

    it('accepts valid X-Hub-Signature-256 signatures and rejects tampered/missing/malformed ones', () => {
        const raw = Buffer.from('{"action":"member_added","member":{"login":"octocat"}}', 'utf8');
        const sig = computeGitHubWebhookSignature(raw, secret);

        assert.equal(verifyGitHubWebhookSignature(raw, sig, secret), true);
        assert.equal(verifyGitHubWebhookSignature(raw, sig.toUpperCase().replace('SHA256=', 'sha256='), secret), true);

        // Tampered body
        const tampered = Buffer.from('{"action":"member_added","member":{"login":"attacker"}}', 'utf8');
        assert.equal(verifyGitHubWebhookSignature(tampered, sig, secret), false);

        // Missing or wrong secret (fail closed)
        assert.equal(verifyGitHubWebhookSignature(raw, sig, undefined), false);
        assert.equal(verifyGitHubWebhookSignature(raw, sig, ''), false);
        assert.equal(verifyGitHubWebhookSignature(raw, sig, 'wrong-secret'), false);

        // Missing or malformed signature header
        assert.equal(verifyGitHubWebhookSignature(raw, undefined, secret), false);
        assert.equal(verifyGitHubWebhookSignature(raw, 'sha1=deadbeef', secret), false);
        assert.equal(verifyGitHubWebhookSignature(raw, 'sha256=nothex', secret), false);
    });

    it('verifies exact raw body bytes with arbitrary whitespace through registerRawJsonBodyParser', async () => {
        const app = Fastify();
        app.register(async (webhookInstance) => {
            registerRawJsonBodyParser(webhookInstance);
            webhookInstance.post('/api/webhooks/github', async (req, reply) => {
                const ok = verifyGitHubWebhookSignature(
                    (req as RawBodyRequest).rawBody,
                    req.headers['x-hub-signature-256'],
                    secret
                );
                if (!ok) return reply.status(401).send({ message: 'Invalid webhook signature' });
                return reply.status(200).send({ ok: true, zen: (req.body as any)?.zen });
            });
        });

        try {
            // Non-canonical whitespace formatting must still verify against raw bytes
            const rawPayload = '{\n  "zen":   "Keep it logically awesome."  \n}';
            const sig = computeGitHubWebhookSignature(rawPayload, secret);

            const validRes = await app.inject({
                method: 'POST',
                url: '/api/webhooks/github',
                headers: {
                    'content-type': 'application/json',
                    'x-hub-signature-256': sig,
                },
                payload: rawPayload,
            });
            assert.equal(validRes.statusCode, 200);
            assert.equal(validRes.json().zen, 'Keep it logically awesome.');

            const forgedRes = await app.inject({
                method: 'POST',
                url: '/api/webhooks/github',
                headers: {
                    'content-type': 'application/json',
                },
                payload: rawPayload,
            });
            assert.equal(forgedRes.statusCode, 401);
        } finally {
            await app.close();
        }
    });
});
