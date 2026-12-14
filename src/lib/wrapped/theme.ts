// ─── Year Wrap theming ────────────────────────────────────────────────────────

export interface ArchetypeAccent {
    primary: string;
    secondary: string;
    glow: string;
}

/** Accent colours per archetype. Used by the story and the share card. */
export const ARCHETYPE_ACCENTS: Record<string, ArchetypeAccent> = {
    evergreen: { primary: '#4ade80', secondary: '#14532d', glow: 'rgba(74, 222, 128, 0.30)' },
    streak_keeper: { primary: '#fb923c', secondary: '#7c2d12', glow: 'rgba(251, 146, 60, 0.28)' },
    daily_gardener: { primary: '#34d399', secondary: '#064e3b', glow: 'rgba(52, 211, 153, 0.28)' },
    collaborator: { primary: '#38bdf8', secondary: '#0c4a6e', glow: 'rgba(56, 189, 248, 0.28)' },
    monsoon: { primary: '#818cf8', secondary: '#312e81', glow: 'rgba(129, 140, 248, 0.28)' },
    comeback: { primary: '#fbbf24', secondary: '#78350f', glow: 'rgba(251, 191, 36, 0.26)' },
    grower: { primary: '#a3e635', secondary: '#365314', glow: 'rgba(163, 230, 53, 0.26)' },
    seedling: { primary: '#6ee7b7', secondary: '#064e3b', glow: 'rgba(110, 231, 183, 0.24)' },
    cultivator: { primary: '#22c55e', secondary: '#14532d', glow: 'rgba(34, 197, 94, 0.26)' },
};

export function accentForArchetype(id: string | undefined): ArchetypeAccent {
    return ARCHETYPE_ACCENTS[id || 'cultivator'] || ARCHETYPE_ACCENTS.cultivator;
}

export interface ShareTheme {
    id: 'forest' | 'midnight' | 'sunrise';
    name: string;
    from: string;
    to: string;
    accent: string;
    ink: string;
    muted: string;
    card: string;
}

export const SHARE_THEMES: ShareTheme[] = [
    {
        id: 'forest',
        name: 'Forest',
        from: '#000000',
        to: '#052e16',
        accent: '#4ade80',
        ink: '#ffffff',
        muted: '#86efac',
        card: '#07130c',
    },
    {
        id: 'midnight',
        name: 'Midnight',
        from: '#050510',
        to: '#1e1b4b',
        accent: '#818cf8',
        ink: '#ffffff',
        muted: '#c7d2fe',
        card: '#0b0a1f',
    },
    {
        id: 'sunrise',
        name: 'Sunrise',
        from: '#1a0b05',
        to: '#7c2d12',
        accent: '#fb923c',
        ink: '#fff7ed',
        muted: '#fed7aa',
        card: '#2b1208',
    },
];

export function shareTheme(id: string | undefined): ShareTheme {
    return SHARE_THEMES.find((theme) => theme.id === id) || SHARE_THEMES[0];
}
