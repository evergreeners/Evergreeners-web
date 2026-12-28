import test from 'node:test';
import assert from 'node:assert/strict';
import {
    QUEST_POINTS_BY_DIFFICULTY,
    validateGithubRepoUrl,
    validateHttpUrl,
} from './url-validation.js';

test('validateHttpUrl allows http/https and rejects javascript/data/vbscript', () => {
    assert.equal(validateHttpUrl('https://evergreeners.dev/abc'), 'https://evergreeners.dev/abc');
    assert.equal(validateHttpUrl('http://localhost:3000'), 'http://localhost:3000/');
    assert.equal(validateHttpUrl('javascript:alert(1)'), null);
    assert.equal(validateHttpUrl('JAVASCRIPT:alert(1)'), null);
    assert.equal(validateHttpUrl('data:text/html,<script>alert(1)</script>'), null);
    assert.equal(validateHttpUrl('vbscript:msgbox(1)'), null);
    assert.equal(validateHttpUrl('not a url'), null);
    assert.equal(validateHttpUrl(''), null);
});

test('validateGithubRepoUrl requires https://github.com/owner/repo', () => {
    assert.equal(
        validateGithubRepoUrl('https://github.com/evergreeners/Evergreeners-web'),
        'https://github.com/evergreeners/Evergreeners-web'
    );
    assert.equal(validateGithubRepoUrl('http://github.com/a/b'), null);
    assert.equal(validateGithubRepoUrl('https://evil.com/a/b'), null);
    assert.equal(validateGithubRepoUrl('https://github.com/onlyowner'), null);
    assert.equal(validateGithubRepoUrl('javascript:alert(1)'), null);
});

test('QUEST_POINTS_BY_DIFFICULTY maps Easy/Medium/Hard server-side', () => {
    assert.equal(QUEST_POINTS_BY_DIFFICULTY.Easy, 10);
    assert.equal(QUEST_POINTS_BY_DIFFICULTY.Medium, 30);
    assert.equal(QUEST_POINTS_BY_DIFFICULTY.Hard, 50);
});

