import crypto from 'crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';

export type RawBodyRequest = FastifyRequest & { rawBody?: Buffer };

export function computeGitHubWebhookSignature(
    rawBody: Buffer | string,
    secret: string
): string {
    const digest = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
    return `sha256=${digest}`;
}

/**
 * Verifies GitHub's X-Hub-Signature-256 header against exact raw request body bytes
 * using constant-time equality. Fails closed if the secret, body, or header is missing.
 */
export function verifyGitHubWebhookSignature(
    rawBody: Buffer | string | undefined,
    signatureHeader: unknown,
    secret: string | undefined
): boolean {
    if (!secret || secret.trim().length === 0) {
        return false;
    }
    if (rawBody === undefined || rawBody === null) {
        return false;
    }
    if (typeof signatureHeader !== 'string') {
        return false;
    }

    const trimmedSig = signatureHeader.trim();
    if (!/^sha256=[0-9a-f]{64}$/i.test(trimmedSig)) {
        return false;
    }

    const expectedHex = crypto
        .createHmac('sha256', secret)
        .update(rawBody)
        .digest('hex');
    const providedHex = trimmedSig.slice('sha256='.length).toLowerCase();

    const expectedBuf = Buffer.from(expectedHex, 'hex');
    const providedBuf = Buffer.from(providedHex, 'hex');
    if (expectedBuf.length !== providedBuf.length) {
        return false;
    }

    return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

/**
 * Installs a scoped application/json content-type parser that preserves the exact
 * raw body bytes on `req.rawBody` before JSON parsing so HMAC-SHA256 verification
 * is performed against the original wire payload.
 */
export function registerRawJsonBodyParser(instance: FastifyInstance): void {
    instance.removeContentTypeParser('application/json');
    instance.addContentTypeParser(
        'application/json',
        { parseAs: 'buffer' },
        (req, body, done) => {
            const rawBuffer = Buffer.isBuffer(body) ? body : Buffer.from(body);
            (req as RawBodyRequest).rawBody = rawBuffer;
            if (rawBuffer.length === 0) {
                done(null, {});
                return;
            }
            try {
                done(null, JSON.parse(rawBuffer.toString('utf8')));
            } catch (err) {
                done(err as Error);
            }
        }
    );
}
