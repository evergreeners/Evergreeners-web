// ─── Year Wrap theming ────────────────────────────────────────────────────────

export interface ArchetypeAccent {
    primary: string;
    secondary: string;
    glow: string;
}

/** Accent colours per archetype. Used by the story and the share card. */
export const ARCHETYPE_ACCENTS: Record<string, ArchetypeAccent> = {
    constant: { primary: '#4ade80', secondary: '#14532d', glow: 'rgba(74, 222, 128, 0.30)' },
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

// ─── Story scenes ────────────────────────────────────────────────────────────
// Every slide owns a backdrop so the story never feels like one long template.

export type SceneId =
    | 'dawn'
    | 'signal'
    | 'orbit'
    | 'ember'
    | 'constellation'
    | 'terrace'
    | 'rhythm'
    | 'peak'
    | 'prism'
    | 'archive'
    | 'flow'
    | 'spotlight'
    | 'twin'
    | 'mirror'
    | 'chorus'
    | 'friends'
    | 'arena'
    | 'garden'
    | 'tunnel'
    | 'rise'
    | 'crest'
    | 'vault'
    | 'finale';

export interface ScenePalette {
    from: string;
    to: string;
    accent: string;
    secondary: string;
    ink: string;
    muted: string;
}

export const SCENE_PALETTES: Record<SceneId, ScenePalette> = {
    dawn: { from: '#040a06', to: '#0f3320', accent: '#4ade80', secondary: '#166534', ink: '#f7fff9', muted: '#9bd8b0' },
    signal: { from: '#04120c', to: '#072a1c', accent: '#86efac', secondary: '#15803d', ink: '#f2fff7', muted: '#8fd3a8' },
    orbit: { from: '#05170f', to: '#0b3b26', accent: '#34d399', secondary: '#0f766e', ink: '#ecfdf5', muted: '#8ed7bd' },
    ember: { from: '#170702', to: '#481505', accent: '#fb923c', secondary: '#9a3412', ink: '#fff8f0', muted: '#fbc7a1' },
    constellation: { from: '#05060f', to: '#12194a', accent: '#7dd3fc', secondary: '#4338ca', ink: '#f5f8ff', muted: '#a9bfe7' },
    terrace: { from: '#0a0f04', to: '#20320a', accent: '#a3e635', secondary: '#4d7c0f', ink: '#f8ffe9', muted: '#c3d99a' },
    rhythm: { from: '#07110f', to: '#0d302a', accent: '#2dd4bf', secondary: '#0f766e', ink: '#effffb', muted: '#9bd5cc' },
    peak: { from: '#0a0a11', to: '#242440', accent: '#c4b5fd', secondary: '#5b21b6', ink: '#f7f5ff', muted: '#b9b2d6' },
    prism: { from: '#07060c', to: '#241339', accent: '#e879f9', secondary: '#86198f', ink: '#fdf4ff', muted: '#d4b3dd' },
    archive: { from: '#0b0905', to: '#2c1e0a', accent: '#fcd34d', secondary: '#a16207', ink: '#fffaf0', muted: '#dcc59a' },
    flow: { from: '#041018', to: '#0b2f42', accent: '#38bdf8', secondary: '#0369a1', ink: '#f0fbff', muted: '#9dc7d9' },
    spotlight: { from: '#0a0704', to: '#2e1706', accent: '#fbbf24', secondary: '#b45309', ink: '#fff9ee', muted: '#dfc299' },
    twin: { from: '#060a0c', to: '#1b2529', accent: '#5eead4', secondary: '#0f766e', ink: '#f2fbfa', muted: '#9fb8b8' },
    mirror: { from: '#0a0710', to: '#201235', accent: '#a78bfa', secondary: '#6d28d9', ink: '#faf7ff', muted: '#bcb0d8' },
    chorus: { from: '#0a050f', to: '#2d0f38', accent: '#f0abfc', secondary: '#a21caf', ink: '#fff5ff', muted: '#d6b3db' },
    friends: { from: '#100618', to: '#351142', accent: '#f472b6', secondary: '#9d174d', ink: '#fff5fb', muted: '#ebb8d2' },
    arena: { from: '#0c0804', to: '#3d1f04', accent: '#fbbf24', secondary: '#b45309', ink: '#fffaef', muted: '#dcc099' },
    garden: { from: '#03110a', to: '#0d3d1f', accent: '#4ade80', secondary: '#15803d', ink: '#f4fff8', muted: '#9cd6b1' },
    tunnel: { from: '#050608', to: '#151c27', accent: '#94a3b8', secondary: '#334155', ink: '#f1f5f9', muted: '#a7b4c4' },
    rise: { from: '#061207', to: '#1e3d12', accent: '#bef264', secondary: '#4d7c0f', ink: '#faffef', muted: '#c3d9a0' },
    crest: { from: '#07110b', to: '#123726', accent: '#4ade80', secondary: '#166534', ink: '#f4fff8', muted: '#9dd6b2' },
    vault: { from: '#08080d', to: '#26263a', accent: '#facc15', secondary: '#a16207', ink: '#fffdf3', muted: '#c8c1a4' },
    finale: { from: '#0b0508', to: '#361122', accent: '#fb7185', secondary: '#9f1239', ink: '#fff5f7', muted: '#e3b3c0' },
};

export function scenePalette(scene: SceneId): ScenePalette {
    return SCENE_PALETTES[scene] || SCENE_PALETTES.dawn;
}
