import type { FastifyInstance, FastifyReply } from 'fastify';
import { eq, sql } from 'drizzle-orm';
import { db } from '../db/index.js';
import * as schema from '../db/schema.js';
import { getAuthenticatedUser } from '../lib/session.js';
import { omsSeasonRoutes } from './oms-season.js';

export interface OmsSnowmanRow {
    id: number;
    text: string;
    xPct: number;
    vxPct: number;
    minXPct: number;
    maxXPct: number;
    scale: number;
    scarfColor: string;
    hat: 'none' | 'tophat' | 'beanie';
    cheers: number;
    createdAt: string;
}

const MAX_SNOWMEN_PER_DEVICE = 2;
const MAX_SSE_CLIENTS = 100;
const CHEER_WINDOW_MS = 60_000;
const MAX_CHEERS_PER_WINDOW = 20;
const SCARF_COLORS = ['#22c55e', '#f59e0b', '#ef4444', '#38bdf8'] as const;
const HATS = ['beanie', 'tophat', 'none'] as const;

const sseClients = new Set<FastifyReply>();
const cheerRateBuckets = new Map<string, { count: number; resetAt: number }>();
let tableReady = false;
let settingsReady = false;

async function ensureOmsSettingsTable(): Promise<void> {
    if (settingsReady) return;
    await db.execute(sql`
        CREATE TABLE IF NOT EXISTS evergreeners.oms_settings (
            key TEXT PRIMARY KEY,
            bool_value BOOLEAN NOT NULL DEFAULT FALSE,
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
    `);
    await db.execute(sql`
        INSERT INTO evergreeners.oms_settings (key, bool_value)
        VALUES ('holiday_enabled', FALSE)
        ON CONFLICT (key) DO NOTHING
    `);
    settingsReady = true;
}

async function ensureOmsSnowmenTable(): Promise<void> {
    if (tableReady) return;
    await db.execute(sql`
        CREATE TABLE IF NOT EXISTS evergreeners.oms_snowmen (
            id SERIAL PRIMARY KEY,
            text TEXT NOT NULL,
            x_pct DOUBLE PRECISION NOT NULL,
            vx_pct DOUBLE PRECISION NOT NULL,
            min_x_pct DOUBLE PRECISION NOT NULL,
            max_x_pct DOUBLE PRECISION NOT NULL,
            scale DOUBLE PRECISION NOT NULL DEFAULT 0.9,
            scarf_color TEXT NOT NULL DEFAULT '#22c55e',
            hat TEXT NOT NULL DEFAULT 'beanie',
            cheers INTEGER NOT NULL DEFAULT 1,
            device_id TEXT,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
    `);

    const countRes = await db.execute(
        sql`SELECT COUNT(*)::int AS cnt FROM evergreeners.oms_snowmen`
    );
    const cnt = Number((countRes as any)?.[0]?.cnt ?? 0);
    if (cnt === 0) {
        await db.execute(sql`
            INSERT INTO evergreeners.oms_snowmen
                (text, x_pct, vx_pct, min_x_pct, max_x_pct, scale, scarf_color, hat, cheers, device_id)
            VALUES
                ('Ship one small experiment every week in 2027.', 24, 0.018, 16, 34, 0.95, '#22c55e', 'tophat', 4, 'seed'),
                ('Read more outside my main field.', 47, -0.02, 38, 56, 0.86, '#f59e0b', 'beanie', 3, 'seed'),
                ('Keep the streak honest, not just green.', 68, 0.016, 60, 76, 1.0, '#ef4444', 'beanie', 6, 'seed'),
                ('Build things with people who care.', 79, -0.017, 72, 84, 0.82, '#38bdf8', 'none', 2, 'seed')
        `);
    }
    tableReady = true;
}

function mapRow(r: any): OmsSnowmanRow {
    return {
        id: Number(r.id),
        text: String(r.text),
        xPct: Number(r.x_pct),
        vxPct: Number(r.vx_pct),
        minXPct: Number(r.min_x_pct),
        maxXPct: Number(r.max_x_pct),
        scale: Number(r.scale),
        scarfColor: String(r.scarf_color),
        hat: (r.hat === 'tophat' || r.hat === 'beanie' ? r.hat : 'none') as OmsSnowmanRow['hat'],
        cheers: Number(r.cheers),
        createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
    };
}

function broadcastEvent(event: string, payload: unknown): void {
    const data = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const client of sseClients) {
        try {
            client.raw.write(data);
        } catch {
            sseClients.delete(client);
        }
    }
}

export async function omsRoutes(instance: FastifyInstance): Promise<void> {
    await omsSeasonRoutes(instance);

    instance.get('/api/oms/holiday', async (_req, reply) => {
        await ensureOmsSettingsTable();
        const rows = await db.execute(sql`
            SELECT bool_value
            FROM evergreeners.oms_settings
            WHERE key = 'holiday_enabled'
            LIMIT 1
        `);
        const holidayEnabled = Boolean((rows as any[])?.[0]?.bool_value ?? false);
        return reply.send({ holidayEnabled });
    });

    instance.patch('/api/oms/holiday', async (req, reply) => {
        const user = await getAuthenticatedUser(req);
        if (!user) {
            return reply.code(401).send({ error: 'Authentication required' });
        }
        let isAdmin = user.role === 'admin';
        if (!isAdmin) {
            const [omsAdmin] = await db
                .select({ userId: schema.omsAdmins.userId })
                .from(schema.omsAdmins)
                .where(eq(schema.omsAdmins.userId, user.id))
                .limit(1);
            isAdmin = Boolean(omsAdmin);
        }
        if (!isAdmin) {
            return reply.code(403).send({ error: 'Admin access required' });
        }

        await ensureOmsSettingsTable();
        const body = (req.body || {}) as { holidayEnabled?: unknown };
        const holidayEnabled = Boolean(body.holidayEnabled);
        await db.execute(sql`
            INSERT INTO evergreeners.oms_settings (key, bool_value, updated_at)
            VALUES ('holiday_enabled', ${holidayEnabled}, NOW())
            ON CONFLICT (key) DO UPDATE
            SET bool_value = ${holidayEnabled}, updated_at = NOW()
        `);
        return reply.send({ holidayEnabled });
    });
    instance.get('/api/oms/snowmen', async (_req, reply) => {
        await ensureOmsSnowmenTable();
        const rows = await db.execute(sql`
            SELECT id, text, x_pct, vx_pct, min_x_pct, max_x_pct, scale, scarf_color, hat, cheers, device_id, created_at
            FROM evergreeners.oms_snowmen
            ORDER BY id DESC
            LIMIT 40
        `);
        const snowmen = (rows as any[]).map(mapRow).reverse();
        return reply.send({ snowmen });
    });

    instance.get('/api/oms/snowmen/stream', async (req, reply) => {
        if (sseClients.size >= MAX_SSE_CLIENTS) {
            return reply.code(503).send({ error: 'Too many active stream connections.' });
        }

        const headers: Record<string, string> = {
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache, no-transform',
            Connection: 'keep-alive',
        };
        if (req.headers.origin) {
            headers['Access-Control-Allow-Origin'] = req.headers.origin;
            headers['Vary'] = 'Origin';
        }
        reply.raw.writeHead(200, headers);
        reply.raw.write(`event: connected\ndata: {"ok":true}\n\n`);
        sseClients.add(reply);

        const heartbeat = setInterval(() => {
            try {
                reply.raw.write(`: ping\n\n`);
            } catch {
                clearInterval(heartbeat);
                sseClients.delete(reply);
            }
        }, 25000);

        req.raw.on('close', () => {
            clearInterval(heartbeat);
            sseClients.delete(reply);
        });

        return reply;
    });

    instance.post('/api/oms/snowmen', async (req, reply) => {
        await ensureOmsSnowmenTable();
        const body = (req.body || {}) as { text?: string; deviceId?: string };
        const text = typeof body.text === 'string' ? body.text.trim().slice(0, 180) : '';
        const deviceId = typeof body.deviceId === 'string' ? body.deviceId.trim().slice(0, 80) : null;

        if (!text) {
            return reply.code(400).send({ error: 'Note text is required.' });
        }

        const host = req.hostname || '';
        const isLocal = host === 'localhost' || host === '127.0.0.1';
        const effectiveDeviceId = deviceId || (req.ip ? `ip:${req.ip}` : null);

        if (!isLocal) {
            if (!effectiveDeviceId) {
                return reply.code(400).send({ error: 'Device identifier is required.' });
            }
            const cntRes = await db.execute(sql`
                SELECT COUNT(*)::int AS cnt
                FROM evergreeners.oms_snowmen
                WHERE device_id = ${effectiveDeviceId}
            `);
            const count = Number((cntRes as any)?.[0]?.cnt ?? 0);
            if (count >= MAX_SNOWMEN_PER_DEVICE) {
                return reply.code(429).send({ error: 'Device limit reached (2 snowmen max).' });
            }
        }

        const xPct = 18 + Math.random() * 64;
        const vxPct = (Math.random() > 0.5 ? 1 : -1) * (0.015 + Math.random() * 0.01);
        const minXPct = Math.max(12, xPct - 10);
        const maxXPct = Math.min(88, xPct + 10);
        const scale = 0.85 + Math.random() * 0.25;
        const scarfColor = SCARF_COLORS[Math.floor(Math.random() * SCARF_COLORS.length)];
        const hat = HATS[Math.floor(Math.random() * HATS.length)];

        const inserted = await db.execute(sql`
            INSERT INTO evergreeners.oms_snowmen
                (text, x_pct, vx_pct, min_x_pct, max_x_pct, scale, scarf_color, hat, cheers, device_id)
            VALUES
                (${text}, ${xPct}, ${vxPct}, ${minXPct}, ${maxXPct}, ${scale}, ${scarfColor}, ${hat}, 1, ${effectiveDeviceId})
            RETURNING id, text, x_pct, vx_pct, min_x_pct, max_x_pct, scale, scarf_color, hat, cheers, created_at
        `);

        const snowman = mapRow((inserted as any[])[0]);
        broadcastEvent('snowman:created', snowman);
        return reply.code(201).send({ snowman });
    });

    instance.post('/api/oms/snowmen/:id/cheer', async (req, reply) => {
        await ensureOmsSnowmenTable();
        const id = Number((req.params as { id?: string })?.id);
        if (!Number.isInteger(id) || id <= 0) {
            return reply.code(400).send({ error: 'Invalid snowman id.' });
        }

        const bucketKey = req.ip || 'unknown';
        const now = Date.now();
        const bucket = cheerRateBuckets.get(bucketKey);
        if (!bucket || now >= bucket.resetAt) {
            cheerRateBuckets.set(bucketKey, { count: 1, resetAt: now + CHEER_WINDOW_MS });
        } else if (bucket.count >= MAX_CHEERS_PER_WINDOW) {
            return reply.code(429).send({ error: 'Too many cheers. Please slow down.' });
        } else {
            bucket.count += 1;
        }

        const updated = await db.execute(sql`
            UPDATE evergreeners.oms_snowmen
            SET cheers = cheers + 1
            WHERE id = ${id}
            RETURNING id, cheers
        `);
        const row = (updated as any[])[0];
        if (!row) {
            return reply.code(404).send({ error: 'Snowman not found.' });
        }

        const payload = { id: Number(row.id), cheers: Number(row.cheers) };
        broadcastEvent('snowman:cheered', payload);
        return reply.send(payload);
    });
}
