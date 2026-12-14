import { eq, sql } from 'drizzle-orm';
import { db } from '../db/index.js';
import * as schema from '../db/schema.js';

export interface WrappedReleaseState {
    year: number;
    isLive: boolean;
    launchedAt: string | null;
    emailSubject: string;
    emailBody: string;
    emailedAt: string | null;
    emailedCount: number;
    updatedAt: string | null;
}

export function getDefaultWrappedEmail(year: number): { subject: string; body: string } {
    return {
        subject: `Your ${year} Evergreeners Year Wrap is ready`,
        body: `Hey {{name}},\n\nYour ${year} Evergreeners Year Wrap is officially live.\n\nWe gathered 23 moments from your Garden and your GitHub — your longest streak, busiest day, top languages, GitHub twin, close friends, and where you stood across the community.\n\nOpen your wrap now: {{wrapUrl}}\n\nKeep building,\nEvergreeners`,
    };
}

export function renderWrappedEmailTemplate(
    template: string,
    vars: { name: string; year: number; wrapUrl: string },
): string {
    return template
        .replace(/\{\{\s*name\s*\}\}/gi, vars.name)
        .replace(/\{\{\s*year\s*\}\}/gi, String(vars.year))
        .replace(/\{\{\s*wrapUrl\s*\}\}/gi, vars.wrapUrl);
}

let tableEnsured = false;

export async function ensureWrappedReleaseTable(): Promise<void> {
    if (tableEnsured) return;
    await db.execute(sql`
        CREATE TABLE IF NOT EXISTS evergreeners.wrapped_releases (
            year integer PRIMARY KEY,
            is_live boolean NOT NULL DEFAULT false,
            launched_at timestamp,
            email_subject text,
            email_body text,
            emailed_at timestamp,
            emailed_count integer NOT NULL DEFAULT 0,
            updated_at timestamp NOT NULL DEFAULT now()
        )
    `);
    tableEnsured = true;
}

export async function getWrappedRelease(year: number): Promise<WrappedReleaseState> {
    await ensureWrappedReleaseTable();
    const defaults = getDefaultWrappedEmail(year);
    const [row] = await db
        .select()
        .from(schema.wrappedReleases)
        .where(eq(schema.wrappedReleases.year, year))
        .limit(1);

    if (!row) {
        return {
            year,
            isLive: false,
            launchedAt: null,
            emailSubject: defaults.subject,
            emailBody: defaults.body,
            emailedAt: null,
            emailedCount: 0,
            updatedAt: null,
        };
    }

    return {
        year: row.year,
        isLive: row.isLive,
        launchedAt: row.launchedAt ? row.launchedAt.toISOString() : null,
        emailSubject: row.emailSubject || defaults.subject,
        emailBody: row.emailBody || defaults.body,
        emailedAt: row.emailedAt ? row.emailedAt.toISOString() : null,
        emailedCount: row.emailedCount,
        updatedAt: row.updatedAt ? row.updatedAt.toISOString() : null,
    };
}

export async function upsertWrappedRelease(
    year: number,
    patch: {
        isLive?: boolean;
        launchedAt?: Date | null;
        emailSubject?: string;
        emailBody?: string;
        emailedAt?: Date;
        emailedCount?: number;
    },
): Promise<WrappedReleaseState> {
    await ensureWrappedReleaseTable();
    const current = await getWrappedRelease(year);
    const now = new Date();
    const nextIsLive = patch.isLive !== undefined ? patch.isLive : current.isLive;
    const nextLaunchedAt =
        patch.launchedAt !== undefined
            ? patch.launchedAt
            : nextIsLive && !current.launchedAt
                ? now
                : current.launchedAt
                    ? new Date(current.launchedAt)
                    : null;

    await db
        .insert(schema.wrappedReleases)
        .values({
            year,
            isLive: nextIsLive,
            launchedAt: nextLaunchedAt,
            emailSubject: patch.emailSubject ?? current.emailSubject,
            emailBody: patch.emailBody ?? current.emailBody,
            emailedAt: patch.emailedAt ?? (current.emailedAt ? new Date(current.emailedAt) : null),
            emailedCount: patch.emailedCount ?? current.emailedCount,
            updatedAt: now,
        })
        .onConflictDoUpdate({
            target: schema.wrappedReleases.year,
            set: {
                isLive: nextIsLive,
                launchedAt: nextLaunchedAt,
                emailSubject: patch.emailSubject ?? current.emailSubject,
                emailBody: patch.emailBody ?? current.emailBody,
                emailedAt: patch.emailedAt ?? (current.emailedAt ? new Date(current.emailedAt) : null),
                emailedCount: patch.emailedCount ?? current.emailedCount,
                updatedAt: now,
            },
        });

    const updated = await getWrappedRelease(year);
    broadcastWrappedRelease(updated);
    return updated;
}

// ─── Real-time SSE subscribers ────────────────────────────────────────────────

type Listener = (payload: WrappedReleaseState) => void;
const listeners = new Set<Listener>();

export function subscribeWrappedRelease(listener: Listener): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

export function broadcastWrappedRelease(state: WrappedReleaseState): void {
    for (const listener of listeners) {
        try {
            listener(state);
        } catch {
            // Ignore closed stream listeners
        }
    }
}
