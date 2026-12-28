import { randomUUID } from 'crypto';

export const MAX_COMMUNITY_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

export type VerifiedImageInfo = {
    ext: '.png' | '.jpg' | '.webp';
    mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
};

export type UploadValidationResult =
    | { ok: true; image: VerifiedImageInfo; filename: string }
    | { ok: false; status: number; error: string };

/**
 * Detects allowed safe raster image formats strictly from magic bytes.
 * Explicitly rejects SVG, HTML, scripts, and any other file format regardless
 * of claimed filename or Content-Type.
 */
export function detectAllowedImageType(buffer: Buffer): VerifiedImageInfo | null {
    if (!Buffer.isBuffer(buffer) || buffer.length < 12) {
        return null;
    }

    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (
        buffer[0] === 0x89 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x4e &&
        buffer[3] === 0x47 &&
        buffer[4] === 0x0d &&
        buffer[5] === 0x0a &&
        buffer[6] === 0x1a &&
        buffer[7] === 0x0a
    ) {
        return { ext: '.png', mimeType: 'image/png' };
    }

    // JPEG: FF D8 FF
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
        return { ext: '.jpg', mimeType: 'image/jpeg' };
    }

    // WebP: "RIFF" <4-byte size> "WEBP"
    if (
        buffer[0] === 0x52 &&
        buffer[1] === 0x49 &&
        buffer[2] === 0x46 &&
        buffer[3] === 0x46 &&
        buffer[8] === 0x57 &&
        buffer[9] === 0x45 &&
        buffer[10] === 0x42 &&
        buffer[11] === 0x50
    ) {
        return { ext: '.webp', mimeType: 'image/webp' };
    }

    return null;
}

export function validateCommunityImageUpload(
    buffer: Buffer,
    maxBytes: number = MAX_COMMUNITY_UPLOAD_BYTES
): UploadValidationResult {
    if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
        return { ok: false, status: 400, error: 'Uploaded file is empty.' };
    }

    if (buffer.length > maxBytes) {
        return { ok: false, status: 413, error: 'Uploaded image exceeds the 5 MB size limit.' };
    }

    const image = detectAllowedImageType(buffer);
    if (!image) {
        return {
            ok: false,
            status: 400,
            error: 'Unsupported file type. Only PNG, JPEG, and WebP images are allowed.',
        };
    }

    return {
        ok: true,
        image,
        filename: `${randomUUID()}${image.ext}`,
    };
}
