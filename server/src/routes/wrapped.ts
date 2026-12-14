// ─── Year Wrap routes ─────────────────────────────────────────────────────────
// Registered from server/src/index.ts with the session resolver injected so the
// existing auth (cookie or Bearer token) is reused unchanged.

import type { FastifyInstance, FastifyPluginOptions, FastifyRequest } from 'fastify';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import * as schema from '../db/schema.js';
import {
    getWrappedRelease,
    subscribeWrappedRelease,
} from '../lib/wrapped-release.js';
import {
    createWrappedShare,
    getCommunityWrapped,
    getPublicWrappedBySlug,
    getWrappedSnapshot,
    listWrappedYears,
    revokeWrappedShare,
    validateWrappedYear,
    wrappedPublicUrl,
} from '../lib/wrapped.js';
import { summarizeWrapped, type WrapSnapshotData } from '../lib/wrapped-stats.js';

interface WrappedRoutesOptions extends FastifyPluginOptions {
    getSession: (req: FastifyRequest) => Promise<{ session: { userId: string } } | null>;
}

const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{4,96}$/;

function escapeXml(value: string): string {
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
}

function readYear(raw: unknown): number | null {
    const year = Number(raw);
    return validateWrappedYear(year);
}

function errorStatus(message: string): number {
    if (/not connected|no synced calendar/i.test(message)) return 409;
    if (/not found/i.test(message)) return 404;
    return 500;
}

function wrappedMeta(snapshot: {
    shareSlug?: string | null;
    views?: number;
    generatedAt?: Date | string;
    source?: string;
}) {
    return {
        shareSlug: snapshot.shareSlug || null,
        views: snapshot.views || 0,
        generatedAt: snapshot.generatedAt
            ? new Date(snapshot.generatedAt).toISOString()
            : null,
        source: snapshot.source || 'manual',
    };
}

function buildOgSvg(data: WrapSnapshotData): string {
    const name = escapeXml(data.gardener.name);
    const username = escapeXml(data.gardener.username);
    const archetype = escapeXml(data.identity.archetype.title);
    const topLanguage = escapeXml(data.languages[0]?.name || 'Open source');
    const total = data.headline.totalContributions.toLocaleString();
    const activeDays = data.headline.activeDays;
    const streak = data.streaks.longest;
    const consistency = data.headline.consistency;

    const maxMonth = Math.max(1, ...data.calendar.monthly.map((m) => m.total));
    const bars = data.calendar.monthly.map((month, index) => {
        const height = Math.max(4, Math.round((month.total / maxMonth) * 120));
        const x = 742 + index * 34;
        const y = 480 - height;
        return `<rect x="${x}" y="${y}" width="20" height="${height}" rx="4" fill="${month.total === maxMonth ? '#4ade80' : '#166534'}" opacity="${month.total === 0 ? 0.25 : 0.9}"/>`;
    }).join('');

    return `
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#000000"/>
      <stop offset="55%" stop-color="#04110a"/>
      <stop offset="100%" stop-color="#071d12"/>
    </linearGradient>
    <radialGradient id="halo" cx="78%" cy="18%" r="55%">
      <stop offset="0%" stop-color="#22c55e" stop-opacity="0.28"/>
      <stop offset="100%" stop-color="#22c55e" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#bg)"/>
  <rect width="1200" height="630" fill="url(#halo)"/>
  <rect x="24" y="24" width="1152" height="582" rx="28" fill="none" stroke="#14532d" stroke-width="2" opacity="0.9"/>

  <g fill="#22c55e">
    <rect x="64" y="46" width="7" height="7" rx="1" opacity="0.45"/>
    <rect x="73" y="46" width="7" height="7" rx="1" opacity="0.7"/>
    <rect x="82" y="46" width="7" height="7" rx="1"/>
    <rect x="64" y="55" width="7" height="7" rx="1" opacity="0.7"/>
    <rect x="73" y="55" width="7" height="7" rx="1"/>
    <rect x="82" y="55" width="7" height="7" rx="1" opacity="0.6"/>
    <rect x="64" y="64" width="7" height="7" rx="1"/>
    <rect x="73" y="64" width="7" height="7" rx="1" opacity="0.55"/>
    <rect x="82" y="64" width="7" height="7" rx="1" opacity="0.8"/>
  </g>
  <text x="104" y="70" font-family="monospace" font-size="18" fill="#22c55e" font-weight="bold" letter-spacing="6">EVERGREENERS WRAPPED</text>
  <text x="1136" y="78" font-family="monospace" font-size="18" fill="#4b5563" text-anchor="end">${data.year}</text>

  <text x="64" y="250" font-family="Arial, Helvetica, sans-serif" font-size="150" font-weight="900" fill="#ffffff" letter-spacing="-4">${total}</text>
  <text x="68" y="292" font-family="monospace" font-size="20" fill="#9ca3af" letter-spacing="2">CONTRIBUTIONS</text>

  <text x="64" y="370" font-family="Arial, Helvetica, sans-serif" font-size="42" font-weight="800" fill="#4ade80">${name}</text>
  <text x="64" y="406" font-family="monospace" font-size="20" fill="#6b7280">@${username} · ${archetype}</text>

  <g font-family="monospace" font-size="16" fill="#9ca3af">
    <text x="64" y="486">ACTIVE DAYS</text>
    <text x="64" y="522" font-family="Arial, sans-serif" font-size="34" font-weight="800" fill="#ffffff">${activeDays}</text>

    <text x="228" y="486">LONGEST STREAK</text>
    <text x="228" y="522" font-family="Arial, sans-serif" font-size="34" font-weight="800" fill="#ffffff">${streak}d</text>

    <text x="430" y="486">CONSISTENCY</text>
    <text x="430" y="522" font-family="Arial, sans-serif" font-size="34" font-weight="800" fill="#ffffff">${consistency}%</text>

    <text x="610" y="486">TOP LANGUAGE</text>
    <text x="610" y="522" font-family="Arial, sans-serif" font-size="34" font-weight="800" fill="#ffffff">${topLanguage}</text>
  </g>

  ${bars}
  <line x1="742" y1="492" x2="1136" y2="492" stroke="#14532d" stroke-width="2"/>

  <text x="64" y="580" font-family="monospace" font-size="16" fill="#4b5563">evergreeners.dev</text>
  <text x="1136" y="580" font-family="monospace" font-size="16" fill="#4b5563" text-anchor="end">YOUR YEAR, GROWN.</text>
</svg>`.trim();
}

export async function wrappedRoutes(app: FastifyInstance, opts: WrappedRoutesOptions): Promise<void> {
    async function userIdOrNull(req: FastifyRequest): Promise<string | null> {
        const session = await opts.getSession(req);
        return session?.session?.userId || null;
    }

    async function isAdminUser(userId: string | null): Promise<boolean> {
        if (!userId) return false;
        const [u] = await db
            .select({ role: schema.users.role })
            .from(schema.users)
            .where(eq(schema.users.id, userId))
            .limit(1);
        return u?.role === 'admin';
    }

    async function canAccessWrapped(userId: string | null, year: number): Promise<{ allowed: boolean; isLive: boolean; isAdmin: boolean }> {
        const [release, isAdmin] = await Promise.all([
            getWrappedRelease(year),
            isAdminUser(userId),
        ]);
        return { allowed: release.isLive || isAdmin, isLive: release.isLive, isAdmin };
    }

    // GET /api/wrapped/status — live release state for the current (or requested) year
    app.get('/api/wrapped/status', async (req, reply) => {
        const queryYear = readYear((req.query as any)?.year) || new Date().getUTCFullYear();
        const userId = await userIdOrNull(req);
        try {
            const [release, isAdmin] = await Promise.all([
                getWrappedRelease(queryYear),
                isAdminUser(userId),
            ]);
            reply.header('Cache-Control', 'no-store');
            return {
                year: release.year,
                isLive: release.isLive,
                launchedAt: release.launchedAt,
                isAdmin,
            };
        } catch (error) {
            req.log.error({ err: error }, 'wrapped status failed');
            return reply.status(500).send({ message: 'Failed to load wrap status' });
        }
    });

    // GET /api/wrapped/events — real-time SSE stream for Year Wrap release toggles
    app.get('/api/wrapped/events', async (req, reply) => {
        const currentYear = readYear((req.query as any)?.year) || new Date().getUTCFullYear();
        reply.raw.writeHead(200, {
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache, no-transform',
            Connection: 'keep-alive',
            'X-Accel-Buffering': 'no',
        });

        const sendEvent = (event: string, data: unknown) => {
            reply.raw.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
        };

        try {
            const initial = await getWrappedRelease(currentYear);
            sendEvent('release-updated', {
                year: initial.year,
                isLive: initial.isLive,
                launchedAt: initial.launchedAt,
            });
        } catch {
            // Ignore initial lookup failure; stream remains open
        }

        const unsubscribe = subscribeWrappedRelease((state) => {
            sendEvent('release-updated', {
                year: state.year,
                isLive: state.isLive,
                launchedAt: state.launchedAt,
            });
        });

        const keepAlive = setInterval(() => {
            reply.raw.write(': ping\n\n');
        }, 25000);

        req.raw.on('close', () => {
            clearInterval(keepAlive);
            unsubscribe();
        });

        return reply;
    });

    // GET /api/wrapped — archive list
    app.get('/api/wrapped', async (req, reply) => {
        const userId = await userIdOrNull(req);
        if (!userId) return reply.status(401).send({ message: 'Unauthorized' });

        const currentYear = new Date().getUTCFullYear();
        const gate = await canAccessWrapped(userId, currentYear);
        if (!gate.allowed) {
            return reply.status(403).send({ message: 'Year Wrap is not live yet.' });
        }

        try {
            return await listWrappedYears(userId);
        } catch (error) {
            const message = error instanceof Error ? error.message : 'Failed to load wraps';
            req.log.error({ err: error }, 'wrapped archive failed');
            return reply.status(errorStatus(message)).send({ message });
        }
    });

    // GET /api/wrapped/community/:year — public aggregate before the :year route
    app.get('/api/wrapped/community/:year', async (req, reply) => {
        const year = readYear((req.params as any).year);
        if (!year) return reply.status(400).send({ message: 'Invalid year' });

        try {
            const community = await getCommunityWrapped(year);
            reply.header('Cache-Control', 'public, max-age=60');
            return { community };
        } catch (error) {
            req.log.error({ err: error }, 'wrapped community failed');
            return reply.status(500).send({ message: 'Failed to load the Community Garden' });
        }
    });

    // GET /api/wrapped/:year — story data (auto-generates / refreshes)
    app.get('/api/wrapped/:year', async (req, reply) => {
        const userId = await userIdOrNull(req);
        if (!userId) return reply.status(401).send({ message: 'Unauthorized' });

        const year = readYear((req.params as any).year);
        if (!year) return reply.status(400).send({ message: 'Invalid year' });

        const gate = await canAccessWrapped(userId, year);
        if (!gate.allowed) {
            return reply.status(403).send({ message: 'Year Wrap is not live yet.' });
        }

        try {
            const result = await getWrappedSnapshot(userId, year);
            return {
                wrapped: result.data,
                summary: summarizeWrapped(result.data),
                meta: {
                    ...wrappedMeta(result.snapshot),
                    generated: result.generated,
                    stale: result.stale,
                },
            };
        } catch (error) {
            const message = error instanceof Error ? error.message : 'Failed to load this wrap';
            req.log.error({ err: error }, 'wrapped snapshot failed');
            return reply.status(errorStatus(message)).send({ message });
        }
    });

    // POST /api/wrapped/:year/generate — force regeneration
    app.post('/api/wrapped/:year/generate', async (req, reply) => {
        const userId = await userIdOrNull(req);
        if (!userId) return reply.status(401).send({ message: 'Unauthorized' });

        const year = readYear((req.params as any).year);
        if (!year) return reply.status(400).send({ message: 'Invalid year' });

        const gate = await canAccessWrapped(userId, year);
        if (!gate.allowed) {
            return reply.status(403).send({ message: 'Year Wrap is not live yet.' });
        }

        try {
            const result = await getWrappedSnapshot(userId, year, { force: true });
            return {
                wrapped: result.data,
                summary: summarizeWrapped(result.data),
                meta: wrappedMeta(result.snapshot),
            };
        } catch (error) {
            const message = error instanceof Error ? error.message : 'Failed to generate this wrap';
            req.log.error({ err: error }, 'wrapped generation failed');
            return reply.status(errorStatus(message)).send({ message });
        }
    });

    // POST /api/wrapped/:year/share — create (or return) the public link
    app.post('/api/wrapped/:year/share', async (req, reply) => {
        const userId = await userIdOrNull(req);
        if (!userId) return reply.status(401).send({ message: 'Unauthorized' });

        const year = readYear((req.params as any).year);
        if (!year) return reply.status(400).send({ message: 'Invalid year' });

        const gate = await canAccessWrapped(userId, year);
        if (!gate.allowed) {
            return reply.status(403).send({ message: 'Year Wrap is not live yet.' });
        }

        try {
            const share = await createWrappedShare(userId, year);
            return { success: true, ...share };
        } catch (error) {
            const message = error instanceof Error ? error.message : 'Failed to create a share link';
            req.log.error({ err: error }, 'wrapped share failed');
            return reply.status(errorStatus(message)).send({ message });
        }
    });

    // DELETE /api/wrapped/:year/share — revoke the public link
    app.delete('/api/wrapped/:year/share', async (req, reply) => {
        const userId = await userIdOrNull(req);
        if (!userId) return reply.status(401).send({ message: 'Unauthorized' });

        const year = readYear((req.params as any).year);
        if (!year) return reply.status(400).send({ message: 'Invalid year' });

        const gate = await canAccessWrapped(userId, year);
        if (!gate.allowed) {
            return reply.status(403).send({ message: 'Year Wrap is not live yet.' });
        }

        try {
            await revokeWrappedShare(userId, year);
            return { success: true };
        } catch (error) {
            req.log.error({ err: error }, 'wrapped revoke failed');
            return reply.status(500).send({ message: 'Failed to revoke the share link' });
        }
    });

    // GET /api/wrapped/share/:slug — public read-only snapshot
    app.get('/api/wrapped/share/:slug', async (req, reply) => {
        const slug = String((req.params as any).slug || '').toLowerCase();
        if (!SLUG_PATTERN.test(slug)) return reply.status(404).send({ message: 'Wrap not found' });

        try {
            const wrapped = await getPublicWrappedBySlug(slug);
            if (!wrapped) return reply.status(404).send({ message: 'Wrap not found' });
            reply.header('Cache-Control', 'public, max-age=60');
            return { wrapped: wrapped.data, owner: wrapped.owner, meta: { views: wrapped.views, sharedAt: wrapped.sharedAt, slug } };
        } catch (error) {
            req.log.error({ err: error }, 'wrapped public read failed');
            return reply.status(500).send({ message: 'Failed to load this wrap' });
        }
    });

    // GET /api/wrapped/share/:slug/og-image — 1200×630 SVG for social unfurls
    app.get('/api/wrapped/share/:slug/og-image', async (req, reply) => {
        const slug = String((req.params as any).slug || '').toLowerCase();
        if (!SLUG_PATTERN.test(slug)) return reply.status(404).send({ message: 'Wrap not found' });

        try {
            const wrapped = await getPublicWrappedBySlug(slug);
            if (!wrapped) return reply.status(404).send({ message: 'Wrap not found' });

            reply.header('Content-Type', 'image/svg+xml');
            reply.header('Cache-Control', 'public, max-age=86400');
            return reply.send(buildOgSvg(wrapped.data));
        } catch (error) {
            req.log.error({ err: error }, 'wrapped og-image failed');
            return reply.status(500).send({ message: 'Failed to render the wrap image' });
        }
    });

    // GET /w/:slug — HTML with Open Graph tags, then hand off to the SPA story.
    app.get('/w/:slug', async (req, reply) => {
        const slug = String((req.params as any).slug || '').toLowerCase();
        if (!SLUG_PATTERN.test(slug)) return reply.status(404).type('text/html').send('<!doctype html><title>Wrap not found</title>');

        try {
            const wrapped = await getPublicWrappedBySlug(slug);
            if (!wrapped) {
                return reply.status(404).type('text/html').send(
                    '<!doctype html><meta charset="utf-8"><title>Wrap not found — Evergreeners</title><body style="background:#000;color:#fff;font-family:system-ui;display:grid;place-items:center;height:100vh;margin:0"><p>This wrap is private or no longer shared.</p></body>',
                );
            }

            const data = wrapped.data;
            const name = escapeXml(wrapped.owner.name || data.gardener.name);
            const username = escapeXml(wrapped.owner.username);
            const year = data.year;
            const total = data.headline.totalContributions.toLocaleString();
            const archetype = escapeXml(data.identity.archetype.title);
            const description = escapeXml(
                `${total} contributions, a ${data.streaks.longest}-day streak, and ${data.headline.activeDays} active days. ${archetype}.`,
            );
            const title = escapeXml(`${name} (@${username}) — ${year} Wrapped`);
            const image = `${wrappedPublicUrl(slug).replace('/w/', '/api/wrapped/share/')}/og-image`;
            const target = `/wrapped/share/${slug}`;
            const canonical = wrappedPublicUrl(slug);

            const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title}</title>
  <meta name="description" content="${description}">
  <link rel="canonical" href="${escapeXml(canonical)}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Evergreeners">
  <meta property="og:title" content="${title}">
  <meta property="og:description" content="${description}">
  <meta property="og:url" content="${escapeXml(canonical)}">
  <meta property="og:image" content="${escapeXml(image)}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${title}">
  <meta name="twitter:description" content="${description}">
  <meta name="twitter:image" content="${escapeXml(image)}">
  <meta name="theme-color" content="#000000">
  <style>html,body{margin:0;min-height:100%;background:#000;color:#fff;font-family:system-ui,sans-serif}main{min-height:100vh;display:grid;place-items:center;text-align:center;padding:24px}a{color:#22c55e}</style>
</head>
<body>
  <main>
    <p>Opening ${escapeXml(name)}'s ${year} Wrapped…</p>
    <p><a href="${target}">Continue to the story</a></p>
  </main>
  <script>location.replace(${JSON.stringify(target)});</script>
</body>
</html>`;

            reply.header('Content-Type', 'text/html; charset=utf-8');
            reply.header('Cache-Control', 'public, max-age=300');
            return reply.send(html);
        } catch (error) {
            req.log.error({ err: error }, 'wrapped html failed');
            return reply.status(500).type('text/html').send('<!doctype html><title>Evergreeners</title><body style="background:#000;color:#fff">Could not load this wrap.</body>');
        }
    });
}
