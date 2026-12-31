import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    buildRewardSlug,
    computeAvailableXp,
    getPrizeTierForRank,
    getRedemptionApprovalError,
    getRedemptionRequestError,
    isValidRewardImage,
    parseCreateRewardInput,
    parseUpdateRewardInput,
    resolveRewardPosition,
} from './oms-rewards.js';

describe('OMS rewards validation', () => {
    it('accepts valid create input and derives categoryLabel automatically', () => {
        const res = parseCreateRewardInput({
            name: '  MagSafe Desk Stand  ',
            description: 'Aluminum foldable stand.',
            category: 'mid',
            pointsCost: 650,
            availability: 'limited',
            image: '/images/oms-rewards/oms-charging-stand.webp',
            spec: 'Aluminum',
            featured: true,
        });

        assert.equal(res.ok, true);
        if (res.ok) {
            assert.equal(res.value.name, 'MagSafe Desk Stand');
            assert.equal(res.value.categoryLabel, 'Mid-Level Reward');
            assert.equal(res.value.pointsCost, 650);
            assert.equal(res.value.availability, 'limited');
            assert.equal(res.value.featured, true);
        }
    });

    it('rejects invalid category, non-integer pointsCost, or missing image', () => {
        const badCategory = parseCreateRewardInput({
            name: 'Test',
            description: 'Desc',
            category: 'ultra',
            pointsCost: 100,
            image: '/img.webp',
        });
        assert.equal(badCategory.ok, false);

        const badPoints = parseCreateRewardInput({
            name: 'Test',
            description: 'Desc',
            category: 'small',
            pointsCost: 0,
            image: '/img.webp',
        });
        assert.equal(badPoints.ok, false);

        const badImage = parseCreateRewardInput({
            name: 'Test',
            description: 'Desc',
            category: 'small',
            pointsCost: 100,
            image: '   ',
        });
        assert.equal(badImage.ok, false);
    });

    it('updates categoryLabel when category changes without explicit categoryLabel', () => {
        const res = parseUpdateRewardInput({ category: 'premium', pointsCost: 1000 });
        assert.equal(res.ok, true);
        if (res.ok) {
            assert.equal(res.value.category, 'premium');
            assert.equal(res.value.categoryLabel, 'Premium Reward');
            assert.equal(res.value.pointsCost, 1000);
        }
    });

    it('rejects empty update payload', () => {
        const res = parseUpdateRewardInput({});
        assert.equal(res.ok, false);
    });

    it('builds normalized reward slugs', () => {
        assert.equal(buildRewardSlug('OMS Hoodie (2027)!', 'abc'), 'oms-oms-hoodie-2027-abc');
    });
});

describe('OMS rewards XP availability & redemption guards', () => {
    it('computes available XP by subtracting pending holds and clamping at 0', () => {
        assert.equal(computeAvailableXp(500, 200), 300);
        assert.equal(computeAvailableXp(100, 250), 0);
    });

    it('blocks coming_soon items and insufficient available XP', () => {
        assert.match(
            getRedemptionRequestError('coming_soon', 100, 500, 0) ?? '',
            /not available yet/i
        );
        assert.match(
            getRedemptionRequestError('available', 400, 500, 200) ?? '',
            /Insufficient available XP/i
        );
        assert.equal(getRedemptionRequestError('available', 300, 500, 200), null);
    });

    it('blocks approving already-reviewed redemptions or insufficient ledger balance', () => {
        assert.match(
            getRedemptionApprovalError('approved', 1000, 500) ?? '',
            /already been reviewed/i
        );
        assert.match(
            getRedemptionApprovalError('pending', 400, 500) ?? '',
            /no longer has enough XP/i
        );
        assert.equal(getRedemptionApprovalError('pending', 500, 500), null);
    });

    it('rejects unsafe or malformed reward image URLs and accepts safe ones', () => {
        assert.equal(isValidRewardImage('javascript:alert(1)'), false);
        assert.equal(isValidRewardImage('data:text/html,<script>alert(1)</script>'), false);
        assert.equal(isValidRewardImage('data:image/svg+xml;base64,PHN2Zz4='), false);
        assert.equal(isValidRewardImage('//evil.example/x.png'), false);
        assert.equal(isValidRewardImage('/images/oms-rewards/hoodie.png'), true);
        assert.equal(isValidRewardImage('https://cdn.evergreeners.dev/hoodie.webp'), true);
        assert.equal(isValidRewardImage('data:image/png;base64,iVBORw0KGgo='), true);
    });
});

describe('OMS position-based reward tiers', () => {
    it('parses explicit positionMin/positionMax/positionLabel and validates bounds', () => {
        const ok = parseCreateRewardInput({
            name: 'Champion Keyboard',
            description: '75% mechanical keyboard',
            category: 'premium',
            pointsCost: 2100,
            image: '/images/oms-rewards/oms-mechanical-keyboard.webp',
            positionMin: 1,
            positionMax: 1,
            positionLabel: '1st Place',
        });
        assert.equal(ok.ok, true);
        if (ok.ok) {
            assert.equal(ok.value.positionMin, 1);
            assert.equal(ok.value.positionMax, 1);
            assert.equal(ok.value.positionLabel, '1st Place');
        }

        const bad = parseUpdateRewardInput({ positionMin: 5, positionMax: 2 });
        assert.equal(bad.ok, false);
    });

    it('derives default position tiers from importance and matches tied ranks', () => {
        const items = [
            { name: 'Keyboard', category: 'premium', pointsCost: 2100 },
            { name: 'Hoodie', category: 'premium', pointsCost: 1500 },
            { name: 'Tee', category: 'premium', pointsCost: 900 },
            { name: 'Mouse', category: 'mid', pointsCost: 560 },
            { name: 'Mug', category: 'small', pointsCost: 280 },
        ];

        assert.deepEqual(resolveRewardPosition(items[0]), {
            positionMin: 1,
            positionMax: 1,
            positionLabel: '1st Place',
        });
        assert.deepEqual(resolveRewardPosition(items[1]), {
            positionMin: 2,
            positionMax: 2,
            positionLabel: '2nd Place',
        });
        assert.deepEqual(resolveRewardPosition(items[2]), {
            positionMin: 3,
            positionMax: 3,
            positionLabel: '3rd Place',
        });
        assert.deepEqual(resolveRewardPosition(items[3]), {
            positionMin: 4,
            positionMax: 6,
            positionLabel: '4th – 6th Place',
        });
        assert.deepEqual(resolveRewardPosition(items[4]), {
            positionMin: 7,
            positionMax: null,
            positionLabel: 'All Finishers (7th+)',
        });

        // Two members tied for rank 1 resolve to the exact same prize tier
        assert.deepEqual(getPrizeTierForRank(1, items), {
            positionLabel: '1st Place',
            prizeNames: ['Keyboard'],
        });
        assert.deepEqual(getPrizeTierForRank(5, items), {
            positionLabel: '4th – 6th Place',
            prizeNames: ['Mouse'],
        });
        assert.deepEqual(getPrizeTierForRank(9, items), {
            positionLabel: 'All Finishers (7th+)',
            prizeNames: ['Mug'],
        });
    });
});
