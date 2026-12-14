import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
    AlertTriangle,
    CheckCircle2,
    ExternalLink,
    Eye,
    EyeOff,
    Grid,
    Loader2,
    Mail,
    Rocket,
    Save,
    Send,
    Sparkles,
} from 'lucide-react';
import { toast } from 'sonner';
import { getApiUrl } from '@/lib/api-config';
import { buildCommitGridMatrix } from '@/lib/commit-grid';

interface WrappedRelease {
    year: number;
    isLive: boolean;
    launchedAt: string | null;
    emailSubject: string;
    emailBody: string;
    emailedAt: string | null;
    emailedCount: number;
    updatedAt: string | null;
}

interface AdminWrappedTabProps {
    token?: string;
    adminEmail?: string | null;
}

export function AdminWrappedTab({ token, adminEmail }: AdminWrappedTabProps) {
    const currentYear = new Date().getUTCFullYear();
    const [year, setYear] = useState(currentYear);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [testing, setTesting] = useState(false);
    const [launching, setLaunching] = useState(false);
    const [confirmOpen, setConfirmOpen] = useState(false);
    const [sendEmailsOnLaunch, setSendEmailsOnLaunch] = useState(true);

    const [release, setRelease] = useState<WrappedRelease | null>(null);
    const [stats, setStats] = useState({ snapshotCount: 0, userCount: 0 });
    const [subject, setSubject] = useState('');
    const [body, setBody] = useState('');
    const [testEmail, setTestEmail] = useState(adminEmail || '');
    const [gridEnabled, setGridEnabled] = useState(true);
    const [gridText, setGridText] = useState(String(currentYear));
    const [gridRepoTag, setGridRepoTag] = useState(`● git://evergreeners/wrap-${currentYear}`);
    const [gridSubBadge, setGridSubBadge] = useState('23 moments');
    const [gridFooterNote, setGridFooterNote] = useState('your Garden and your GitHub');

    useEffect(() => {
        setGridText(String(year));
        setGridRepoTag(`● git://evergreeners/wrap-${year}`);
    }, [year]);

    useEffect(() => {
        if (adminEmail && !testEmail) setTestEmail(adminEmail);
    }, [adminEmail, testEmail]);

    const authHeaders = useCallback((): Record<string, string> => {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (token) headers.Authorization = `Bearer ${token}`;
        return headers;
    }, [token]);

    const loadRelease = useCallback(async () => {
        setLoading(true);
        try {
            const res = await fetch(getApiUrl(`/api/admin/wrapped?year=${year}`), {
                headers: authHeaders(),
                credentials: 'include',
            });
            const data = await res.json();
            if (!res.ok || !data.success) {
                throw new Error(data.error || 'Failed to load Year Wrap settings');
            }
            setRelease(data.release);
            setStats(data.stats || { snapshotCount: 0, userCount: 0 });
            setSubject(data.release.emailSubject || '');
            setBody(data.release.emailBody || '');
        } catch (err: any) {
            toast.error(err.message || 'Could not load Year Wrap admin settings');
        } finally {
            setLoading(false);
        }
    }, [authHeaders, year]);

    useEffect(() => {
        void loadRelease();
    }, [loadRelease]);

    async function toggleLive() {
        if (!release || saving) return;
        const nextLive = !release.isLive;
        setSaving(true);
        try {
            const res = await fetch(getApiUrl('/api/admin/wrapped'), {
                method: 'PATCH',
                headers: authHeaders(),
                credentials: 'include',
                body: JSON.stringify({ year, isLive: nextLive }),
            });
            const data = await res.json();
            if (!res.ok || !data.success) throw new Error(data.error || 'Failed to update status');
            setRelease(data.release);
            toast.success(
                nextLive
                    ? `${year} Year Wrap is now LIVE for everyone in real time.`
                    : `${year} Year Wrap is now hidden from users.`,
            );
        } catch (err: any) {
            toast.error(err.message || 'Could not toggle Year Wrap visibility');
        } finally {
            setSaving(false);
        }
    }

    async function saveDraft() {
        if (saving) return;
        setSaving(true);
        try {
            const res = await fetch(getApiUrl('/api/admin/wrapped'), {
                method: 'PATCH',
                headers: authHeaders(),
                credentials: 'include',
                body: JSON.stringify({
                    year,
                    emailSubject: subject,
                    emailBody: body,
                }),
            });
            const data = await res.json();
            if (!res.ok || !data.success) throw new Error(data.error || 'Failed to save draft');
            setRelease(data.release);
            toast.success('Email template saved');
        } catch (err: any) {
            toast.error(err.message || 'Could not save email draft');
        } finally {
            setSaving(false);
        }
    }

    async function sendTestEmail() {
        if (testing) return;
        setTesting(true);
        try {
            const res = await fetch(getApiUrl('/api/admin/wrapped/test-email'), {
                method: 'POST',
                headers: authHeaders(),
                credentials: 'include',
                body: JSON.stringify({
                    year,
                    subject,
                    body,
                    toEmail: testEmail.trim() || undefined,
                    commitGrid: {
                        enabled: gridEnabled,
                        text: gridText,
                        repoTag: gridRepoTag,
                        subBadge: gridSubBadge,
                        footerNote: gridFooterNote,
                    },
                }),
            });
            const data = await res.json();
            if (!res.ok || !data.success) throw new Error(data.error || 'Failed to send test email');
            toast.success(`Test email sent to ${data.to}`);
        } catch (err: any) {
            toast.error(err.message || 'Could not send test email');
        } finally {
            setTesting(false);
        }
    }

    async function handleConfirmLaunch() {
        if (launching) return;
        setLaunching(true);
        try {
            const res = await fetch(getApiUrl('/api/admin/wrapped/launch'), {
                method: 'POST',
                headers: authHeaders(),
                credentials: 'include',
                body: JSON.stringify({
                    year,
                    subject,
                    body,
                    sendEmails: sendEmailsOnLaunch,
                    commitGrid: {
                        enabled: gridEnabled,
                        text: gridText,
                        repoTag: gridRepoTag,
                        subBadge: gridSubBadge,
                        footerNote: gridFooterNote,
                    },
                }),
            });
            const data = await res.json();
            if (!res.ok || !data.success) throw new Error(data.error || 'Failed to launch Year Wrap');
            setRelease(data.release);
            setConfirmOpen(false);
            if (sendEmailsOnLaunch) {
                toast.success(
                    `${year} Year Wrap is LIVE! Sent ${data.sentCount} email${data.sentCount === 1 ? '' : 's'}${data.failedCount ? ` (${data.failedCount} failed)` : ''}.`,
                );
            } else {
                toast.success(`${year} Year Wrap is now LIVE for everyone!`);
            }
        } catch (err: any) {
            toast.error(err.message || 'Launch failed');
        } finally {
            setLaunching(false);
        }
    }

    const years = [currentYear - 1, currentYear, currentYear + 1];

    return (
        <div className="space-y-6">
            {/* Top summary & controls */}
            <div className="admin-card p-5 sm:p-6">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                        <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-widest text-primary">
                            <Sparkles size={14} />
                            Yearly Wrap Control
                        </div>
                        <h2 className="mt-1 text-xl font-bold text-white">
                            {year} Year Wrap Release
                        </h2>
                        <p className="mt-1 text-sm text-zinc-400">
                            Hidden from regular users until you toggle it live or launch it below. Admins can always preview.
                        </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <select
                            aria-label="Wrap year"
                            value={year}
                            onChange={(e) => setYear(Number(e.target.value))}
                            className="rounded-lg border border-white/10 bg-black/50 px-3 py-2 text-sm font-semibold text-white"
                        >
                            {years.map((y) => (
                                <option key={y} value={y}>{y}</option>
                            ))}
                        </select>
                        <Link
                            to={`/wrapped/${year}`}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-white hover:bg-white/10"
                        >
                            Preview <ExternalLink size={13} />
                        </Link>
                    </div>
                </div>

                {loading ? (
                    <div className="mt-6 flex items-center gap-2 text-sm text-zinc-400">
                        <Loader2 size={16} className="animate-spin" /> Loading release state…
                    </div>
                ) : (
                    <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
                        <div className="rounded-xl border border-white/10 bg-black/40 p-4">
                            <p className="text-[11px] font-mono uppercase tracking-wider text-zinc-400">Visibility</p>
                            <div className="mt-2 flex items-center justify-between gap-2">
                                <span
                                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold ${
                                        release?.isLive
                                            ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                                            : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                                    }`}
                                >
                                    {release?.isLive ? <Eye size={13} /> : <EyeOff size={13} />}
                                    {release?.isLive ? 'LIVE' : 'HIDDEN'}
                                </span>
                                <button
                                    type="button"
                                    disabled={saving}
                                    onClick={toggleLive}
                                    className="rounded-lg border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20 disabled:opacity-50"
                                >
                                    {release?.isLive ? 'Hide' : 'Go Live'}
                                </button>
                            </div>
                        </div>

                        <div className="rounded-xl border border-white/10 bg-black/40 p-4">
                            <p className="text-[11px] font-mono uppercase tracking-wider text-zinc-400">Generated Wraps</p>
                            <p className="mt-2 text-2xl font-black text-white">{stats.snapshotCount}</p>
                            <p className="text-xs text-zinc-500">snapshots cached for {year}</p>
                        </div>

                        <div className="rounded-xl border border-white/10 bg-black/40 p-4">
                            <p className="text-[11px] font-mono uppercase tracking-wider text-zinc-400">Email Recipients</p>
                            <p className="mt-2 text-2xl font-black text-white">{stats.userCount}</p>
                            <p className="text-xs text-zinc-500">
                                {release?.emailedAt
                                    ? `Last sent ${release.emailedCount} on ${new Date(release.emailedAt).toLocaleDateString()}`
                                    : 'Not broadcast yet'}
                            </p>
                        </div>
                    </div>
                )}
            </div>

            {/* Editable email composer + test send + launch */}
            <div className="admin-card p-5 sm:p-6">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                        <h3 className="flex items-center gap-2 text-base font-bold text-white">
                            <Mail size={16} className="text-primary" />
                            Announcement Email
                        </h3>
                        <p className="mt-0.5 text-xs text-zinc-400">
                            Placeholders: <code className="text-primary">{'{{name}}'}</code>,{' '}
                            <code className="text-primary">{'{{year}}'}</code>,{' '}
                            <code className="text-primary">{'{{wrapUrl}}'}</code>
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={saveDraft}
                        disabled={saving || loading}
                        className="inline-flex items-center gap-1.5 self-start rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/10 disabled:opacity-50"
                    >
                        <Save size={13} /> Save Draft
                    </button>
                </div>

                <div className="mt-4 space-y-4">
                    <div>
                        <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-zinc-300">
                            Subject
                        </label>
                        <input
                            type="text"
                            value={subject}
                            onChange={(e) => setSubject(e.target.value)}
                            className="admin-input w-full"
                            placeholder={`Your ${year} Evergreeners Year Wrap is ready`}
                        />
                    </div>

                    <div>
                        <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-zinc-300">
                            Email Body
                        </label>
                        <textarea
                            rows={7}
                            value={body}
                            onChange={(e) => setBody(e.target.value)}
                            className="admin-input w-full font-mono text-xs leading-relaxed"
                            placeholder="Write the email sent to every Evergreener..."
                        />
                    </div>

                    {/* Pixel Heatmap Grid */}
                    <div className="rounded-xl border border-emerald-500/20 bg-black/50 p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-300">
                                <Grid size={14} />
                                Pixel Heatmap Grid
                            </div>
                            <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-300">
                                <input
                                    type="checkbox"
                                    checked={gridEnabled}
                                    onChange={(e) => setGridEnabled(e.target.checked)}
                                    className="h-4 w-4 accent-emerald-400"
                                />
                                Include in email
                            </label>
                        </div>

                        {gridEnabled && (
                            <div className="mt-4 space-y-4">
                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                                    <div>
                                        <label className="mb-1 block text-[10px] font-mono uppercase text-zinc-400">Grid Text</label>
                                        <input
                                            type="text"
                                            maxLength={40}
                                            value={gridText}
                                            onChange={(e) => setGridText(e.target.value.toUpperCase())}
                                            className="admin-input w-full font-mono text-xs"
                                        />
                                    </div>
                                    <div>
                                        <label className="mb-1 block text-[10px] font-mono uppercase text-zinc-400">Repo Tag</label>
                                        <input
                                            type="text"
                                            value={gridRepoTag}
                                            onChange={(e) => setGridRepoTag(e.target.value)}
                                            className="admin-input w-full font-mono text-xs"
                                        />
                                    </div>
                                    <div>
                                        <label className="mb-1 block text-[10px] font-mono uppercase text-zinc-400">Sub Badge</label>
                                        <input
                                            type="text"
                                            value={gridSubBadge}
                                            onChange={(e) => setGridSubBadge(e.target.value)}
                                            className="admin-input w-full font-mono text-xs"
                                        />
                                    </div>
                                    <div>
                                        <label className="mb-1 block text-[10px] font-mono uppercase text-zinc-400">Footer Note</label>
                                        <input
                                            type="text"
                                            value={gridFooterNote}
                                            onChange={(e) => setGridFooterNote(e.target.value)}
                                            className="admin-input w-full font-mono text-xs"
                                        />
                                    </div>
                                </div>

                                {/* Live Pixel Grid Preview */}
                                <div className="overflow-x-auto rounded-xl border border-emerald-500/20 bg-[#050b07] p-3">
                                    <div className="mb-2 flex items-center justify-between text-[10px] font-mono">
                                        <span className="text-emerald-400">{gridRepoTag}</span>
                                        <span className="text-zinc-500">{gridSubBadge}</span>
                                    </div>
                                    <div className="inline-flex flex-col gap-[3px]">
                                        {buildCommitGridMatrix(gridText || String(year)).map((row, rIdx) => (
                                            <div key={rIdx} className="flex gap-[3px]">
                                                {row.map((cell, cIdx) => (
                                                    <span
                                                        key={cIdx}
                                                        className="h-2.5 w-2.5 rounded-[2px]"
                                                        style={{
                                                            backgroundColor: cell ? '#4ade80' : '#0f2417',
                                                            boxShadow: cell ? '0 0 6px rgba(74,222,128,0.4)' : 'none',
                                                        }}
                                                    />
                                                ))}
                                            </div>
                                        ))}
                                    </div>
                                    <p className="mt-2 text-right font-mono text-[10px] text-zinc-500">{gridFooterNote}</p>
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Test send to self + Launch action */}
                    <div className="flex flex-col gap-4 border-t border-white/10 pt-4 sm:flex-row sm:items-end sm:justify-between">
                        <div className="flex flex-1 flex-col gap-2 sm:max-w-md">
                            <label className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                                Preview in your inbox
                            </label>
                            <div className="flex flex-col gap-2 sm:flex-row">
                                <input
                                    type="email"
                                    value={testEmail}
                                    onChange={(e) => setTestEmail(e.target.value)}
                                    className="admin-input flex-1"
                                    placeholder="your@email.com"
                                />
                                <button
                                    type="button"
                                    onClick={sendTestEmail}
                                    disabled={testing || loading}
                                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-4 py-2 text-xs font-semibold text-white hover:bg-white/20 disabled:opacity-50"
                                >
                                    {testing ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                                    Send Test to Me
                                </button>
                            </div>
                        </div>

                        <button
                            type="button"
                            onClick={() => setConfirmOpen(true)}
                            disabled={loading || launching}
                            className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-bold text-black transition hover:brightness-110 disabled:opacity-50"
                        >
                            <Rocket size={16} />
                            Send Year Wrap
                        </button>
                    </div>
                </div>
            </div>

            {/* Confirmation Modal */}
            {confirmOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
                    <div className="w-full max-w-md rounded-2xl border border-white/15 bg-zinc-950 p-6 shadow-2xl">
                        <div className="flex items-start gap-3">
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">
                                <AlertTriangle size={20} />
                            </div>
                            <div>
                                <h4 className="text-lg font-bold text-white">
                                    Launch {year} Year Wrap?
                                </h4>
                                <p className="mt-1 text-sm text-zinc-400">
                                    This will immediately make the {year} Year Wrap visible to all Evergreeners in real time.
                                </p>
                            </div>
                        </div>

                        <label className="mt-5 flex cursor-pointer items-start gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3">
                            <input
                                type="checkbox"
                                checked={sendEmailsOnLaunch}
                                onChange={(e) => setSendEmailsOnLaunch(e.target.checked)}
                                className="mt-0.5 h-4 w-4 accent-emerald-400"
                            />
                            <span className="text-xs leading-relaxed text-zinc-300">
                                Also send the announcement email to{' '}
                                <strong className="text-white">{stats.userCount}</strong> registered Evergreeners.
                            </span>
                        </label>

                        <div className="mt-6 flex items-center justify-end gap-2">
                            <button
                                type="button"
                                disabled={launching}
                                onClick={() => setConfirmOpen(false)}
                                className="rounded-lg border border-white/15 px-4 py-2 text-xs font-semibold text-zinc-300 hover:bg-white/5"
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                disabled={launching}
                                onClick={handleConfirmLaunch}
                                className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-xs font-bold text-black hover:brightness-110 disabled:opacity-50"
                            >
                                {launching ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
                                {launching ? 'Launching…' : 'Confirm & Send'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
