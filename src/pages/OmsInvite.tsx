import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Download, Link2, ShieldAlert } from 'lucide-react';
import { toast } from 'sonner';
import { OmsNav } from '@/components/oms/OmsNav';
import { EvergreenersLoader } from '@/components/oms/EvergreenersLoader';
import {
    exportOmsBadgePng,
    OmsMemberPassBadge,
    type OmsBadgeUser,
} from '@/components/oms/OmsMemberPassBadge';
import { GlyphMoundTextReveal } from '@/components/ui/glyph-mound-voice-input';
import { SlideActionButton } from '@/components/ui/slide-action-button';
import { Button } from '@/components/ui/button';
import { useSession } from '@/lib/auth-client';
import { omsApi } from '@/lib/omsApi';
import { getOmsRoutePath } from '@/lib/omsSubdomain';

const LeInviteOpening = lazy(() => import('@/components/ui/le-invite-scroll-to-unwrap'));

export default function OmsInvite() {
    const [searchParams] = useSearchParams();
    const navigate = useNavigate();
    const { data: session, isPending } = useSession();
    const token = (searchParams.get('token') ?? '').trim();
    const isPreview = searchParams.get('preview') === '1' || searchParams.get('demo') === '1';
    const isUnwrapPreview = searchParams.get('unwrap') === '1';

    const [accepting, setAccepting] = useState(false);
    const [accepted, setAccepted] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [introDone, setIntroDone] = useState(false);
    const [downloading, setDownloading] = useState(false);
    const badgeFrontRef = useRef<HTMLDivElement | null>(null);

    const user = session?.user as OmsBadgeUser | undefined;

    const showEnvelopeUnwrap = Boolean(user && !accepted && (!isPreview || isUnwrapPreview));
    const showWelcome = Boolean(user && (accepted || (isPreview && !isUnwrapPreview)));

    useEffect(() => {
        if (!showWelcome) {
            setIntroDone(false);
            return;
        }
        const timer = setTimeout(() => setIntroDone(true), 1900);
        return () => clearTimeout(timer);
    }, [showWelcome]);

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

    const initials = getInitials(user?.name);

    const handleDownloadBadge = async () => {
        setDownloading(true);
        await exportOmsBadgePng(badgeFrontRef.current, user);
        setDownloading(false);
    };

    return (
        <div className="font-oms min-h-screen bg-black text-zinc-100">
            <div className="mx-auto w-full max-w-[1440px] px-4 pt-6 sm:px-8 lg:px-10 pb-16">
                <OmsNav minimal />

                {!token && !isPreview ? (
                    <div className="mt-10 mx-auto max-w-xl rounded-2xl border border-white/15 bg-[#0B0B0B] p-8 sm:p-10 text-center space-y-5">
                        <ShieldAlert className="h-9 w-9 text-amber-400 mx-auto" />
                        <div className="space-y-1.5">
                            <h1 className="text-xl font-bold text-white">Invalid Invite Link</h1>
                            <p className="text-sm text-zinc-400">
                                This OMS invitation link is missing a token. Ask an OMS admin to send a fresh invite.
                            </p>
                        </div>
                        <Link to={getOmsRoutePath('/oms/season')}>
                            <Button variant="outline" className="border-white/15">
                                Go to OMS
                            </Button>
                        </Link>
                    </div>
                ) : isPending ? (
                    <EvergreenersLoader label="Checking your Evergreeners session" />
                ) : !user ? (
                    <div className="mt-10 mx-auto max-w-xl rounded-2xl border border-white/15 bg-[#0B0B0B] p-8 sm:p-10 text-center space-y-5">
                        <Link2 className="h-9 w-9 text-primary mx-auto" />
                        <div className="space-y-1.5">
                            <h1 className="text-2xl font-bold text-white">
                                Sign in to Evergreeners first
                            </h1>
                            <p className="text-sm text-zinc-400">
                                You have been invited to Open Minds Society. Sign in with your existing Evergreeners account to claim your OMS member pass.
                            </p>
                        </div>
                        <Link
                            to={`/login?redirect=${encodeURIComponent(
                                `${getOmsRoutePath('/oms/invite')}?token=${token}`
                            )}`}
                        >
                            <Button className="font-semibold">
                                Sign In with Evergreeners
                            </Button>
                        </Link>
                    </div>
                ) : showEnvelopeUnwrap ? (
                    <div className="-mx-4 sm:-mx-8 lg:-mx-10 mt-4">
                        <Suspense fallback={<EvergreenersLoader className="py-24" />}>
                            <LeInviteOpening
                                theme="dark"
                                headline={
                                    <>
                                        You&apos;re invited,
                                        <br />
                                        {user.name?.split(' ')[0] || 'Member'}.
                                    </>
                                }
                                message="Your Evergreeners account has been selected for Open Minds Society. Unseal this invitation to link your account and claim your member pass."
                                signature="Evergreeners Circle · Open Minds Society"
                                actions={
                                    <div className="space-y-2">
                                        {error && (
                                            <p className="text-xs text-red-600 bg-red-500/10 border border-red-500/20 rounded-lg px-3 py-1.5">
                                                {error}
                                            </p>
                                        )}
                                        <button
                                            type="button"
                                            onClick={() => {
                                                if (isPreview && !token) {
                                                    setAccepted(true);
                                                    return;
                                                }
                                                void handleAccept();
                                            }}
                                            disabled={accepting}
                                            className="inline-flex items-center justify-center rounded-lg bg-[#090b0a] border border-emerald-500 px-5 py-2.5 text-xs font-semibold uppercase tracking-wider text-white hover:bg-emerald-950 transition-colors disabled:opacity-50"
                                        >
                                            {accepting ? 'Claiming Pass...' : 'Accept & Claim Pass →'}
                                        </button>
                                    </div>
                                }
                            />
                        </Suspense>
                    </div>
                ) : (
                    <>
                        <AnimatePresence mode="wait">
                            {!introDone ? (
                                <motion.div
                                    key="oms-dramatic-intro"
                                    initial={{ opacity: 0 }}
                                    animate={{ opacity: 1 }}
                                    exit={{ opacity: 0, scale: 0.97 }}
                                    transition={{ duration: 0.45 }}
                                    onClick={() => setIntroDone(true)}
                                    className="fixed inset-0 z-50 bg-black flex flex-col items-center justify-center gap-6 px-6 text-center cursor-pointer"
                                >
                                    <div className="loader-logo">
                                        <div className="loader-ring" />
                                        <div className="loader-ring" />
                                        <div className="loader-ring" />
                                        <div className="loader-dot" />
                                    </div>
                                    <motion.div
                                        initial={{ opacity: 0, y: 12 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        transition={{ delay: 0.25, duration: 0.6 }}
                                        className="space-y-2"
                                    >
                                        <div
                                            style={{ fontFamily: "'Caveat', cursive" }}
                                            className="text-4xl sm:text-5xl font-bold text-white"
                                        >
                                            Open Minds <span className="text-primary">Society</span>
                                        </div>
                                        <p className="text-sm sm:text-base font-medium text-zinc-400">
                                            Issuing member pass for{' '}
                                            <span className="text-white font-semibold">{user.name}</span>...
                                        </p>
                                    </motion.div>
                                </motion.div>
                            ) : (
                                <motion.div
                                    key="oms-badge-reveal"
                                    initial={{ opacity: 0 }}
                                    animate={{ opacity: 1 }}
                                    transition={{ duration: 0.45 }}
                                    className="grid gap-6 lg:grid-cols-12 items-start pb-12 lg:pb-6"
                                >
                                    <div className="order-2 lg:order-1 lg:col-span-5 pt-2 lg:pt-14 space-y-5">
                                        <p className="text-xs font-bold uppercase tracking-widest text-primary">
                                            Official Member Pass
                                        </p>
                                        <h1 className="sr-only">
                                            Welcome to Open Minds Society, {user.name?.split(' ')[0] || 'Member'}.
                                        </h1>
                                        <GlyphMoundTextReveal
                                            phrase={`Welcome to Open Minds Society, ${user.name?.split(' ')[0] || 'Member'}.`}
                                            colorRgb="34,197,94"
                                            firstWordDelay={0.12}
                                            perWordDelay={0.11}
                                            moundHeight={34}
                                            textClassName="font-serif text-3xl sm:text-5xl font-semibold tracking-tight text-white leading-tight"
                                        />
                                        <GlyphMoundTextReveal
                                            phrase="Your Evergreeners account is now linked. Drag your badge to swing it, or tap it to flip and see the QR code and house rules on the back."
                                            colorRgb="226,232,240"
                                            firstWordDelay={0.75}
                                            perWordDelay={0.075}
                                            moundHeight={42}
                                            textClassName="text-sm sm:text-base text-zinc-300 leading-relaxed"
                                        />
                                        <div className="pt-1 flex flex-wrap items-center gap-3">
                                            <SlideActionButton
                                                completeLabel="Entering..."
                                                onComplete={() => {
                                                    setTimeout(() => navigate(getOmsRoutePath('/oms/season')), 320);
                                                }}
                                            >
                                                Slide to enter OMS
                                            </SlideActionButton>
                                            <Button
                                                variant="outline"
                                                disabled={downloading}
                                                onClick={handleDownloadBadge}
                                                className="border-white/15 font-semibold h-14 px-5 rounded-2xl"
                                            >
                                                <Download className="h-4 w-4 mr-1.5" />
                                                {downloading ? 'Saving...' : 'Download ID'}
                                            </Button>
                                        </div>
                                    </div>

                                    <motion.div
                                        initial={{ opacity: 0, y: -24 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        transition={{ type: 'spring', stiffness: 120, damping: 16 }}
                                        className="order-1 lg:order-2 lg:col-span-7 w-full"
                                    >
                                        <OmsMemberPassBadge
                                            user={user}
                                            badgeFrontRef={badgeFrontRef}
                                        />
                                    </motion.div>
                                </motion.div>
                            )}
                        </AnimatePresence>
                    </>
                )}
            </div>
        </div>
    );
}
