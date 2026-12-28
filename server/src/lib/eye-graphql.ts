const GITHUB_LOGIN_REGEX = /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/;
const MAX_EYE_SUGGESTION_BATCH = 40;

export function isValidGitHubLogin(login: unknown): login is string {
    return typeof login === 'string' && GITHUB_LOGIN_REGEX.test(login);
}

export interface EyeSuggestionsGraphQLPayload {
    query: string;
    variables: Record<string, string>;
}

/**
 * Builds a parameterized GitHub GraphQL query for batch-fetching contribution
 * activity using GraphQL variables (never interpolating usernames into query text).
 */
export function buildEyeSuggestionsGraphQLQuery(
    rawLogins: unknown[],
    maxBatch: number = MAX_EYE_SUGGESTION_BATCH
): EyeSuggestionsGraphQLPayload | null {
    const validLogins: string[] = [];
    const seen = new Set<string>();

    for (const candidate of rawLogins) {
        if (!isValidGitHubLogin(candidate)) continue;
        const lower = candidate.toLowerCase();
        if (seen.has(lower)) continue;
        seen.add(lower);
        validLogins.push(candidate);
        if (validLogins.length >= maxBatch) break;
    }

    if (validLogins.length === 0) {
        return null;
    }

    const varDecls: string[] = [];
    const fragments: string[] = [];
    const variables: Record<string, string> = {};

    validLogins.forEach((login, index) => {
        const varName = `u${index}`;
        varDecls.push(`$${varName}: String!`);
        fragments.push(
            `${varName}: user(login: $${varName}) { login contributionsCollection { contributionCalendar { weeks { contributionDays { contributionCount } } } } }`
        );
        variables[varName] = login;
    });

    const query = `query(${varDecls.join(', ')}) {\n${fragments.join('\n')}\n}`;
    return { query, variables };
}
