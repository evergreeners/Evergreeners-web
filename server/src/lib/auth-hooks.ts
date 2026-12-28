import { APIError } from 'better-auth/api';

export interface AuthBeforeHookContext {
    path?: string;
    body?: unknown;
}

export type PasswordLoginPolicyLookup = (
    normalizedEmail: string
) => Promise<{ passwordLoginDisabled: boolean | null } | null>;

/**
 * Enforces `users.passwordLoginDisabled` on Better Auth email/password sign-in
 * so direct requests to `/api/auth/sign-in/email` cannot bypass the setting.
 */
export async function enforcePasswordLoginPolicy(
    ctx: AuthBeforeHookContext,
    lookupUserByEmail: PasswordLoginPolicyLookup
): Promise<void> {
    if (ctx.path !== '/sign-in/email') {
        return;
    }

    const body = ctx.body as { email?: unknown } | undefined;
    const rawEmail = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (!rawEmail) {
        return;
    }

    const user = await lookupUserByEmail(rawEmail);
    if (user?.passwordLoginDisabled === true) {
        throw new APIError('FORBIDDEN', {
            message: 'Password sign-in is disabled for this account. Please sign in with GitHub.',
        });
    }
}
