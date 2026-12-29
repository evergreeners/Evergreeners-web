import { APIError } from 'better-auth/api';

export interface AuthBeforeHookContext {
    path?: string;
    body?: unknown;
}

export type PasswordLoginPolicyLookup = (
    normalizedEmail: string
) => Promise<{
    passwordLoginDisabled: boolean | null;
    isSuspended?: boolean | null;
    suspendedReason?: string | null;
} | null>;

/**
 * Enforces `users.passwordLoginDisabled` and `users.isSuspended` on Better Auth
 * email/password sign-in so direct requests to `/api/auth/sign-in/email` cannot bypass them.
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
    if (user?.isSuspended === true) {
        throw new APIError('FORBIDDEN', {
            message: 'Your Evergreeners account is suspended due to repeated streak backdating. Contact an admin to restore your account.',
        });
    }
    if (user?.passwordLoginDisabled === true) {
        throw new APIError('FORBIDDEN', {
            message: 'Password sign-in is disabled for this account. Please sign in with GitHub.',
        });
    }
}
