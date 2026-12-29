import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    buildTrustedHostAllowlist,
    redactSensitiveHeaders,
    resolveTrustedHost,
} from './request-security.js';

describe('Host allowlist & sensitive header redaction (#203)', () => {
    it('accepts explicitly trusted hosts and rejects spoofed or malformed hosts', () => {
        const allowlist = buildTrustedHostAllowlist(['https://custom.evergreeners.dev']);

        assert.equal(resolveTrustedHost('evergreeners.dev', allowlist), 'evergreeners.dev');
        assert.equal(resolveTrustedHost('WWW.EVERGREENERS.DEV', allowlist), 'www.evergreeners.dev');
        assert.equal(resolveTrustedHost('oms.evergreeners.dev', allowlist), 'oms.evergreeners.dev');
        assert.equal(resolveTrustedHost('custom.evergreeners.dev, proxy.internal', allowlist), 'custom.evergreeners.dev');
        assert.equal(resolveTrustedHost('localhost:5173', allowlist), 'localhost:5173');

        const spoofed = [
            'evil.example',
            'evergreeners.dev.evil.example',
            'evil.example@evergreeners.dev',
            'evergreeners.dev/evil',
            'evergreeners.dev\r\nX-Injected: true',
            'my-app.up.railway.app',
            'attacker.vercel.app',
            '',
            undefined,
        ];

        for (const host of spoofed) {
            assert.equal(resolveTrustedHost(host, allowlist), null, `Expected host to be rejected: ${host}`);
        }
    });

    it('redacts Cookie, Authorization, and token headers while keeping safe headers', () => {
        const redacted = redactSensitiveHeaders({
            host: 'evergreeners.dev',
            'user-agent': 'Mozilla/5.0',
            cookie: 'better-auth.session_token=secret-session',
            Authorization: 'Bearer super-secret-token',
            'X-Api-Key': 'key-123',
            'x-hub-signature-256': 'sha256=abc',
        });

        assert.equal(redacted.host, 'evergreeners.dev');
        assert.equal(redacted['user-agent'], 'Mozilla/5.0');
        assert.equal(redacted.cookie, '[REDACTED]');
        assert.equal(redacted.Authorization, '[REDACTED]');
        assert.equal(redacted['X-Api-Key'], '[REDACTED]');
        assert.equal(redacted['x-hub-signature-256'], '[REDACTED]');
        assert.equal(JSON.stringify(redacted).includes('secret-session'), false);
        assert.equal(JSON.stringify(redacted).includes('super-secret-token'), false);
    });
});
