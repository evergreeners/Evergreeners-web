import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { validateGitHubProxyRequest } from './github-proxy.js';

describe('validateGitHubProxyRequest (SSRF & allowlist)', () => {
    it('blocks userinfo @exfil, protocol-relative //, full URLs, traversal, and encoded attacks', () => {
        const attacks = [
            '@evil.example/collect',
            '/@evil.example/collect',
            '//evil.example/collect',
            'https://evil.example/collect',
            'http://169.254.169.254/latest/meta-data',
            '/repos/owner/repo/../../user/keys',
            '/repos/owner/repo/%2e%2e/user/keys',
            '/repos/owner/repo/contents/foo%2f..%2fbar',
            '/repos/owner/repo\\@evil.example',
            '/user/repos#fragment',
            '/user/repos\r\nX-Injected: 1',
            '',
        ];

        for (const path of attacks) {
            const res = validateGitHubProxyRequest(path, 'GET');
            assert.equal(res.ok, false, `Expected attack path to be rejected: ${path}`);
        }
    });

    it('blocks destructive methods and disallowed GitHub endpoints', () => {
        assert.equal(validateGitHubProxyRequest('/repos/evergreeners/web', 'DELETE').ok, false);
        assert.equal(validateGitHubProxyRequest('/repos/evergreeners/web', 'PATCH').ok, false);
        assert.equal(validateGitHubProxyRequest('/user/keys', 'POST').ok, false);
        assert.equal(validateGitHubProxyRequest('/user/emails', 'GET').ok, false);
        assert.equal(validateGitHubProxyRequest('/orgs/evergreeners/members', 'GET').ok, false);
        assert.equal(validateGitHubProxyRequest('/repos/evergreeners/web/collaborators/attacker', 'PUT').ok, false);
    });

    it('allows the legitimate GitHub API routes used by githubService', () => {
        const validCases: Array<[string, string]> = [
            ['/user/repos?sort=updated&per_page=100', 'GET'],
            ['/repos/evergreeners/Evergreeners-web', 'GET'],
            ['/repos/evergreeners/Evergreeners-web/contents/package.json', 'GET'],
            ['/repos/evergreeners/Evergreeners-web/contents/docs/README.md?ref=feature/docs', 'GET'],
            ['/repos/evergreeners/Evergreeners-web/git/trees/main?recursive=1', 'GET'],
            ['/repos/evergreeners/Evergreeners-web/languages', 'GET'],
            ['/repos/evergreeners/Evergreeners-web/commits?per_page=10', 'GET'],
            ['/repos/evergreeners/Evergreeners-web/readme', 'GET'],
            ['/repos/evergreeners/Evergreeners-web/git/ref/heads/main', 'GET'],
            ['/repos/evergreeners/Evergreeners-web/git/refs', 'POST'],
            ['/repos/evergreeners/Evergreeners-web/contents/README.md', 'PUT'],
            ['/repos/evergreeners/Evergreeners-web/pulls', 'POST'],
        ];

        for (const [path, method] of validCases) {
            const res = validateGitHubProxyRequest(path, method);
            assert.equal(res.ok, true, `Expected valid request to pass: ${method} ${path}`);
            if (res.ok) {
                assert.equal(new URL(res.url).hostname, 'api.github.com');
                assert.equal(res.method, method);
            }
        }
    });
});
