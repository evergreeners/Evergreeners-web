import { getApiUrl } from '@/lib/api-config';

export const geminiService = {
    async analyzeRepoHealth(repoData: any, tree: any) {
        const missingItems: string[] = [];
        const files = tree?.tree?.map((t: any) => t.path) || [];

        if (!files.includes('.gitignore')) missingItems.push('.gitignore');
        if (!files.some((f: string) => f.toLowerCase().includes('readme'))) missingItems.push('README.md');
        if (!files.some((f: string) => f.toLowerCase().includes('license'))) missingItems.push('LICENSE');
        if (!files.some((f: string) => f.toLowerCase().includes('contributing'))) missingItems.push('CONTRIBUTING.md');

        try {
            const [owner, repo] = (repoData.full_name || `${repoData.owner?.login || 'user'}/${repoData.name}`).split('/');
            const res = await fetch(getApiUrl("/api/repo/analyze"), {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                credentials: "include",
                body: JSON.stringify({
                    owner,
                    repo,
                    repoInfo: repoData,
                    fileList: files,
                    recentCommits: [],
                }),
            });

            if (res.ok) {
                const data = await res.json();
                if (data.data) {
                    return {
                        score: data.data.score || 80,
                        insights: data.data.architectRead || "Architecture analysis complete.",
                        missingFiles: missingItems,
                    };
                }
            }
        } catch (backendErr) {
            console.warn("Backend repo audit unavailable, using local summary", backendErr);
        }

        return this.getMockHealthResponse(missingItems);
    },

    async generateSuggestions(repoData: any) {
        try {
            const [owner, repo] = (repoData.full_name || `${repoData.owner?.login || 'user'}/${repoData.name}`).split('/');
            const res = await fetch(getApiUrl("/api/repo/analyze"), {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                credentials: "include",
                body: JSON.stringify({
                    owner,
                    repo,
                    repoInfo: repoData,
                }),
            });

            if (res.ok) {
                const data = await res.json();
                if (Array.isArray(data.data?.actionItems) && data.data.actionItems.length > 0) {
                    return data.data.actionItems.map((item: any) => ({
                        title: item.title,
                        description: item.description,
                    }));
                }
            }
        } catch {
            // fallback
        }

        return this.getMockSuggestions();
    },

    async autoWriteDocumentation(repoContext: any, manifestContent: string, type: 'readme' | 'contributing' | 'issue_template') {
        try {
            const res = await fetch(getApiUrl("/api/repo/generate-docs"), {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                credentials: "include",
                body: JSON.stringify({
                    name: repoContext?.name,
                    description: repoContext?.description,
                    language: repoContext?.language,
                    manifestContent,
                    type,
                }),
            });
            if (res.ok) {
                const data = await res.json();
                if (typeof data.content === 'string' && data.content.trim()) {
                    return data.content;
                }
            }
        } catch (e) {
            console.warn("Backend doc generation unavailable, using template", e);
        }

        return this.getMockDocumentation(type);
    },

    getMockHealthResponse(missingItems: string[] = []) {
        return {
            score: 75,
            insights: "The repository lacks some core standard files, but looks solid otherwise.",
            missingFiles: missingItems.length > 0 ? missingItems : [".gitignore", "LICENSE", "README.md"]
        };
    },

    getMockSuggestions() {
        return [
            { title: 'Add a .gitignore', description: 'Create a .gitignore file to prevent accidentially committing generated files.' },
            { title: 'Update README', description: 'Expand your README with setup instructions.' },
            { title: 'Fix Dependabot Alerts', description: 'Enable dependabot and update outdated packages.' }
        ];
    },

    getMockDocumentation(type: string) {
        if (type === 'readme') return "# Project Title\\n\\n## Overview\\n\\nThis is a generated README.";
        if (type === 'contributing') return "# Contributing Guidelines\\n\\nPlease fork the repository and open a PR.";
        return "## Issue Report\\n\\n**Describe the bug:**";
    }
};
