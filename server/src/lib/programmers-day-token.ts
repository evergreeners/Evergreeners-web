import crypto from 'crypto';

function resolveProgrammersDaySecret(secretOverride?: string): string {
    const secret =
        secretOverride ??
        process.env.PROGRAMMERS_DAY_SECRET ??
        process.env.BETTER_AUTH_SECRET ??
        process.env.RESEND_API_KEY;

    if (!secret || secret.trim().length === 0) {
        throw new Error(
            'Missing secret for Programmer\'s Day approval token (set PROGRAMMERS_DAY_SECRET, BETTER_AUTH_SECRET, or RESEND_API_KEY).'
        );
    }

    return secret;
}

export function getProgrammersDayToken(year: number, secretOverride?: string): string {
    const secret = resolveProgrammersDaySecret(secretOverride);
    return crypto.createHmac('sha256', secret).update(`programmers-day-${year}`).digest('hex');
}

export function verifyProgrammersDayToken(
    year: number,
    providedToken: unknown,
    secretOverride?: string
): boolean {
    if (!Number.isInteger(year) || year < 2000 || year > 2200) {
        return false;
    }
    if (typeof providedToken !== 'string' || !/^[0-9a-f]{64}$/i.test(providedToken)) {
        return false;
    }

    let expectedHex: string;
    try {
        expectedHex = getProgrammersDayToken(year, secretOverride);
    } catch {
        return false;
    }

    const expectedBuf = Buffer.from(expectedHex, 'hex');
    const providedBuf = Buffer.from(providedToken.toLowerCase(), 'hex');
    if (expectedBuf.length !== providedBuf.length) {
        return false;
    }

    return crypto.timingSafeEqual(expectedBuf, providedBuf);
}
