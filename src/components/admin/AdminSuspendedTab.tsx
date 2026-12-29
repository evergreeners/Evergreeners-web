import { useState, useEffect, useCallback } from 'react';
import { ShieldAlert, RotateCcw, Loader2, RefreshCw, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { getApiUrl } from '@/lib/api-config';
import { toast } from 'sonner';

interface BackdatingStrikeEntry {
    detectedAt: string;
    month: string;
    dates: string[];
}

interface SuspendedUserRow {
    id: string;
    name: string;
    email: string;
    username: string | null;
    image: string | null;
    isSuspended: boolean;
    suspendedAt: string | null;
    suspendedReason: string | null;
    backdatingStrikeMonth: string | null;
    backdatingStrikeCount: number;
    backdatingStrikes: BackdatingStrikeEntry[] | null;
}

interface AdminSuspendedTabProps {
    token?: string | null;
}

export function AdminSuspendedTab({ token }: AdminSuspendedTabProps) {
    const [users, setUsers] = useState<SuspendedUserRow[]>([]);
    const [loading, setLoading] = useState(true);
    const [restoringId, setRestoringId] = useState<string | null>(null);

    const fetchUsers = useCallback(async () => {
        setLoading(true);
        try {
            const headers: HeadersInit = {};
            if (token) headers['Authorization'] = `Bearer ${token}`;

            const res = await fetch(getApiUrl('/api/admin/suspended-users'), {
                credentials: 'include',
                headers,
            });
            if (!res.ok) {
                throw new Error('Failed to load suspended accounts');
            }
            const data = await res.json();
            setUsers(Array.isArray(data.users) ? data.users : []);
        } catch (err: any) {
            toast.error(err?.message || 'Failed to load suspended accounts');
        } finally {
            setLoading(false);
        }
    }, [token]);

    useEffect(() => {
        void fetchUsers();
    }, [fetchUsers]);

    const handleRestore = async (user: SuspendedUserRow) => {
        setRestoringId(user.id);
        try {
            const headers: HeadersInit = { 'Content-Type': 'application/json' };
            if (token) headers['Authorization'] = `Bearer ${token}`;

            const res = await fetch(getApiUrl(`/api/admin/users/${user.id}/restore`), {
                method: 'POST',
                credentials: 'include',
                headers,
                body: JSON.stringify({}),
            });
            if (!res.ok) {
                const err = await res.json().catch(() => ({}));
                throw new Error(err?.message || 'Failed to restore account');
            }

            toast.success(`Restored @${user.username || user.name} and reset monthly strikes`);
            await fetchUsers();
        } catch (err: any) {
            toast.error(err?.message || 'Failed to restore account');
        } finally {
            setRestoringId(null);
        }
    };

    const suspendedUsers = users.filter((u) => u.isSuspended);
    const warnedUsers = users.filter((u) => !u.isSuspended && u.backdatingStrikeCount > 0);

    return (
        <div className="space-y-6">
            <div className="admin-section-header">
                <div>
                    <h2 className="admin-section-title">
                        <ShieldAlert size={20} className="inline mr-2 align-[-3px] text-red-400" />
                        Suspended Accounts &amp; Backdating Strikes
                    </h2>
                    <p className="text-sm text-zinc-400 mt-1">
                        Accounts with 3 backdating incidents in a single calendar month are automatically suspended. Restore them below to re-enable access and reset their monthly strike count.
                    </p>
                </div>
                <button
                    className="admin-btn-secondary"
                    onClick={() => void fetchUsers()}
                    disabled={loading}
                >
                    <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
                    Refresh
                </button>
            </div>

            {loading ? (
                <div className="flex items-center justify-center py-12 text-zinc-400">
                    <Loader2 size={20} className="animate-spin mr-2" />
                    Loading backdating enforcement status...
                </div>
            ) : (
                <>
                    {/* Suspended Accounts */}
                    <div className="space-y-3">
                        <h3 className="text-sm font-semibold uppercase tracking-wider text-red-400">
                            Suspended ({suspendedUsers.length})
                        </h3>
                        {suspendedUsers.length === 0 ? (
                            <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-6 text-center text-sm text-zinc-400">
                                <CheckCircle2 size={20} className="mx-auto mb-2 text-emerald-400" />
                                No suspended accounts right now.
                            </div>
                        ) : (
                            <div className="space-y-3">
                                {suspendedUsers.map((user) => (
                                    <div
                                        key={user.id}
                                        className="rounded-xl border border-red-500/30 bg-red-950/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                                    >
                                        <div className="space-y-1 min-w-0">
                                            <div className="flex items-center gap-2 flex-wrap">
                                                <span className="font-semibold text-white">{user.name}</span>
                                                {user.username && (
                                                    <span className="text-xs text-zinc-400">@{user.username}</span>
                                                )}
                                                <span className="text-xs px-2 py-0.5 rounded-full bg-red-500/20 text-red-300 border border-red-500/30">
                                                    Suspended ({user.backdatingStrikeCount}/3 in {user.backdatingStrikeMonth || '—'})
                                                </span>
                                            </div>
                                            <p className="text-xs text-zinc-400">{user.email}</p>
                                            {user.suspendedReason && (
                                                <p className="text-xs text-red-300/90">{user.suspendedReason}</p>
                                            )}
                                            {Array.isArray(user.backdatingStrikes) && user.backdatingStrikes.length > 0 && (
                                                <p className="text-xs text-zinc-400">
                                                    Flagged dates:{' '}
                                                    {user.backdatingStrikes
                                                        .slice(-3)
                                                        .map((s) => `${s.dates.join(', ')} (${s.detectedAt.slice(0, 10)})`)
                                                        .join(' · ')}
                                                </p>
                                            )}
                                        </div>

                                        <button
                                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-black font-semibold text-sm transition disabled:opacity-50 shrink-0"
                                            onClick={() => void handleRestore(user)}
                                            disabled={restoringId === user.id}
                                        >
                                            {restoringId === user.id ? (
                                                <Loader2 size={14} className="animate-spin" />
                                            ) : (
                                                <RotateCcw size={14} />
                                            )}
                                            Restore Account
                                        </button>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>

                    {/* Active Warnings (1 or 2 strikes) */}
                    {warnedUsers.length > 0 && (
                        <div className="space-y-3 pt-2">
                            <h3 className="text-sm font-semibold uppercase tracking-wider text-amber-400">
                                Monthly Warnings ({warnedUsers.length})
                            </h3>
                            <div className="space-y-2">
                                {warnedUsers.map((user) => (
                                    <div
                                        key={user.id}
                                        className="rounded-xl border border-amber-500/20 bg-amber-950/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                                    >
                                        <div className="space-y-1">
                                            <div className="flex items-center gap-2 flex-wrap">
                                                <AlertTriangle size={14} className="text-amber-400" />
                                                <span className="font-medium text-white">{user.name}</span>
                                                {user.username && (
                                                    <span className="text-xs text-zinc-400">@{user.username}</span>
                                                )}
                                                <span className="text-xs px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30">
                                                    {user.backdatingStrikeCount}/3 strikes ({user.backdatingStrikeMonth || '—'})
                                                </span>
                                            </div>
                                            <p className="text-xs text-zinc-400">{user.email}</p>
                                        </div>
                                        <button
                                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-700 hover:border-zinc-500 text-zinc-200 text-xs font-medium transition disabled:opacity-50 shrink-0"
                                            onClick={() => void handleRestore(user)}
                                            disabled={restoringId === user.id}
                                        >
                                            {restoringId === user.id ? (
                                                <Loader2 size={12} className="animate-spin" />
                                            ) : (
                                                <RotateCcw size={12} />
                                            )}
                                            Reset Strikes
                                        </button>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                </>
            )}
        </div>
    );
}
