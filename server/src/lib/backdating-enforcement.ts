import { eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import * as schema from '../db/schema.js';
import { sendBackdatingWarningEmail } from './email.js';
import { createNotification } from './notifications.js';

export const MAX_MONTHLY_BACKDATING_STRIKES = 3;

export interface BackdatingStrikeEntry {
    detectedAt: string;
    month: string;
    dates: string[];
}

export interface StrikeCalculationInput {
    existingMonth: string | null | undefined;
    existingCount: number | null | undefined;
    existingStrikes: unknown;
    newlyFlaggedDates: string[];
    now?: Date;
}

export interface StrikeCalculationResult {
    triggered: boolean;
    month: string;
    strikeCount: number;
    shouldSuspend: boolean;
    strikes: BackdatingStrikeEntry[];
    suspendedReason: string | null;
}

/**
 * Computes the next monthly strike count and suspension state when new
 * backdated dates are detected. Resets automatically on a new UTC month.
 */
export function computeNextBackdatingStrikeState(
    input: StrikeCalculationInput
): StrikeCalculationResult {
    const now = input.now ?? new Date();
    const month = now.toISOString().slice(0, 7);
    const existingStrikes: BackdatingStrikeEntry[] = Array.isArray(input.existingStrikes)
        ? (input.existingStrikes as BackdatingStrikeEntry[])
        : [];

    if (!input.newlyFlaggedDates || input.newlyFlaggedDates.length === 0) {
        return {
            triggered: false,
            month,
            strikeCount: input.existingMonth === month ? Number(input.existingCount) || 0 : 0,
            shouldSuspend: false,
            strikes: existingStrikes,
            suspendedReason: null,
        };
    }

    const prevCount = input.existingMonth === month ? Number(input.existingCount) || 0 : 0;
    const strikeCount = prevCount + 1;
    const shouldSuspend = strikeCount >= MAX_MONTHLY_BACKDATING_STRIKES;

    const entry: BackdatingStrikeEntry = {
        detectedAt: now.toISOString(),
        month,
        dates: [...input.newlyFlaggedDates],
    };

    const strikes = [...existingStrikes, entry].slice(-50);
    const suspendedReason = shouldSuspend
        ? `Automatic suspension: ${strikeCount} backdating incidents in ${month} (latest: ${input.newlyFlaggedDates.join(', ')})`
        : null;

    return {
        triggered: true,
        month,
        strikeCount,
        shouldSuspend,
        strikes,
        suspendedReason,
    };
}

export interface EnforceableUser {
    id: string;
    email: string;
    name: string;
    backdatingStrikeMonth?: string | null;
    backdatingStrikeCount?: number | null;
    backdatingStrikes?: unknown;
}

/**
 * Records a backdating strike on the user, suspends the account on the 3rd
 * strike in a calendar month, and immediately sends an email + notification.
 */
export async function enforceBackdatingPolicyForUser(
    user: EnforceableUser,
    newlyFlaggedDates: string[],
    now: Date = new Date()
): Promise<StrikeCalculationResult> {
    const result = computeNextBackdatingStrikeState({
        existingMonth: user.backdatingStrikeMonth,
        existingCount: user.backdatingStrikeCount,
        existingStrikes: user.backdatingStrikes,
        newlyFlaggedDates,
        now,
    });

    if (!result.triggered) {
        return result;
    }

    await db
        .update(schema.users)
        .set({
            backdatingStrikeMonth: result.month,
            backdatingStrikeCount: result.strikeCount,
            backdatingStrikes: result.strikes,
            ...(result.shouldSuspend
                ? {
                      isSuspended: true,
                      suspendedAt: now,
                      suspendedReason: result.suspendedReason,
                      streak: 0,
                      todayCommits: 0,
                      yesterdayCommits: 0,
                      weeklyCommits: 0,
                      activeDays: 0,
                  }
                : {}),
            updatedAt: now,
        })
        .where(eq(schema.users.id, user.id));

    await createNotification(user.id, {
        type: 'streak',
        title: result.shouldSuspend
            ? 'Account suspended (3/3 backdating strikes)'
            : `Backdating warning (${result.strikeCount}/${MAX_MONTHLY_BACKDATING_STRIKES} this month)`,
        message: result.shouldSuspend
            ? `Backdated commits on ${newlyFlaggedDates.join(', ')} were excluded and your account was suspended after 3 strikes in ${result.month}.`
            : `Backdated commits on ${newlyFlaggedDates.join(', ')} were not counted. Strike ${result.strikeCount} of ${MAX_MONTHLY_BACKDATING_STRIKES} in ${result.month}.`,
        link: '/dashboard',
    }).catch((err) => console.error('[Backdating] Notification error:', err));

    if (user.email) {
        await sendBackdatingWarningEmail({
            to: user.email,
            name: user.name,
            flaggedDates: newlyFlaggedDates,
            strikeCount: result.strikeCount,
            maxStrikes: MAX_MONTHLY_BACKDATING_STRIKES,
            month: result.month,
            suspended: result.shouldSuspend,
        }).catch((err) => console.error('[Backdating] Email error:', err));
    }

    return result;
}
