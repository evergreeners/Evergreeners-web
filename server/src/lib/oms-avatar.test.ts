import { describe, expect, it } from 'vitest';
import { parseDataImageUri, sanitizeOmsImageUrl } from './oms-avatar.js';

describe('oms-avatar helpers', () => {
    it('replaces oversized data URIs with /api/oms/avatar/:userId', () => {
        const bigDataUri = 'data:image/jpeg;base64,' + 'A'.repeat(1000);
        expect(sanitizeOmsImageUrl('user-123', bigDataUri)).toBe('/api/oms/avatar/user-123');
    });

    it('preserves normal HTTPS avatar URLs', () => {
        const url = 'https://avatars.githubusercontent.com/u/123?v=4';
        expect(sanitizeOmsImageUrl('user-123', url)).toBe(url);
    });

    it('parses valid base64 data image URIs into binary buffers', () => {
        const payload = Buffer.from('hello-image').toString('base64');
        const parsed = parseDataImageUri(`data:image/png;base64,${payload}`);
        expect(parsed).not.toBeNull();
        expect(parsed?.contentType).toBe('image/png');
        expect(parsed?.buffer.toString('utf8')).toBe('hello-image');
    });
});
