import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAllowedOrigins, isOriginAllowed } from './cors-origins.js';

test('isOriginAllowed permits evergreeners domains, exact vercel domain, localhost, and ALLOWED_ORIGINS', () => {
    const allowed = buildAllowedOrigins({
        allowedOriginsEnv: 'https://preview-123.vercel.app',
    });

    assert.equal(isOriginAllowed('https://evergreeners.dev', allowed), true);
    assert.equal(isOriginAllowed('https://oms.evergreeners.dev', allowed), true);
    assert.equal(isOriginAllowed('https://evergreeners.vercel.app', allowed), true);
    assert.equal(isOriginAllowed('https://preview-123.vercel.app', allowed), true);
    assert.equal(isOriginAllowed('http://localhost:8080', allowed), true);
});

test('isOriginAllowed rejects arbitrary third-party vercel.app and evil origins', () => {
    const allowed = buildAllowedOrigins();

    assert.equal(isOriginAllowed('https://attacker-phishing.vercel.app', allowed), false);
    assert.equal(isOriginAllowed('https://evergreeners-clone.vercel.app', allowed), false);
    assert.equal(isOriginAllowed('http://evergreeners.dev', allowed), false);
    assert.equal(isOriginAllowed('https://evil.com', allowed), false);
    assert.equal(isOriginAllowed(undefined, allowed), false);
    assert.equal(isOriginAllowed('', allowed), false);
});

