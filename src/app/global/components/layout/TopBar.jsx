import { useState, useRef, useEffect } from "react";
import {
  Bell,
  Menu,
  Settings,
  LogOut,
  ChevronDown,
  Info,
  Download,
  CheckCircle2,
  AlertCircle,
  Loader2,
  RefreshCw,
  WifiOff,
  Cloud,
  X,
  ClipboardList,
} from "lucide-react";
import { useNavigate, useLocation } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../../contexts/AuthContext";
import { useBackgroundProcess } from "../../contexts/BackgroundProcessContext";
import { useLanguage } from "../../contexts/LanguageContext";
import { usePWAInstall } from "../../hooks/usePWAInstall";
import { UserAvatar } from "../profile/UserAvatar";
import { formatManilaTime } from "../../utils/apiTransforms";
import { loadFarmerOfflineData } from "../../hooks/useFarmerPrefetch";
import { requestPersistentStorage } from "../../lib/pwaUpdate";

const getInstallPlatform = () => {
  if (typeof navigator === "undefined") return "generic";
  const ua = navigator.userAgent || "";
  if (/iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "ios";
  if (/Android/.test(ua)) return "android";
  if (/Chrome|Edg\//.test(ua)) return "desktop";
  return "generic";
};

const TopBar = ({
  logo,
  onMenuClick,
  onNotificationClick,
  notificationCount = 0
}) => {
  const navigate = useNavigate();
  const location = useLocation();
  const isNotificationOpen = Boolean(location?.pathname?.includes("/notifications"));
  const { user, logout, offlineCacheStatus, offlineSaveOutcome, offlineSavedAt } = useAuth();
  const { t } = useLanguage();
  const { isInstallable, isInstalled, promptInstall } = usePWAInstall();
  const queryClient = useQueryClient();

  const [open, setOpen] = useState(false);
  const [syncOpen, setSyncOpen] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [showInstallHelp, setShowInstallHelp] = useState(false);
  const [isManualSyncing, setIsManualSyncing] = useState(false);
  // The setter stays wired to the existing resync/process lifecycle; the
  // visible saved-at text comes from the shared offline marker, not this clock.
  const [, setLastSyncedTime] = useState(() =>
    formatManilaTime()
  );
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== "undefined" ? navigator.onLine !== false : true));

  const ref = useRef(null);
  const syncRef = useRef(null);
  const installHelpRef = useRef(null);
  const accountButtonRef = useRef(null);
  const installHelpWasOpenRef = useRef(false);
  const { processState } = useBackgroundProcess();

  useEffect(() => {
    if (showInstallHelp) {
      installHelpWasOpenRef.current = true;
      installHelpRef.current?.focus();
    } else if (installHelpWasOpenRef.current) {
      installHelpWasOpenRef.current = false;
      accountButtonRef.current?.focus();
    }
  }, [showInstallHelp]);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  // Scoped on purpose: only the manual resync and an active background
  // process count as "syncing". An unfiltered useIsFetching() here made the
  // badge flash "Syncing..." on every route change, because Dashboard,
  // Prices, Profile and Notifications opt back into refetchOnMount:"always"
  // even though the login bundle seeded their cache.
  const cacheStatus = user?.role?.role_name?.toLowerCase() === "farmer" ? offlineCacheStatus : "idle";
  const isSyncing = isManualSyncing || processState.active || cacheStatus === "preparing";
  const cacheStatusCopy = {
    preparing: t("farmer.offline_preparing", {}, "Getting and saving data for offline use. Keep the app open."),
    ready: t("farmer.offline_ready", {}, "Saved. You can go without signal now."),
    error: t("farmer.offline_incomplete", {}, "Data not saved. Try again."),
    idle: t("farmer.offline_none", {}, "Not saved yet. Connect to the internet."),
  }[cacheStatus] || t("farmer.offline_none", {}, "Not saved yet. Connect to the internet.");
  const pillStatusCopy = {
    preparing: t("farmer.offline_pill_saving", {}, "Saving"),
    ready: t("farmer.offline_pill_saved", {}, "Saved"),
    error: t("farmer.offline_pill_not_saved", {}, "Not saved"),
    idle: t("farmer.offline_pill_not_saved", {}, "Not saved"),
  }[cacheStatus] || t("farmer.offline_pill_not_saved", {}, "Not saved");
  const savedTime = offlineSavedAt ? formatManilaTime(new Date(offlineSavedAt)) : null;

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
      if (user?.role?.role_name?.toLowerCase() === 'farmer') {
        await loadFarmerOfflineData(queryClient, { force: true });
        await requestPersistentStorage();
      } else {
        await queryClient.invalidateQueries();
      }
      setLastSyncedTime(formatManilaTime());
    } catch (e) {
      console.error('Data resync failed:', e);
    } finally {
      setIsManualSyncing(false);
    }
  };

  useEffect(() => {
    const handler = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
      if (syncRef.current && !syncRef.current.contains(e.target)) setSyncOpen(false);
    };
    const keyHandler = (e) => {
      if (e.key === "Escape") {
        setOpen(false);
        setSyncOpen(false);
        setShowInstallHelp(false);
      }
    };
    document.addEventListener("mousedown", handler);
    document.addEventListener("keydown", keyHandler);
    return () => {
      document.removeEventListener("mousedown", handler);
      document.removeEventListener("keydown", keyHandler);
    };
  }, []);

  const fullName = user?.name || (user?.first_name ? `${user.first_name || ''} ${user.last_name || ''}`.trim() : "");
  const displayName = fullName || "Farmer";
  const initials = fullName ? fullName.split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase() : "F";
  const installPlatform = getInstallPlatform();

  const go = (path) => {
    setOpen(false);
    navigate(path);
  };

  const handleInstall = async () => {
    setInstalling(true);
    const result = await promptInstall();
    setInstalling(false);
    setOpen(false);
    if (result?.outcome === "unavailable" || result?.outcome === "error") {
      setShowInstallHelp(true);
    }
  };

  return (
    <>
    <header className="fixed top-0 left-0 right-0 z-50 bg-white border-b border-[var(--hw-neutral-200)]">
      <div className="flex items-center justify-between h-16 px-2.5 sm:px-3 gap-1.5 sm:gap-2">
        {/* Left: sidebar toggle + logo */}
        <div className="flex items-center gap-2 min-w-0 flex-shrink">
          <button
            onClick={onMenuClick}
            className="hidden md:flex p-2 rounded-lg hover:bg-[var(--hw-neutral-100)] text-[var(--hw-neutral-700)] transition-colors"
            aria-label="Toggle sidebar"
          >
            <Menu className="w-5 h-5" />
          </button>
          {logo && <div className="flex items-center min-w-0">{logo}</div>}
        </div>

        {/* Right: sync & offline status · bell · avatar */}
        <div className="flex items-center gap-1 sm:gap-1.5 flex-shrink-0">
          {/* Unified Sync & Offline Status */}
          <div className="relative" ref={syncRef}>
            <button
              type="button"
              onClick={() => setSyncOpen(true)}
              className="flex items-center gap-1 sm:gap-1.5 min-h-10 sm:min-h-11 max-w-[104px] sm:max-w-none px-2 sm:px-2.5 py-1 sm:py-1.5 rounded-full bg-white hover:bg-[var(--hw-neutral-50)] border border-[var(--hw-neutral-200)] hover:border-[var(--hw-neutral-300)] text-[var(--hw-neutral-700)] hover:text-[var(--hw-neutral-900)] transition-all duration-200 text-[11px] sm:text-xs font-medium cursor-pointer shadow-2xs active:scale-95 flex-shrink-0"
              aria-label={`${t("farmer.offline_data_title", {}, "Saved data")}: ${pillStatusCopy}`}
              aria-expanded={syncOpen}
              aria-haspopup="dialog"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[var(--hw-green-700)] flex-shrink-0 ${isSyncing ? "animate-spin" : ""}`} />

              <span aria-hidden="true" className="truncate">
                {pillStatusCopy}
              </span>
            </button>

            {/* Offline & Sync Popover */}
            {syncOpen && (
              <div
                role="dialog"
                aria-label={t("farmer.offline_data_title", {}, "Saved data")}
                className="fixed sm:absolute right-3 sm:right-0 left-3 sm:left-auto top-[68px] sm:top-full sm:mt-2 w-auto sm:w-80 bg-white border border-[var(--hw-neutral-200)] rounded-2xl shadow-[var(--shadow-xl)] p-4 z-50 animate-in fade-in zoom-in-95"
              >
                <div className="flex items-start justify-between pb-3 border-b border-[var(--hw-neutral-100)]">
                  <div className="flex items-start gap-2.5 pr-2">
                    <div className="w-8 h-8 rounded-lg bg-[var(--hw-green-50)] text-[var(--hw-green-700)] flex items-center justify-center flex-shrink-0 mt-0.5">
                      <Cloud className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-black leading-tight">
                        {t("farmer.offline_data_title", {}, "Saved data")}
                      </h3>
                      <p className="text-[12px] text-[var(--hw-neutral-600)] mt-1.5 leading-snug">
                        {!isOnline
                          ? t("farmer.offline_desc_offline", {}, "No signal. Showing data saved on this phone.")
                          : cacheStatus === "error"
                          ? t("farmer.offline_desc_error", {}, "New data was not saved. Check your signal and tap Sync Now.")
                          : cacheStatus === "preparing"
                          ? t("farmer.offline_desc_preparing", {}, "Getting prices and crop plans and saving them on this phone. Keep the app open.")
                          : cacheStatus === "idle"
                          ? t("farmer.offline_desc_none", {}, "No data saved yet. Connect to the internet to save prices and crop plans.")
                          : cacheStatus === "ready" && offlineSaveOutcome === "unchanged"
                          ? t("farmer.offline_desc_unchanged", { time: savedTime }, "Already saved at {time}. Nothing new was saved.")
                          : t("farmer.offline_desc_ready", {}, "Prices, forecasts and your crop plans are saved on this phone. You can go without signal now.")}
                        {!isOnline && ` ${t("farmer.errors.offline_plan_readonly", {}, "You can view crop plans offline. Creating or updating one needs an internet connection — reconnect and tap again.")}`}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSyncOpen(false)}
                    className="p-1 rounded-md text-[var(--hw-neutral-400)] hover:text-black hover:bg-[var(--hw-neutral-100)] transition-colors flex-shrink-0"
                    aria-label="Close"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="pt-3">
                  <div className="flex items-center justify-between gap-3 text-xs text-black mb-3">
                    <span>{t("farmer.last_updated", {}, "Last updated")}</span>
                    <span className="font-semibold text-right">
                      {savedTime
                        ? t("farmer.offline_saved_at", { time: savedTime }, "Saved at {time}")
                        : t("farmer.offline_none", {}, "Not saved yet. Connect to the internet.")}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={handleResync}
                    disabled={isSyncing || !isOnline}
                    className="w-full h-9 px-3 bg-[var(--hw-green-700)] hover:bg-[var(--hw-green-800)] text-white text-xs font-semibold rounded-xl flex items-center justify-center gap-2 transition-all active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shadow-xs"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? "animate-spin" : ""}`} />
                    <span>{isSyncing ? t("farmer.syncing", {}, "Updating latest data...") : t("farmer.sync_now", {}, "Sync Now")}</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          <button
            onClick={onNotificationClick}
            className={`relative min-w-10 min-h-10 p-2 rounded-lg flex items-center justify-center transition-all duration-200 cursor-pointer active:scale-95 ${
              isNotificationOpen
                ? "bg-[var(--hw-green-50)] text-[var(--hw-green-700)] ring-1 ring-[var(--hw-green-600)]/25 hover:bg-[var(--hw-green-100)] shadow-xs"
                : "text-[var(--hw-neutral-700)] hover:bg-[var(--hw-neutral-100)] hover:text-[var(--hw-neutral-900)]"
            }`}
            aria-label={notificationCount > 0 ? `Notifications, ${notificationCount} unread` : "Notifications"}
            aria-current={isNotificationOpen ? "page" : undefined}
          >
            <Bell className="w-5 h-5" />
            {notificationCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 bg-[var(--hw-error)] text-white text-[10px] font-bold rounded-full flex items-center justify-center pointer-events-none leading-none">
                {notificationCount > 9 ? "9+" : notificationCount}
              </span>
            )}
          </button>

          {/* Avatar + dropdown */}
          <div className="relative" ref={ref}>
            <button
              ref={accountButtonRef}
              onClick={() => setOpen((v) => !v)}
              className="flex items-center justify-center gap-1 min-w-10 min-h-10 p-1.5 rounded-lg hover:bg-[var(--hw-neutral-100)] transition-colors"
              aria-label="Account menu"
            >
              <UserAvatar
                src={user?.profile_picture_path}
                initials={initials}
                alt={displayName}
                className="w-7 h-7"
                textClassName="text-xs"
              />
              <ChevronDown className={`hidden sm:block w-3.5 h-3.5 text-[var(--hw-neutral-400)] transition-transform ${open ? "rotate-180" : ""}`} />
            </button>

            {open && (
              <div className="absolute right-0 top-full mt-1 w-56 max-w-[calc(100vw-1.5rem)] bg-white border border-[var(--hw-neutral-200)] rounded-2xl shadow-[var(--shadow-lg)] overflow-hidden z-50">
                {/* Profile identity block */}
                <button
                  onClick={() => go("profile")}
                  className="w-full flex items-center gap-3 px-4 py-3.5 hover:bg-[var(--hw-neutral-50)] transition-colors text-left border-b border-[var(--hw-neutral-100)]"
                >
                  <UserAvatar
                    src={user?.profile_picture_path}
                    initials={initials}
                    alt={displayName}
                    className="w-9 h-9"
                    textClassName="text-sm"
                  />
                  <div className="min-w-0">
                    <p className="text-[14px] font-semibold text-black truncate">{displayName}</p>
                    <p className="text-[12px] text-black">{t("auth.role_farmer", {}, "Farmer")}</p>
                  </div>
                </button>

                {/* Offline status row */}
                {cacheStatusCopy && (
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      setSyncOpen(true);
                    }}
                    className="w-full px-4 py-2 bg-[var(--hw-neutral-50)] hover:bg-[var(--hw-neutral-100)] border-b border-[var(--hw-neutral-100)] flex items-center justify-between text-xs transition-colors text-left"
                  >
                    <span className="text-[var(--hw-neutral-600)]">{t("farmer.offline_data", {}, "Offline Data")}</span>
                    <span className="font-medium text-[var(--hw-green-700)]">
                      {cacheStatusCopy}
                    </span>
                  </button>
                )}

                {/* Main nav items */}
                <div className="py-1">
                  <button
                    onClick={() => go("settings")}
                    className="w-full flex items-center gap-3 px-4 py-2.5 text-[14px] font-medium text-black hover:bg-[var(--hw-neutral-50)] transition-colors text-left"
                  >
                    <Settings className="w-4 h-4 flex-shrink-0" />
                    {t("nav.settings", {}, "Settings")}
                  </button>
                  <button
                    onClick={() => go("activities")}
                    className="w-full flex items-center gap-3 px-4 py-2.5 text-[14px] font-medium text-black hover:bg-[var(--hw-neutral-50)] transition-colors text-left"
                  >
                    <ClipboardList className="w-4 h-4 flex-shrink-0" />
                    {t("nav.my_activities", {}, "My Activities")}
                  </button>
                  <button
                    onClick={() => go("about")}
                    className="w-full flex items-center gap-3 px-4 py-2.5 text-[14px] font-medium text-black hover:bg-[var(--hw-neutral-50)] transition-colors text-left"
                  >
                    <Info className="w-4 h-4 flex-shrink-0" />
                    {t("nav.about", {}, "About")}
                  </button>
                  
                  {/* Install App Button - Always show, only disable when already installed */}
                  <button
                    onClick={handleInstall}
                    disabled={isInstalled || installing}
                    className="w-full flex items-center gap-3 px-4 py-2.5 text-[14px] font-medium text-[var(--hw-green-700)] hover:bg-[var(--hw-green-50)] disabled:opacity-40 disabled:cursor-not-allowed disabled:text-[var(--hw-neutral-500)] transition-colors text-left"
                  >
                    <Download className="w-4 h-4 flex-shrink-0" />
                    {isInstalled ? t("farmer.navigation.installed", {}, "App Installed") : installing ? t("farmer.navigation.installing", {}, "Installing...") : t("farmer.navigation.get_app", {}, "Get the App")}
                  </button>
                </div>

                {/* Log out */}
                <div className="py-1 border-t border-[var(--hw-neutral-100)]">
                  <button
                    onClick={async () => {
                      setOpen(false);
                      await logout();
                      navigate("/login", { replace: true });
                    }}
                    className="w-full flex items-center gap-3 px-4 py-2.5 text-[14px] text-red-600 hover:bg-red-50 transition-colors text-left"
                  >
                    <LogOut className="w-4 h-4 flex-shrink-0" />
                    {t("auth.sign_out", {}, "Log out")}
                  </button>
                </div>

                </div>
            )}
          </div>
        </div>
      </div>
    </header>

    {cacheStatus === "preparing" && (
      <div
        role="status"
        className="fixed top-16 left-0 right-0 z-40 flex items-center gap-2 px-4 py-2 bg-[var(--hw-green-50)] border-b border-[var(--hw-neutral-200)] text-[13px] font-medium text-[var(--hw-neutral-900)]"
      >
        <Loader2 className="w-4 h-4 flex-shrink-0 animate-spin" aria-hidden="true" />
        <span>{t("farmer.offline_desc_preparing", {}, "Getting prices and crop plans and saving them on this phone. Keep the app open.")}</span>
      </div>
    )}

    {showInstallHelp && (
      <div
        className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4"
        onClick={() => setShowInstallHelp(false)}
      >
        <div
          ref={installHelpRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="install-help-title"
          tabIndex={-1}
          className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-[var(--shadow-xl)] outline-none"
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            if (e.key !== "Tab") return;
            const buttons = e.currentTarget.querySelectorAll("button");
            const first = buttons[0];
            const last = buttons[buttons.length - 1];
            if (e.shiftKey && (document.activeElement === first || document.activeElement === e.currentTarget)) {
              e.preventDefault();
              last?.focus();
            } else if (!e.shiftKey && document.activeElement === last) {
              e.preventDefault();
              first?.focus();
            }
          }}
        >
          <div className="flex items-start justify-between gap-3">
            <h2 id="install-help-title" className="text-sm font-semibold text-black">
              {t("farmer.navigation.install_help_title", {}, "How to install the app")}
            </h2>
            <button
              type="button"
              onClick={() => setShowInstallHelp(false)}
              className="p-1 rounded-md text-[var(--hw-neutral-400)] hover:text-black hover:bg-[var(--hw-green-50)] transition-colors flex-shrink-0 cursor-pointer"
              aria-label={t("farmer.navigation.install_help_dismiss", {}, "Close")}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <p className="mt-3 text-[13px] leading-snug text-[var(--hw-neutral-600)]">
            {installPlatform === "ios"
              ? t("farmer.navigation.install_help_ios", {}, "Tap the Share button, then choose “Add to Home Screen”.")
              : installPlatform === "android"
              ? t("farmer.navigation.install_help_android", {}, "Open your browser’s ⋮ menu, then choose “Install app” or “Add to Home screen”.")
              : installPlatform === "desktop"
              ? t("farmer.navigation.install_help_desktop", {}, "Click the install icon in the address bar, or open the ⋮ menu → “Install, Cast, save and share” → “Install page as app”.")
              : t("farmer.navigation.install_help_generic", {}, "Open your browser menu and choose “Install app” or “Add to Home Screen”.")}
          </p>
          <button
            type="button"
            onClick={() => setShowInstallHelp(false)}
            className="mt-4 w-full h-9 px-3 bg-[var(--hw-green-700)] hover:bg-[var(--hw-green-800)] text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer"
          >
            {t("farmer.navigation.install_help_dismiss", {}, "Close")}
          </button>
        </div>
      </div>
    )}
    </>
  );
};

export { TopBar };
