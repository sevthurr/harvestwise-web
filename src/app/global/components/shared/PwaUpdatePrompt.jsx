import { useCallback, useEffect, useMemo, useState } from "react";
import { RefreshCw } from "lucide-react";
import { applyUpdate, subscribeUpdateAvailable } from "../../lib/pwaUpdate";
import { useAuth } from "../../contexts/AuthContext";
import { useLanguage } from "../../contexts/LanguageContext";
import { usePublicAuthLanguage } from "../../../auth/usePublicAuthLanguage";
import { t as translate } from "../../i18n";

/**
 * Global "new version available" prompt.
 *
 * vite.config.js registers the service worker with `registerType: 'prompt'`, so
 * a newly deployed build downloads and then *waits* — it never takes over on
 * its own. The waiting worker is only activated when the app calls
 * `applyUpdate()`.
 *
 * Previously the only affordance that called it lived in the farmer Menu card,
 * so any workspace without that card (notably the admin portal) stayed pinned
 * to the previous precached bundle after a deploy and could not recover without
 * manually clearing the service worker. Rendering this once at the app root
 * gives every role the same way out.
 */
export function PwaUpdatePrompt() {
  const { user } = useAuth();
  const { langCode, activeRole } = useLanguage();
  const { authLang } = usePublicAuthLanguage();
  const [available, setAvailable] = useState(false);

  const bannerLang = useMemo(() => {
    if (!user) return authLang;
    if (activeRole === "farmer") return langCode;
    return "en";
  }, [user, langCode, authLang, activeRole]);

  const t = useCallback((key, params, fallback) => {
    const res = translate(key, params, bannerLang);
    if (res === key && fallback) return fallback;
    return res;
  }, [bannerLang]);

  useEffect(() => subscribeUpdateAvailable(setAvailable), []);

  if (!available) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[100] w-[min(92vw,420px)] flex items-center gap-3 px-4 py-3 rounded-2xl border border-[var(--hw-neutral-200)] bg-white shadow-lg"
    >
      <div className="p-2 bg-blue-50 rounded-xl flex-shrink-0">
        <RefreshCw className="w-5 h-5 text-blue-600" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-[var(--hw-neutral-900)]">
          {t("farmer.navigation.update_available_title", {}, "App update available")}
        </p>
        <p className="text-xs text-[var(--hw-neutral-600)] mt-0.5">
          {t("farmer.navigation.update_available_description", {}, "A new version of HarvestWise is ready to install.")}
        </p>
      </div>
      <button
        type="button"
        onClick={applyUpdate}
        className="flex-shrink-0 px-3 py-2 rounded-xl bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 transition-colors"
      >
        {t("farmer.navigation.update_now", {}, "Update now")}
      </button>
    </div>
  );
}

export default PwaUpdatePrompt;
