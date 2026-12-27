import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Link2, Loader2, ShieldAlert } from 'lucide-react';
import { toast } from 'sonner';
import { OmsNav } from '@/components/oms/OmsNav';
import { Button } from '@/components/ui/button';
import { useSession } from '@/lib/auth-client';
import { omsApi } from '@/lib/omsApi';

export default function OmsInvite() {
    const [searchParams] = useSearchParams();
    const navigate = useNavigate();
    const { data: session, isPending } = useSession();
    const token = (searchParams.get('token') ?? '').trim();

    const [accepting, setAccepting] = useState(false);
    const [accepted, setAccepted] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const handleAccept = async () => {
        if (!token) {
            setError('Missing invite token.');
            return;
        }
        setAccepting(true);
        setError(null);
        try {
            await omsApi.acceptInvite({ token });
            setAccepted(true);
            toast.success('Evergreeners account linked to Open Minds Society.');
            setTimeout(() => navigate('/oms/season'), 1200);
        } catch (err: any) {
            const msg = err?.message || 'Unable to accept invite.';
            setError(msg);
            toast.error(msg);
        } finally {
            setAccepting(false);
        }
    };

    useEffect(() => {
        setError(null);
    }, [token]);

    return (
        <div className="font-oms min-h-screen bg-[#141413] text-[#F4F1EA]">
            <div className="mx-auto max-w-3xl px-5 py-8 sm:px-8 space-y-12">
                <OmsNav />

                <div className="rounded-2xl border border-white/[0.09] bg-[#1C1C1A]/80 p-8 sm:p-10 text-center space-y-5">
                    {!token ? (
                        <>
                            <ShieldAlert className="h-9 w-9 text-amber-400 mx-auto" />
                            <div className="space-y-1.5">
                                <h1 className="text-xl font-semibold text-white">Invalid Invite Link</h1>
                                <p className="text-sm text-zinc-400 max-w-md mx-auto">
                                    This OMS invitation link is missing a token. Ask an OMS admin to send a fresh invite.
                                </p>
                            </div>
                            <Link to="/oms">
                                <Button variant="outline" className="border-zinc-700 text-zinc-200">
                                    Return to OMS
                                </Button>
                            </Link>
                        </>
                    ) : isPending ? (
                        <div className="py-6 flex items-center justify-center gap-2 text-sm text-zinc-400">
                            <Loader2 className="h-4 w-4 animate-spin" />
                            Checking your Evergreeners session...
                        </div>
                    ) : !session?.user ? (
                        <>
                            <Link2 className="h-9 w-9 text-emerald-400 mx-auto" />
                            <div className="space-y-1.5">
                                <h1 className="text-xl font-semibold text-white">
                                    Link Your Evergreeners Account
                                </h1>
                                <p className="text-sm text-zinc-400 max-w-md mx-auto">
                                    Sign in with your existing Evergreeners account to accept this OMS invitation—no separate OMS signup required.
                                </p>
                            </div>
                            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                                <Link to={`/login?redirect=${encodeURIComponent(`/oms/invite?token=${token}`)}`}>
                                    <Button className="bg-emerald-500 text-black hover:bg-emerald-400">
                                        Sign In with Evergreeners
                                    </Button>
                                </Link>
                            </div>
                        </>
                    ) : accepted ? (
                        <>
                            <CheckCircle2 className="h-9 w-9 text-emerald-400 mx-auto" />
                            <div className="space-y-1.5">
                                <h1 className="text-xl font-semibold text-white">Account Linked</h1>
                                <p className="text-sm text-zinc-400 max-w-md mx-auto">
                                    Your Evergreeners account ({session.user.email}) is now connected to Open Minds Society. Redirecting to Season Hub...
                                </p>
                            </div>
                            <Link to="/oms/season">
                                <Button className="bg-emerald-500 text-black hover:bg-emerald-400">
                                    Open Season Hub
                                </Button>
                            </Link>
                        </>
                    ) : (
                        <>
                            <Link2 className="h-9 w-9 text-emerald-400 mx-auto" />
                            <div className="space-y-1.5">
                                <h1 className="text-xl font-semibold text-white">
                                    Accept OMS Invitation
                                </h1>
                                <p className="text-sm text-zinc-400 max-w-md mx-auto">
                                    Signed in as <strong className="text-zinc-200">{session.user.name}</strong> ({session.user.email}). Confirm below to link your Evergreeners account to OMS.
                                </p>
                            </div>
                            {error && (
                                <p className="text-xs text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg px-3 py-2 max-w-md mx-auto">
                                    {error}
                                </p>
                            )}
                            <div className="pt-1">
                                <Button
                                    onClick={handleAccept}
                                    disabled={accepting}
                                    className="bg-emerald-500 text-black hover:bg-emerald-400"
                                >
                                    {accepting ? 'Linking Account...' : 'Accept Invite & Enter OMS'}
                                </Button>
                            </div>
                        </>
                    )}
                </div>
            </div>
        </div>
    );
}
