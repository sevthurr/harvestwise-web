import { useState, useRef, useEffect, Suspense } from "react";
import { Outlet, useLocation, useNavigate } from "react-router";
import { useQueryClient, useQuery } from "@tanstack/react-query";
import { getUnreadCount, STAFF_NOTIFICATION_KEY } from "../../../../services/api/notificationsApi";
import { useNotificationEvent } from "../../contexts/NotificationStreamContext";
import {
  Home,
  FileInput,
  TrendingUp,
  History,
  Bell,
  ChevronDown,
  LogOut,
  Settings,
  Info,
  ClipboardList,
  Loader2,
  Download
} from "lucide-react";
import { Footer } from "../Footer";
import { LastUpdatedButton } from "../ui/BackgroundProcessBadge";
import { ChangePasswordPanel } from "../settings/ChangePasswordPanel";
import { UserAvatar } from "../profile/UserAvatar";


import { useAuth } from "../../contexts/AuthContext";
import { useBackgroundProcess, INGESTION_QUERY_PREFIXES } from "../../contexts/BackgroundProcessContext";
import { formatManilaTime, formatPersonName } from "../../utils/apiTransforms";
import {
  DFTC_ACTIVE_DRAFTS_KEY,
  fetchDftcActiveDrafts,
  prefetchDftcTrends,
  prefetchDftcWorkspace,
} from "../../hooks/dftcWorkspaceQueries";
import { usePWAInstall } from "../../hooks/usePWAInstall";
import { isPrivilegedDftcPosition } from "../../../dftc/utils/positionAccess";

const DFTC_NAV = [
  { id: "home", label: "Home", path: "/dftc", Icon: Home },
  { id: "input", label: "Submit Data", path: "/dftc/input", Icon: FileInput },
  { id: "trends", label: "Trends", path: "/dftc/trends", Icon: TrendingUp },
  { id: "submissions", label: "Submission Logs", path: "/dftc/submissions", Icon: History }
];
function getActive(pathname) {
  if (pathname === "/dftc") return "home";
  if (pathname.startsWith("/dftc/input") || pathname.startsWith("/dftc/price-input") || pathname.startsWith("/dftc/arrival-input") || pathname.startsWith("/dftc/upload")) return "input";
  if (pathname.startsWith("/dftc/temporary-records")) return "home";
  if (pathname.startsWith("/dftc/trends")) return "trends";
  if (pathname.startsWith("/dftc/submissions")) return "submissions";
  return "";
}
function getInitials(name) {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0][0]?.toUpperCase() ?? "D";
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}
function DFTCMain({ children }) {
  return <main className="pt-13 pb-20 md:pb-4 md:ml-[220px]">
      {children}
    </main>;
}
function DFTCLayoutInner() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { isInstalled, promptInstall } = usePWAInstall();
  const [installing, setInstalling] = useState(false);
  const [avatarOpen, setAvatarOpen] = useState(false);
  const dropdownRef = useRef(null);
  const active = getActive(location.pathname);
  const roleName = user?.role_name || user?.role?.role_name || (typeof user?.role === "string" ? user.role : null) || "DFTC";
  const staff = user?.staff_profile || user?.staffProfile || {};
  const isPrivilegedPosition = isPrivilegedDftcPosition(user);
  const name = formatPersonName([
    staff.first_name || user?.first_name,
    staff.middle_name,
    staff.last_name || user?.last_name,
    staff.suffix || user?.suffix,
  ].filter(Boolean).join(" ")) || formatPersonName(user?.name || user?.username) || "DFTC Personnel";
  const initials = getInitials(name);
  useEffect(() => {
    const handler = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setAvatarOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);
  const go = (path) => {
    setAvatarOpen(false);
    navigate(path);
  };
  const queryClient = useQueryClient();
  useEffect(() => {
    // Only warm the shared home/submission cache when a route can use it.
    // Loading the full workspace on every DFTC page delayed first paint and
    // fetched data that Trends, Profile, and Settings never read.
    const warmsWorkspace =
      location.pathname === "/dftc" ||
      location.pathname.startsWith("/dftc/input") ||
      location.pathname.startsWith("/dftc/submissions");
    if (warmsWorkspace) {
      prefetchDftcWorkspace(queryClient, { includeRecent: location.pathname === "/dftc" });
    }
    if (location.pathname.startsWith("/dftc/trends")) prefetchDftcTrends(queryClient);
  }, [location.pathname, queryClient]);
  const { processState } = useBackgroundProcess();
  const [isManualSyncing, setIsManualSyncing] = useState(false);
  const [lastSyncedTime, setLastSyncedTime] = useState(() =>
    formatManilaTime()
  );

  // Page queries are allowed to load independently; only an explicit resync
  // or an active ingestion process should change the header to "Syncing".
  const isSyncing = isManualSyncing || processState.active;

  // Keep the "Last updated" timestamp in sync when a background process
  // completes and triggers an automatic live resync.
  useEffect(() => {
    if (processState.completed || processState.error) {
      setLastSyncedTime(
        formatManilaTime()
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [processState.completed, processState.error]);

  const handleResync = async () => {
    if (isSyncing) return;
    setIsManualSyncing(true);
    try {
      // Scope to known data-backed prefixes instead of refetching every query.
      for (const queryKey of INGESTION_QUERY_PREFIXES) {
        await queryClient.refetchQueries({ queryKey }, { throwOnError: true });
      }
      for (const queryKey of INGESTION_QUERY_PREFIXES) {
        await queryClient.invalidateQueries({ queryKey }, { throwOnError: true });
      }
      setLastSyncedTime(
        formatManilaTime()
      );
    } catch (e) {
      console.error("Data resync failed:", e);
    } finally {
      setIsManualSyncing(false);
    }
  };

  const handleLogout = async () => {
    setAvatarOpen(false);
    await logout();
    navigate("/login", { replace: true });
  };

  const handleInstall = async () => {
    setInstalling(true);
    await promptInstall();
    setInstalling(false);
    setAvatarOpen(false);
  };

  // Replace the workspace content while the account is still on an
  // admin-provisioned temporary password. `rotated` is cleared the moment the
  // The password change revokes every session server-side, and the current
  // browser is logged out explicitly after the rotation.
  const [rotated, setRotated] = useState(false);
  const pendingChangePassword = user?.must_change_password === true && !rotated;

  const { data: unreadData } = useQuery({
    queryKey: ["notifications", "unread-count"],
    queryFn: async () => {
      try {
        const res = await getUnreadCount();
        return res?.unread_count ?? 0;
      } catch {
        return 0;
      }
    },
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    refetchInterval: 30000,
    refetchIntervalInBackground: false,
  });
  const unreadCount = typeof unreadData === "number" ? unreadData : (unreadData?.unread_count ?? 0);

  useNotificationEvent("NOTIFICATION_CREATED", (data) => {
    queryClient.invalidateQueries({ queryKey: ["notifications", "unread-count"] });
    queryClient.invalidateQueries({ queryKey: STAFF_NOTIFICATION_KEY });
    const cat = data?.category || "";
    if (
      !cat ||
      cat === "draft_ready_for_review" ||
      cat === "draft_returned_for_correction" ||
      cat === "draft_finalized"
    ) {
      queryClient.invalidateQueries({ queryKey: DFTC_ACTIVE_DRAFTS_KEY });
    }
  });

  useNotificationEvent("DFTC_DRAFTS_UPDATED", () => {
    queryClient.invalidateQueries({ queryKey: DFTC_ACTIVE_DRAFTS_KEY });
  });

  const userId = user?.id || user?.user_id || null;
  const { data: activeDraftsData } = useQuery({
    queryKey: [...DFTC_ACTIVE_DRAFTS_KEY, userId || "anon"],
    queryFn: async () => {
      try {
        return await fetchDftcActiveDrafts();
      } catch {
        return { entries: [] };
      }
    },
    enabled: Boolean(userId && String(roleName).toUpperCase() === "DFTC"),
    staleTime: 30 * 1000,
    refetchOnMount: true,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    refetchInterval: 30000,
    refetchIntervalInBackground: false,
  });

  const hasSubmitDataAttention = (activeDraftsData?.entries || []).some((entry) =>
    isPrivilegedPosition ? entry?.status === "for_review" : entry?.status === "for_correction"
  );

  const handlePasswordRotated = async () => {
    setRotated(true);
    await logout();
    navigate("/login", { replace: true });
  };

  return (
    <div className="min-h-screen bg-[var(--hw-neutral-50)]">
      {/* ── Top bar ── */}
      <header className="fixed top-0 left-0 right-0 z-50 bg-white border-b border-[var(--hw-neutral-200)] h-13">
        <div className="flex items-center h-13 px-3 sm:px-4 gap-1.5 sm:gap-3">
          {/* Logo + label */}
          <div className="flex items-center gap-1.5 sm:gap-2 flex-shrink min-w-0">
            <img 
              src="/horizontal-logo.png" 
              alt="HarvestWise" 
              width="933"
              height="137"
              className="w-[104px] xs:w-[120px] sm:w-[140px] h-5 object-contain flex-shrink-0"
            />
            <span className="hidden md:block text-[11px] font-semibold text-[var(--hw-neutral-500)] tracking-wide border-l border-[var(--hw-neutral-200)] pl-2 ml-1">
              DFTC
            </span>
            <span className="md:hidden px-1.5 py-0.5 bg-[var(--hw-green-700)] text-white text-[10px] font-bold rounded tracking-wide">
              DFTC
            </span>
          </div>

          <div className="flex-1" />

          {/* Resync */}
          <LastUpdatedButton onClick={handleResync} isSyncing={isSyncing} lastUpdatedTime={lastSyncedTime} />

          <button
            onClick={() => navigate("/dftc/notifications")}
            className={`relative p-1.5 sm:p-2 rounded-lg transition-all duration-200 flex-shrink-0 cursor-pointer active:scale-95 ${
              location?.pathname?.includes("/notifications")
                ? "bg-[var(--hw-green-50)] text-[var(--hw-green-700)] ring-1 ring-[var(--hw-green-600)]/25 hover:bg-[var(--hw-green-100)] shadow-xs"
                : "text-[var(--hw-neutral-600)] hover:bg-[var(--hw-neutral-100)] hover:text-[var(--hw-neutral-900)]"
            }`}
            aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : "Notifications"}
            aria-current={location?.pathname?.includes("/notifications") ? "page" : undefined}
          >
            <Bell className="w-4 h-4" />
            {unreadCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 bg-[var(--hw-error)] text-white text-[10px] font-bold rounded-full flex items-center justify-center pointer-events-none leading-none">
                {unreadCount > 9 ? "9+" : unreadCount}
              </span>
            )}
          </button>

          {
    /* Avatar + dropdown */
  }
          <div className="relative flex-shrink-0" ref={dropdownRef}>
            <button
    onClick={() => setAvatarOpen((v) => !v)}
    className="flex items-center gap-1.5 p-1.5 rounded-lg hover:bg-[var(--hw-neutral-100)] transition-colors"
  >
              <UserAvatar
                src={user?.profile_picture_path}
                initials={initials}
                alt={name}
                className="w-7 h-7"
                textClassName="text-[11px]"
              />
              <span className="hidden sm:block text-[13px] font-medium text-[var(--hw-neutral-700)] max-w-[100px] truncate">{name}</span>
              <ChevronDown className={`hidden sm:block w-3.5 h-3.5 text-[var(--hw-neutral-400)] transition-transform ${avatarOpen ? "rotate-180" : ""}`} />
            </button>

            {avatarOpen && <div className="absolute right-0 top-full mt-1 w-[min(15rem,calc(100vw-1.5rem))] bg-white border border-[var(--hw-neutral-200)] rounded-2xl shadow-[0_8px_32px_rgba(0,0,0,0.12)] overflow-hidden z-50">

                {
    /* Identity row — navigate to profile */
  }
                <button
    onClick={() => go("/dftc/profile")}
    className="w-full flex items-center gap-3 px-4 py-3.5 hover:bg-[var(--hw-neutral-50)] transition-colors text-left"
  >
                  <UserAvatar
                    src={user?.profile_picture_path}
                    initials={initials}
                    alt={name}
                    className="w-9 h-9"
                    textClassName="text-[13px]"
                  />
                  <div className="min-w-0">
                    <p className="text-[14px] font-semibold text-black truncate">{name}</p>
                    <p className="text-[12px] text-black">{roleName}</p>
                  </div>
                </button>

                <div className="border-t border-[var(--hw-neutral-100)]" />

                <div className="py-1">
                  <button
    onClick={() => go("/dftc/settings")}
    className="w-full flex items-center gap-3 px-4 py-2.5 text-[14px] font-medium text-black hover:bg-[var(--hw-neutral-50)] transition-colors text-left"
  >
                    <Settings className="w-4 h-4 flex-shrink-0 text-[var(--hw-neutral-500)]" />
                    Settings
                  </button>
                  {isPrivilegedPosition && <button
    onClick={() => go("/dftc/audit-logs")}
    className="w-full flex items-center gap-3 px-4 py-2.5 text-[14px] font-medium text-black hover:bg-[var(--hw-neutral-50)] transition-colors text-left"
  >
                    <ClipboardList className="w-4 h-4 flex-shrink-0 text-[var(--hw-neutral-500)]" />
                    Audit Logs
                  </button>}
                  <button
    onClick={() => go("/dftc/about")}
    className="w-full flex items-center gap-3 px-4 py-2.5 text-[14px] font-medium text-black hover:bg-[var(--hw-neutral-50)] transition-colors text-left"
  >
                    <Info className="w-4 h-4 flex-shrink-0 text-[var(--hw-neutral-500)]" />
                    About
                  </button>
                  <button
    onClick={handleInstall}
    disabled={isInstalled || installing}
    className="w-full flex items-center gap-3 px-4 py-2.5 text-[14px] font-medium text-[var(--hw-green-700)] hover:bg-[var(--hw-green-50)] disabled:opacity-40 disabled:cursor-not-allowed disabled:text-[var(--hw-neutral-500)] transition-colors text-left"
  >
                    <Download className="w-4 h-4 flex-shrink-0" />
                    {isInstalled ? "App Installed" : installing ? "Installing..." : "Get the App"}
                  </button>
                  <button
    onClick={handleLogout}
    className="w-full flex items-center gap-3 px-4 py-2.5 text-[14px] font-medium text-red-600 hover:bg-red-50 transition-colors text-left"
  >
                    <LogOut className="w-4 h-4 flex-shrink-0" />
                    Log out
                  </button>
                </div>
              </div>}
          </div>
        </div>
      </header>

      {
    /* ── Desktop sidebar ── */
  }
      <aside className="fixed left-0 top-13 bottom-0 z-40 w-[220px] bg-white border-r border-[var(--hw-neutral-200)] hidden md:flex flex-col">
        <nav className="flex-1 overflow-y-auto p-2 space-y-0.5 pt-3">
          {DFTC_NAV.map(({ id, label, path, Icon }) => {
    const isActive = active === id;
    const showAttentionDot = id === "input" && hasSubmitDataAttention;
    return <button
      key={id}
      onClick={() => navigate(path)}
      title={showAttentionDot ? "Entries require your attention." : undefined}
      aria-label={showAttentionDot ? `${label} — Entries require your attention.` : undefined}
      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg transition-all text-left ${isActive ? "bg-[var(--hw-green-700)] text-white" : "text-[var(--hw-neutral-600)] hover:bg-[var(--hw-neutral-100)] hover:text-[var(--hw-neutral-900)]"}`}
    >
                <Icon className="w-4 h-4 flex-shrink-0" />
                <span className="text-[13px] font-medium flex-1 truncate">{label}</span>
                {showAttentionDot && (
                  <span
                    data-testid="submit-data-attention-dot"
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      isActive ? "bg-amber-400" : "bg-amber-500"
                    }`}
                    aria-hidden="true"
                  />
                )}
              </button>;
  })}
        </nav>
      </aside>

      {
    /* ── Main content ── */
  }
      <DFTCMain>
        {pendingChangePassword ? (
          <ChangePasswordPanel onRotated={handlePasswordRotated} />
        ) : (
          <>
            <Suspense
              fallback={
                <div className="flex items-center justify-center w-full h-[50vh]">
                  <Loader2 className="w-6 h-6 text-[var(--hw-green-700)] animate-spin" />
                </div>
              }
            >
              <Outlet />
            </Suspense>
            <Footer className="mt-6 mb-2" />
          </>
        )}
      </DFTCMain>

      {
    /* ── Mobile bottom nav ── */
  }
      <nav className="fixed bottom-0 left-0 right-0 z-50 bg-white border-t border-[var(--hw-neutral-200)] md:hidden">
        <div className="flex items-stretch">
          {DFTC_NAV.map(({ id, label, path, Icon }) => {
    const isActive = active === id;
    const showAttentionDot = id === "input" && hasSubmitDataAttention;
    return <button
      key={id}
      onClick={() => navigate(path)}
      title={showAttentionDot ? "Entries require your attention." : undefined}
      aria-label={showAttentionDot ? `${label} — Entries require your attention.` : undefined}
      className={`flex-1 min-w-0 flex flex-col items-center justify-center gap-0.5 py-2 transition-colors ${isActive ? "text-[var(--hw-green-700)]" : "text-[var(--hw-neutral-500)]"}`}
    >
                <div className="relative inline-flex">
                  <Icon className="w-5 h-5" />
                  {showAttentionDot && (
                    <span
                      data-testid="submit-data-mobile-attention-dot"
                      className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-amber-500"
                      aria-hidden="true"
                    />
                  )}
                </div>
                <span className="text-[10.5px] xs:text-[11px] font-medium leading-tight truncate max-w-full px-0.5">{label}</span>
              </button>;
  })}
        </div>
      </nav>
    </div>
  );
}
const DFTCLayout = () => <DFTCLayoutInner />;
export {
  DFTCLayout
};
