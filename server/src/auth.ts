import { betterAuth } from "better-auth";
import { createAuthMiddleware } from "better-auth/api";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { sql } from "drizzle-orm";
import { db } from "./db/index.js"; // Drizzle instance
import * as schema from "./db/schema.js"; // Schema definition
import { sendWelcomeEmail } from "./lib/email.js";
import { inviteUserToOrg } from "./lib/org-invite.js";
import { enforcePasswordLoginPolicy } from "./lib/auth-hooks.js";

const getBaseURL = (url: string | undefined) => {
    if (!url) return undefined;
    if (url.startsWith("http://") || url.startsWith("https://")) return url;
    if (url.includes("localhost") || url.includes("127.0.0.1")) return `http://${url}`;
    return `https://${url}`;
};

const finalBaseURL = getBaseURL(process.env.BETTER_AUTH_URL);
console.log("Better Auth Base URL:", finalBaseURL); // Debugging line
const isLocal = !finalBaseURL || finalBaseURL.includes("localhost") || finalBaseURL.includes("127.0.0.1");
console.log("Better Auth isLocal:", isLocal);

export const auth = betterAuth({
    baseURL: finalBaseURL,
    // baseURL is dynamically inferred from request headers automatically (trustProxy: true must be set).
    // This allows supporting both evergreeners.dev and evergreeners.vercel.app simultaneously.
    database: drizzleAdapter(db, {
        provider: "pg", // or "mysql", "sqlite"
        schema: {
            ...schema,
            user: schema.users,
            session: schema.sessions,
            account: schema.accounts,
            verification: schema.verifications,
        }
    }),
    emailAndPassword: {
        enabled: true,
    },
    hooks: {
        before: createAuthMiddleware(async (ctx) => {
            await enforcePasswordLoginPolicy(ctx, async (normalizedEmail) => {
                const [user] = await db
                    .select({
                        passwordLoginDisabled: schema.users.passwordLoginDisabled,
                        isSuspended: schema.users.isSuspended,
                        suspendedReason: schema.users.suspendedReason,
                    })
                    .from(schema.users)
                    .where(sql`lower(${schema.users.email}) = ${normalizedEmail}`)
                    .limit(1);
                return user ?? null;
            });
        }),
    },
    trustedOrigins: [
        "https://www.evergreeners.dev",
        "https://evergreeners.dev",
        "https://oms.evergreeners.dev",
        "https://evergreeners.vercel.app",
        "http://localhost:5173",
        "http://localhost:8080",
        "http://127.0.0.1:5173",
        "http://127.0.0.1:8080",
        ...(finalBaseURL ? [finalBaseURL] : []),
        ...(process.env.ALLOWED_ORIGINS
            ? process.env.ALLOWED_ORIGINS.split(",").map(o => o.trim().replace(/["']/g, ""))
            : [])
    ],
    // Add other plugins or providers here (e.g., GitHub)
    user: {
        additionalFields: {
            username: { type: "string" },
            bio: { type: "string" },
            location: { type: "string" },
            website: { type: "string" },
            isPublic: { type: "boolean" },
            anonymousName: { type: "string" },
            streak: { type: "number" },
            totalCommits: { type: "number" },
            todayCommits: { type: "number" }, // Field for daily stats
            isGithubConnected: { type: "boolean" },
            bestRank: { type: "number" },
            role: { type: "string" }
        }
    },
    socialProviders: {
        github: {
            clientId: process.env.GITHUB_CLIENT_ID!,
            clientSecret: process.env.GITHUB_CLIENT_SECRET!,
            redirectURI: `${finalBaseURL}/api/auth/callback/github`,
            mapProfileToUser: (profile) => {
                // This only runs for NEW user signups - existing users are not affected
                // Users can manually update their profile anytime via Settings
                return {
                    name: profile.name || profile.login, // Full name, fallback to username
                    username: profile.login,             // GitHub username
                    image: profile.avatar_url,           // Profile picture
                    bio: profile.bio || null,            // GitHub bio
                    location: profile.location || null,  // Location
                    website: profile.blog || null,       // Website/blog URL
                    isGithubConnected: true
                }
            }
        }
    },
    advanced: isLocal ? undefined : {
        defaultCookieAttributes: {
            domain: "evergreeners.dev",
            sameSite: "lax", // Better for standard redirects
            secure: true
        }
    },
    databaseHooks: {
        user: {
            create: {
                after: async (user) => {
                    const userData = user as Record<string, unknown>;
                    const isGithubConnected = Boolean(userData.isGithubConnected);
                    const username = typeof userData.username === "string" ? userData.username : undefined;

                    // 1. Fire-and-forget welcome email for ALL signup methods (email + GitHub OAuth)
                    if (user.email) {
                        sendWelcomeEmail(
                            user.email,
                            user.name || username || "Developer",
                            isGithubConnected
                        ).catch(err => console.error("Welcome email failed:", err));
                    }

                    // 2. Fire-and-forget GitHub organization invite for connected GitHub accounts
                    if (isGithubConnected && username) {
                        inviteUserToOrg(username).catch(err =>
                            console.error(`[Org Invite] Auto-invite hook failed for ${username}:`, err)
                        );
                    }
                }
            },
            update: {
                after: async (user) => {
                    const userData = user as Record<string, unknown>;
                    const isGithubConnected = Boolean(userData.isGithubConnected);
                    const username = typeof userData.username === "string" ? userData.username : undefined;

                    // When an existing user updates/connects their GitHub handle
                    if (isGithubConnected && username) {
                        inviteUserToOrg(username).catch(err =>
                            console.error(`[Org Invite] Auto-invite on user update failed for ${username}:`, err)
                        );
                    }
                }
            }
        }
    }
});
