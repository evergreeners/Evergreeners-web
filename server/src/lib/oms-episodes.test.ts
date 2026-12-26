import test from 'node:test';
import assert from 'node:assert/strict';
import {
    findDuplicateEpisode,
    getEpisodeDedupeKey,
    parseEpisodeInput,
} from './oms-episodes.js';

test('parseEpisodeInput accepts valid debate and podcast payloads', () => {
    assert.deepEqual(
        parseEpisodeInput({
            memberAId: '1',
            memberBId: 2,
            title: '  AI and the future of work  ',
            format: 'debate',
            recordingUrl: ' https://example.com/recording ',
        }),
        {
            ok: true,
            value: {
                memberAId: 1,
                memberBId: 2,
                title: 'AI and the future of work',
                format: 'debate',
                recordingUrl: 'https://example.com/recording',
            },
        }
    );

    assert.deepEqual(parseEpisodeInput({ memberAId: 1, memberBId: 2, title: 'Podcast' }), {
        ok: true,
        value: {
            memberAId: 1,
            memberBId: 2,
            title: 'Podcast',
            format: 'podcast',
            recordingUrl: null,
        },
    });
});

test('parseEpisodeInput rejects missing members, same member, empty titles, and unsafe links', () => {
    const invalidInputs = [
        { memberAId: 0, memberBId: 2, title: 'Topic' },
        { memberAId: 1, memberBId: 1, title: 'Topic' },
        { memberAId: 1, memberBId: 2, title: '   ' },
        { memberAId: 1, memberBId: 2, title: 'x'.repeat(161) },
        { memberAId: 1, memberBId: 2, title: 'Topic', format: 'radio' },
        { memberAId: 1, memberBId: 2, title: 'Topic', recordingUrl: 'not-a-url' },
        { memberAId: 1, memberBId: 2, title: 'Topic', recordingUrl: 'javascript:alert(1)' },
    ];

    for (const input of invalidInputs) {
        const result = parseEpisodeInput(input);
        assert.equal(result.ok, false, `Expected invalid input to fail: ${JSON.stringify(input)}`);
    }
});

test('getEpisodeDedupeKey is stable for member order, casing, and whitespace', () => {
    const first = getEpisodeDedupeKey({
        seasonId: 1,
        memberAId: 4,
        memberBId: 2,
        format: 'debate',
        title: '  Open   Minds  ',
    });
    const second = getEpisodeDedupeKey({
        seasonId: 1,
        memberAId: 2,
        memberBId: 4,
        format: 'debate',
        title: 'open minds',
    });

    assert.equal(first, second);
    assert.notEqual(
        first,
        getEpisodeDedupeKey({
            seasonId: 1,
            memberAId: 2,
            memberBId: 4,
            format: 'podcast',
            title: 'open minds',
        })
    );
});

test('findDuplicateEpisode returns the existing episode when a save is retried', () => {
    const existing = [
        {
            id: 11,
            seasonId: 1,
            memberAId: 2,
            memberBId: 4,
            format: 'debate',
            title: 'Open Minds',
        },
        {
            id: 12,
            seasonId: 1,
            memberAId: 1,
            memberBId: 3,
            format: 'podcast',
            title: 'Another topic',
        },
    ];

    const duplicate = findDuplicateEpisode(existing, {
        seasonId: 1,
        memberAId: 4,
        memberBId: 2,
        format: 'debate',
        title: '  open   minds ',
    });

    assert.equal(duplicate?.id, 11);
    assert.equal(
        findDuplicateEpisode(existing, {
            seasonId: 1,
            memberAId: 2,
            memberBId: 4,
            format: 'podcast',
            title: 'Open Minds',
        }),
        null
    );
});
