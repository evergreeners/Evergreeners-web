import { describe, expect, it } from 'vitest';
import { safeHttpUrl, safeRelativeRedirect } from '@/lib/url';

describe('safeRelativeRedirect', () => {
    it('allows valid same-origin relative paths', () => {
        expect(safeRelativeRedirect('/oms/season?tab=fixtures#top')).toBe('/oms/season?tab=fixtures#top');
        expect(safeRelativeRedirect('/dashboard')).toBe('/dashboard');
    });

    it('rejects protocol-relative, backslash, external, and control-char redirects', () => {
        expect(safeRelativeRedirect('//evil.com')).toBe('/dashboard');
        expect(safeRelativeRedirect('/\\evil.com')).toBe('/dashboard');
        expect(safeRelativeRedirect('/\\\\evil.com')).toBe('/dashboard');
        expect(safeRelativeRedirect('https://evil.com')).toBe('/dashboard');
        expect(safeRelativeRedirect('javascript:alert(1)')).toBe('/dashboard');
        expect(safeRelativeRedirect('/ok\nSet-Cookie: a=b')).toBe('/dashboard');
        expect(safeRelativeRedirect('')).toBe('/dashboard');
    });
});

describe('safeHttpUrl', () => {
    it('allows http and https and rejects javascript/data', () => {
        expect(safeHttpUrl('https://evergreeners.dev')).toBe('https://evergreeners.dev/');
        expect(safeHttpUrl('javascript:alert(1)')).toBeNull();
        expect(safeHttpUrl('data:text/html,<script>1</script>')).toBeNull();
    });
});

