export interface OmsSubNicheDefinition {
    id: string;
    label: string;
}

export interface OmsFocusDefinition {
    id: string;
    label: string;
    subNiches: ReadonlyArray<OmsSubNicheDefinition>;
}

export interface OmsNicheChoice {
    focusId: string;
    subNicheId: string;
    priority: number;
}

export type OmsMatchTier = 'sub_niche' | 'focus' | 'manual_override';

export const OMS_FOCUS_CATALOGUE: ReadonlyArray<OmsFocusDefinition> = [
    {
        id: 'tech_innovation',
        label: 'Tech & Innovation',
        subNiches: [
            { id: 'backend_systems', label: 'Backend & Systems' },
            { id: 'frontend_ui', label: 'Frontend & UI' },
            { id: 'mobile', label: 'Mobile' },
            { id: 'ai_data', label: 'AI & Data' },
            { id: 'devops_cloud', label: 'DevOps & Cloud' },
            { id: 'security', label: 'Security' },
        ],
    },
    {
        id: 'business_entrepreneurship',
        label: 'Business & Entrepreneurship',
        subNiches: [
            { id: 'startups_strategy', label: 'Startups & Strategy' },
            { id: 'product_management', label: 'Product Management' },
            { id: 'marketing_growth', label: 'Marketing & Growth' },
            { id: 'finance_economics', label: 'Finance & Economics' },
        ],
    },
    {
        id: 'knowledge_current_affairs',
        label: 'Knowledge & Current Affairs',
        subNiches: [
            { id: 'world_events_geopolitics', label: 'World Events & Geopolitics' },
            { id: 'history_society', label: 'History & Society' },
            { id: 'science_future', label: 'Science & Future' },
            { id: 'policy_law', label: 'Policy & Law' },
        ],
    },
    {
        id: 'psychology_relationships',
        label: 'Psychology & Relationships',
        subNiches: [
            { id: 'cognitive_behavioral', label: 'Cognitive & Behavioral' },
            { id: 'communication_leadership', label: 'Communication & Leadership' },
            { id: 'relationships_community', label: 'Relationships & Community' },
        ],
    },
    {
        id: 'personal_development_lifestyle',
        label: 'Personal Development & Lifestyle',
        subNiches: [
            { id: 'productivity_habits', label: 'Productivity & Habits' },
            { id: 'health_fitness', label: 'Health & Fitness' },
            { id: 'career_craft', label: 'Career & Craft' },
            { id: 'philosophy_mindset', label: 'Philosophy & Mindset' },
        ],
    },
    {
        id: 'culture_creativity',
        label: 'Culture & Creativity',
        subNiches: [
            { id: 'design_visual_arts', label: 'Design & Visual Arts' },
            { id: 'writing_storytelling', label: 'Writing & Storytelling' },
            { id: 'media_film', label: 'Media & Film' },
            { id: 'music_pop_culture', label: 'Music & Pop Culture' },
        ],
    },
];

const focusMap = new Map(OMS_FOCUS_CATALOGUE.map((f) => [f.id, f]));

export const OMS_MAX_NICHE_PRIORITIES = OMS_FOCUS_CATALOGUE.reduce(
    (sum, focus) => sum + focus.subNiches.length,
    0
);
const subNicheMap = new Map<string, { label: string; focusId: string }>();
for (const focus of OMS_FOCUS_CATALOGUE) {
    for (const sub of focus.subNiches) {
        subNicheMap.set(sub.id, { label: sub.label, focusId: focus.id });
    }
}

export function getFocusLabel(focusId: string | null | undefined): string {
    if (!focusId) return 'General';
    return focusMap.get(focusId)?.label ?? focusId;
}

export function getSubNicheLabel(subNicheId: string | null | undefined): string {
    if (!subNicheId) return '';
    return subNicheMap.get(subNicheId)?.label ?? subNicheId;
}

export function getMatchTierLabel(tier: OmsMatchTier | string | null | undefined): string {
    if (tier === 'sub_niche') return 'Exact Sub-Niche';
    if (tier === 'focus') return 'Shared Focus';
    if (tier === 'manual_override') return 'Admin Override';
    return 'Matched';
}
