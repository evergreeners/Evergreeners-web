import { useSession } from "@/lib/auth-client";
import { Navigate, Outlet, useLocation } from "react-router-dom";

export default function ProtectedRoute() {
    const { data: session, isPending } = useSession();
    const location = useLocation();

    // Show minimal loading UI - the initial-loader will still be visible
    // This prevents returning null which causes a blank screen
    if (isPending) {
        // Return null so React doesn't render anything into #root yet
        // This keeps the high-quality initial-loader from index.html visible
        return null;
    }

    if (!session) {
        const next = `${location.pathname}${location.search}`;
        const target = next && next !== "/" ? `/login?next=${encodeURIComponent(next)}` : "/login";
        return <Navigate to={target} replace />;
    }

    return <Outlet />;
}
