import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    MAX_COMMUNITY_UPLOAD_BYTES,
    detectAllowedImageType,
    validateCommunityImageUpload,
} from './upload-validation.js';

describe('validateCommunityImageUpload (#201)', () => {
    it('accepts valid PNG, JPEG, and WebP buffers and generates UUID filenames', () => {
        const png = Buffer.from([
            0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
        ]);
        const jpeg = Buffer.from([
            0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
        ]);
        const webp = Buffer.from('RIFF\x24\x00\x00\x00WEBPVP8 ', 'latin1');

        const pngRes = validateCommunityImageUpload(png);
        assert.equal(pngRes.ok, true);
        if (pngRes.ok) {
            assert.equal(pngRes.image.mimeType, 'image/png');
            assert.match(pngRes.filename, /^[0-9a-f-]{36}\.png$/);
        }

        const jpgRes = validateCommunityImageUpload(jpeg);
        assert.equal(jpgRes.ok, true);
        if (jpgRes.ok) {
            assert.equal(jpgRes.image.mimeType, 'image/jpeg');
            assert.match(jpgRes.filename, /^[0-9a-f-]{36}\.jpg$/);
        }

        const webpRes = validateCommunityImageUpload(webp);
        assert.equal(webpRes.ok, true);
        if (webpRes.ok) {
            assert.equal(webpRes.image.mimeType, 'image/webp');
            assert.match(webpRes.filename, /^[0-9a-f-]{36}\.webp$/);
        }
    });

    it('rejects HTML, SVG, JS, and spoofed payloads regardless of filename or MIME type', () => {
        const html = Buffer.from('<!doctype html><script>alert(1)</script>');
        const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>');
        const gif = Buffer.from('GIF89a\x01\x00\x01\x00\x80\x00\x00');
        const empty = Buffer.alloc(0);

        assert.equal(detectAllowedImageType(html), null);
        assert.equal(detectAllowedImageType(svg), null);
        assert.equal(detectAllowedImageType(gif), null);

        assert.equal(validateCommunityImageUpload(html).ok, false);
        assert.equal(validateCommunityImageUpload(svg).ok, false);
        assert.equal(validateCommunityImageUpload(empty).ok, false);
    });

    it('rejects buffers exceeding the maximum allowed size', () => {
        const oversized = Buffer.alloc(MAX_COMMUNITY_UPLOAD_BYTES + 1);
        oversized[0] = 0x89;
        oversized[1] = 0x50;
        oversized[2] = 0x4e;
        oversized[3] = 0x47;
        oversized[4] = 0x0d;
        oversized[5] = 0x0a;
        oversized[6] = 0x1a;
        oversized[7] = 0x0a;

        const res = validateCommunityImageUpload(oversized);
        assert.equal(res.ok, false);
        if (!res.ok) {
            assert.equal(res.status, 413);
        }
    });
});
