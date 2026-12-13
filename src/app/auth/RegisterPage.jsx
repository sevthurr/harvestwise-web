import { useState } from "react";
import { useNavigate, Link } from "react-router";
import { Eye, EyeOff, Check, Download } from "lucide-react";
import VerticalLogo from "../../imports/logo";
import { useAuth, roleHome } from "../global/contexts/AuthContext";
import { useLanguage } from "../global/contexts/LanguageContext";
import { Footer } from "../global/components/Footer";
import { apiPost, parseResponse } from "../global/api";
import { authApi } from "../../services/api";
import { usePWAInstall } from "../global/hooks/usePWAInstall";
import { usePublicAuthLanguage } from "./usePublicAuthLanguage";
import { useGoogleAuth } from "./useGoogleAuth";
import { supabase } from "../../services/supabaseClient";
import { LegalModal } from "../global/components/legal/LegalModal";
import { TermsContent } from "../global/components/legal/TermsContent";
import { PrivacyPolicyContent } from "../global/components/legal/PrivacyPolicyContent";
import { AuthLanguageSwitcher } from "./components/AuthLanguageSwitcher";
import { ContactInput } from "./components/ContactInput";
import {
  validateContact,
  PASSWORD_REQUIREMENTS,
  validatePasswordStrength,
} from "./authValidation";

function GoogleConsentFooter({ step, onCancel, onBack, onProceed, isSubmitting }) {
  const { t } = useLanguage();
  return (
    <div className="w-full flex items-center justify-end gap-2">
      <button
        type="button"
        onClick={onCancel}
        className="h-8 px-3 text-[12px] font-medium text-[var(--hw-neutral-700,#374151)] bg-white border border-[var(--hw-neutral-200,#e5e7eb)] hover:bg-[var(--hw-neutral-100,#f3f4f6)] rounded-lg transition-colors cursor-pointer"
      >
        {t("auth.cancel", {}, t("common.cancel", {}, "Cancel"))}
      </button>
      <button
        type="button"
        onClick={onBack}
        className="h-8 px-3 text-[12px] font-medium text-[var(--hw-neutral-700,#374151)] bg-white border border-[var(--hw-neutral-200,#e5e7eb)] hover:bg-[var(--hw-neutral-100,#f3f4f6)] rounded-lg transition-colors cursor-pointer"
      >
        {t("auth.back", {}, t("common.back", {}, "Back"))}
      </button>
      {step === "terms" ? (
        <button
          type="button"
          onClick={onProceed}
          className="h-8 px-3.5 text-[12px] font-semibold text-white bg-[var(--hw-green-700,#15803d)] hover:bg-[var(--hw-green-800,#166534)] rounded-lg transition-colors cursor-pointer shadow-sm"
        >
          {t("auth.agree_and_continue", {}, "Agree and Continue")}
        </button>
      ) : (
        <button
          type="button"
          onClick={onProceed}
          disabled={isSubmitting}
          className="h-8 px-3.5 text-[12px] font-semibold text-white bg-[var(--hw-green-700,#15803d)] hover:bg-[var(--hw-green-800,#166534)] rounded-lg transition-colors cursor-pointer shadow-sm disabled:opacity-60"
        >
          {isSubmitting
            ? t("auth.sign_in_loading", {}, "Signing in…")
            : t("auth.continue", {}, t("common.continue", {}, "Continue"))}
        </button>
      )}
    </div>
  );
}

const SCALE = 0.85;
const LOGO_W = Math.round(494 * SCALE);
const LOGO_H = Math.round(361 * SCALE);

function LogoMark() {
  return (
    <div style={{ width: LOGO_W, height: LOGO_H, overflow: "hidden" }}>
      <div style={{ transform: `scale(${SCALE})`, transformOrigin: "top left", width: 494, height: 361 }}>
        <VerticalLogo />
      </div>
    </div>
  );
}

const SUFFIX_OPTIONS = ["None", "Jr.", "Sr.", "II", "III", "IV"];

const Field = ({ id, label, required = false, optional = false, optionalText = "", children }) => (
  <div className="space-y-1.5">
    <label htmlFor={id} className="block text-[15px] font-medium text-[var(--hw-neutral-700)]">
      {label}
      {required && (
        <span className="text-red-500 ml-1 font-semibold" aria-hidden="true">*</span>
      )}
      {optional && (
        <span className="ml-1 text-[13px] text-[var(--hw-neutral-500)] font-normal">
          {optionalText}
        </span>
      )}
    </label>
    {children}
  </div>
);

const inputCls =
  "w-full h-11 px-3.5 text-[16px] text-[var(--hw-neutral-900)] bg-[var(--hw-neutral-50)] border border-[var(--hw-neutral-200)] rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--hw-green-700)] focus:border-transparent transition-shadow placeholder:text-[var(--hw-neutral-500)]";

export function getGoogleRegistrationDestination(roleName) {
  const role = roleName || "Farmer";
  return role.toLowerCase() === "farmer" ? "/onboarding" : roleHome(role);
}

function RegisterPage() {
  const navigate = useNavigate();
  const { login } = useAuth();
  const { authLang, t } = usePublicAuthLanguage();
  const { isInstallable, isInstalled, promptInstall } = usePWAInstall();
  const [installing, setInstalling] = useState(false);

  const [form, setForm] = useState({
    firstName: "",
    lastName: "",
    middleName: "",
    suffix: "None",
    contact: "",
    password: "",
    confirmPassword: "",
  });

  const [showPw, setShowPw] = useState(false);
  const [showCfm, setShowCfm] = useState(false);
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [viewLegalModal, setViewLegalModal] = useState(null);
  const [googleConsentStep, setGoogleConsentStep] = useState(null);
  const [pendingGoogleAuth, setPendingGoogleAuth] = useState(null);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [emailOtpStep, setEmailOtpStep] = useState(null);
  const [emailOtpCode, setEmailOtpCode] = useState("");
  const [emailOtpSending, setEmailOtpSending] = useState(false);
  const [emailOtpError, setEmailOtpError] = useState("");
  const [emailVerified, setEmailVerified] = useState(false);
  const [phoneOtpStep, setPhoneOtpStep] = useState(null);
  const [phoneOtpCode, setPhoneOtpCode] = useState("");
  const [phoneOtpSending, setPhoneOtpSending] = useState(false);
  const [phoneOtpError, setPhoneOtpError] = useState("");
  const [phoneVerified, setPhoneVerified] = useState(false);

  const capitalizeWords = (v) => v.replace(/\b\w/g, (c) => c.toUpperCase());

  const set = (key) => (e) => {
    setForm((f) => ({ ...f, [key]: e.target.value }));
    setErrors((err) => ({ ...err, [key]: "" }));
  };

  const setName = (key) => (e) => {
    setForm((f) => ({ ...f, [key]: capitalizeWords(e.target.value) }));
    setErrors((err) => ({ ...err, [key]: "" }));
  };

  const validate = () => {
    const e = {};
    if (!form.firstName.trim()) {
      e.firstName = t("auth.errors.first_name_required", {}, "Enter your first name.");
    }
    if (!form.lastName.trim()) {
      e.lastName = t("auth.errors.last_name_required", {}, "Enter your last name.");
    }

    const trimmedContact = form.contact.trim();
    if (!trimmedContact) {
      e.contact = t("auth.errors.identifier_required", {}, "Enter your email or mobile number.");
    } else {
      const contactCheck = validateContact(trimmedContact);
      if (!contactCheck.isValid) {
        if (contactCheck.errorKey === "phone_invalid") {
          e.contact = t("auth.errors.phone_invalid", {}, "Enter a valid Philippine mobile number.");
        } else {
          e.contact = t("auth.errors.email_invalid", {}, "Enter a valid email address.");
        }
      }
    }

    if (!form.password) {
      e.password = t("auth.errors.password_required", {}, "Enter your password.");
    } else if (!validatePasswordStrength(form.password)) {
      e.password = t("auth.errors.password_requirements", {}, "Password does not meet all requirements.");
    }

    if (form.password !== form.confirmPassword) {
      e.confirmPassword = t("auth.errors.password_mismatch", {}, "Passwords do not match.");
    }

    return e;
  };

  const doRegister = async () => {
    setLoading(true);
    try {
      const contactCheck = validateContact(form.contact.trim());
      const payload = {
        first_name: form.firstName.trim(),
        last_name: form.lastName.trim(),
        ...(form.middleName.trim() && { middle_name: form.middleName.trim() }),
        ...(form.suffix !== "None" && { suffix: form.suffix }),
        ...(contactCheck.type === "phone" && { phone: contactCheck.normalized }),
        ...(contactCheck.type === "email" && { email: contactCheck.normalized }),
        password: form.password,
      };

      const res = await apiPost("/api/v1/auth/register", payload);
      const tokens = await parseResponse(res);
      try {
        await login(tokens);
      } catch {
        setErrors({
          contact: t(
            "auth.errors.contact_unavailable",
            {},
            "We could not create an account with those details. If you already have an account, sign in instead."
          ),
        });
        return;
      }
      navigate("/onboarding", { replace: true });
    } catch (err) {
      const msg = err.message ?? "";
      if (err.status === 422) {
        setErrors({ general: t("auth.errors.general", {}, "Something went wrong. Please try again.") });
      } else {
        setErrors({ general: msg || t("auth.errors.general", {}, "Something went wrong. Please try again.") });
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!agreed) return;

    const errs = validate();
    if (Object.keys(errs).length) {
      setErrors(errs);
      return;
    }

    const contactCheck = validateContact(form.contact.trim());
    // For email registrations, verify the address with an OTP first.
    if (contactCheck.type === "email" && !emailVerified) {
      setEmailOtpSending(true);
      setEmailOtpError("");
      try {
        await authApi.requestRegistrationEmailOtp(contactCheck.normalized);
        setEmailOtpStep("verify");
      } catch (err) {
        setEmailOtpError(err?.message || "Could not send the verification code. Try again.");
      } finally {
        setEmailOtpSending(false);
      }
      return;
    }
    // For phone registrations, verify the number with an SMS OTP first.
    if (contactCheck.type === "phone" && !phoneVerified) {
      setPhoneOtpSending(true);
      setPhoneOtpError("");
      try {
        await authApi.requestPhoneOtp(contactCheck.normalized);
        setPhoneOtpStep("verify");
      } catch (err) {
        setPhoneOtpError(err?.message || t("auth.phone_otp_send_error", {}, "Could not send the verification code. Try again."));
      } finally {
        setPhoneOtpSending(false);
      }
      return;
    }

    await doRegister();
  };

  const handleVerifyEmailOtp = async () => {
    const contactCheck = validateContact(form.contact.trim());
    if (!emailOtpCode.trim()) {
      setEmailOtpError("Enter the verification code.");
      return;
    }
    setEmailOtpSending(true);
    setEmailOtpError("");
    try {
      await authApi.verifyRegistrationEmailOtp(contactCheck.normalized, emailOtpCode.trim());
      setEmailVerified(true);
      setEmailOtpStep(null);
      await doRegister();
    } catch (err) {
      setEmailOtpError(err?.message || "Invalid or expired code. Try again.");
    } finally {
      setEmailOtpSending(false);
    }
  };

  const handleVerifyPhoneOtp = async () => {
    const contactCheck = validateContact(form.contact.trim());
    if (!phoneOtpCode.trim()) {
      setPhoneOtpError(t("auth.phone_otp_code_required", {}, "Enter the verification code."));
      return;
    }
    setPhoneOtpSending(true);
    setPhoneOtpError("");
    try {
      await authApi.verifyPhoneOtp(contactCheck.normalized, phoneOtpCode.trim());
      setPhoneVerified(true);
      setPhoneOtpStep(null);
      await doRegister();
    } catch (err) {
      setPhoneOtpError(err?.message || t("auth.phone_otp_invalid", {}, "Invalid or expired code. Try again."));
    } finally {
      setPhoneOtpSending(false);
    }
  };

  // Google sign-up via Supabase OAuth (PKCE) → backend /auth/google
  const { handleGoogle, loading: googleLoading, error: googleError } = useGoogleAuth({
    redirectTo: `${window.location.origin}/register`,
    onResult: async (data) => {
      // Farmers never carry 2FA, but an existing 2FA-enabled account (DFTC/
      // SuperAdmin) trying to sign up must complete the factor from /login.
      if (data.mfa_required) {
        setErrors({
          general: t(
            "auth.errors.need_login_for_2fa",
            {},
            "Your account requires two-factor authentication. Please sign in from the login page."
          ),
        });
        return;
      }
      // Hold auth data and require reviewing Terms and Conditions then Privacy Policy
      setPendingGoogleAuth(data);
      setGoogleConsentStep("terms");
    },
  });

  const handleCancelGoogleAuth = async () => {
    try {
      if (supabase) {
        await supabase.auth.signOut();
      }
    } catch {
      // Ignore cleanup error
    }
    setPendingGoogleAuth(null);
    setGoogleConsentStep(null);
  };

  const handleCompleteGoogleAuth = async () => {
    if (!pendingGoogleAuth) return;
    setGoogleSubmitting(true);
    try {
      const me = await login(pendingGoogleAuth);
      setGoogleConsentStep(null);
      setPendingGoogleAuth(null);
      // Google registration may create a fresh farmer account before this
      // callback. Keep new farmers (or any account flagged as needing
      // onboarding) in the setup flow instead of dropping them on the
      // dashboard with an incomplete profile.
      if (pendingGoogleAuth?.onboarding_required || me?.role?.role_name?.toLowerCase() === "farmer") {
        navigate("/onboarding", { replace: true });
      } else {
        navigate(getGoogleRegistrationDestination(me?.role?.role_name), { replace: true });
      }
    } catch (err) {
      setGoogleConsentStep(null);
      setErrors({
        general: err.message || t("auth.errors.general", {}, "Something went wrong. Please try again."),
      });
    } finally {
      setGoogleSubmitting(false);
    }
  };

  const handleInstall = async () => {
    setInstalling(true);
    try {
      await promptInstall();
    } finally {
      setInstalling(false);
    }
  };

  const reqLabels = {
    min_chars: t("auth.requirements.min_chars", {}, "At least 8 characters"),
    uppercase: t("auth.requirements.uppercase", {}, "At least 1 uppercase letter"),
    number: t("auth.requirements.number", {}, "At least 1 number"),
    special_char: t("auth.requirements.special_char", {}, "At least 1 special character"),
  };

  return (
    <main className="min-h-screen bg-white flex flex-col items-center px-4 py-12">
      {/* Logo + header + Language Switcher */}
      <div className="w-full max-w-xl relative flex flex-col items-center mb-6">
        <div className="absolute right-0 top-1 z-10">
          <AuthLanguageSwitcher />
        </div>
        <LogoMark />
        <h1 className="-mt-15 text-[26px] font-bold text-[var(--hw-neutral-900)] leading-tight text-center">
          {t("auth.register_title", {}, "Create your farmer account")}
        </h1>
      </div>

      {/* Form card */}
      <div className="w-full max-w-xl bg-white rounded-2xl border border-[var(--hw-neutral-200)] shadow-[0_2px_16px_0_rgba(0,0,0,0.07)] p-8 space-y-4">
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {/* General error */}
          {errors.general && (
            <p role="alert" className="text-[13px] text-red-600 font-medium">
              {errors.general}
            </p>
          )}

          {/* First Name */}
          <Field id="firstName" label={t("auth.first_name", {}, "First Name")} required>
            <input
              id="firstName"
              type="text"
              required
              aria-required="true"
              value={form.firstName}
              onChange={setName("firstName")}
              autoCapitalize="words"
              placeholder="Juan"
              className={inputCls}
            />
            {errors.firstName && <p role="alert" className="text-[12px] text-red-600 mt-1">{errors.firstName}</p>}
          </Field>

          {/* Last Name */}
          <Field id="lastName" label={t("auth.last_name", {}, "Last Name")} required>
            <input
              id="lastName"
              type="text"
              required
              aria-required="true"
              value={form.lastName}
              onChange={setName("lastName")}
              autoCapitalize="words"
              placeholder="Dela Cruz"
              className={inputCls}
            />
            {errors.lastName && <p role="alert" className="text-[12px] text-red-600 mt-1">{errors.lastName}</p>}
          </Field>

          {/* Middle Name */}
          <Field
            id="middleName"
            label={t("auth.middle_name", {}, "Middle Name")}
            optional
            optionalText={t("auth.optional_label", {}, "(optional)")}
          >
            <input
              id="middleName"
              type="text"
              value={form.middleName}
              onChange={setName("middleName")}
              autoCapitalize="words"
              placeholder="Santos"
              className={inputCls}
            />
          </Field>

          {/* Suffix */}
          <Field
            id="suffix"
            label={t("auth.suffix", {}, "Suffix")}
            optional
            optionalText={t("auth.optional_label", {}, "(optional)")}
          >
            <div className="relative">
              <select
                id="suffix"
                value={form.suffix}
                onChange={set("suffix")}
                style={{ color: form.suffix === "None" ? "var(--hw-neutral-400, #9ca3af)" : "var(--hw-neutral-900, #111827)" }}
                className={`w-full h-11 px-3.5 text-[16px] bg-[var(--hw-neutral-50)] border border-[var(--hw-neutral-200)] rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--hw-green-700)] focus:border-transparent transition-shadow appearance-none pr-9 ${
                  form.suffix === "None" ? "text-[var(--hw-neutral-500)] text-gray-400" : "text-[var(--hw-neutral-900)]"
                }`}
              >
                <option value="None" hidden disabled>
                  {t("auth.suffix_placeholder", {}, "Ex. Jr.")}
                </option>
                {SUFFIX_OPTIONS.filter((s) => s !== "None").map((s) => (
                  <option key={s} value={s} style={{ color: "#111827" }}>
                    {s}
                  </option>
                ))}
              </select>
              <svg
                className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--hw-neutral-500)] pointer-events-none"
                fill="none"
                viewBox="0 0 10 6"
                aria-hidden="true"
              >
                <path
                  d="M1 1l4 4 4-4"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
          </Field>

          {/* Combined Email or mobile number */}
          <Field id="contact" label={t("auth.email_or_mobile", {}, "Email or mobile number")} required>
            <ContactInput
              id="contact"
              value={form.contact}
              onChange={(val) => {
                setForm((f) => ({ ...f, contact: val }));
                setErrors((err) => ({ ...err, contact: "" }));
              }}
              placeholder={t("auth.contact_placeholder", {}, "name@example.com or 09XXXXXXXXX")}
              required
              className={inputCls}
              error={!!errors.contact}
            />
            {errors.contact && <p role="alert" className="text-[12px] text-red-600 mt-1">{errors.contact}</p>}
          </Field>

          {/* Password */}
          <div className="space-y-1.5">
            <label htmlFor="password" className="block text-[15px] font-medium text-[var(--hw-neutral-700)]">
              {t("auth.password_label", {}, "Password")}
              <span className="text-red-500 ml-1 font-semibold" aria-hidden="true">*</span>
            </label>
            <div className="relative">
              <input
                id="password"
                type={showPw ? "text" : "password"}
                autoComplete="new-password"
                required
                aria-required="true"
                value={form.password}
                onChange={set("password")}
                placeholder={t("auth.password_placeholder", {}, "Enter your password")}
                className={`${inputCls} pr-11`}
              />
              <button
                type="button"
                onClick={() => setShowPw((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--hw-neutral-500)] hover:text-[var(--hw-neutral-600)] p-1"
                aria-label={showPw ? "Hide password" : "Show password"}
              >
                {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            {form.password && (
              <ul className="mt-2 space-y-1">
                {PASSWORD_REQUIREMENTS.map((req) => {
                  const ok = req.test(form.password);
                  return (
                    <li
                      key={req.key}
                      className={`flex items-center gap-1.5 text-[12px] transition-colors ${
                        ok ? "text-emerald-600" : "text-[var(--hw-neutral-500)]"
                      }`}
                    >
                      <div
                        className={`w-4 h-4 rounded-full flex items-center justify-center flex-shrink-0 border ${
                          ok
                            ? "bg-emerald-500 border-emerald-500"
                            : "border-[var(--hw-neutral-300)]"
                        }`}
                      >
                        {ok && <Check className="w-2.5 h-2.5 text-white" />}
                      </div>
                      {reqLabels[req.key]}
                    </li>
                  );
                })}
              </ul>
            )}
            {errors.password && <p role="alert" className="text-[12px] text-red-600 mt-1">{errors.password}</p>}
          </div>

          {/* Confirm password */}
          <div className="space-y-1.5">
            <label htmlFor="confirmPassword" className="block text-[15px] font-medium text-[var(--hw-neutral-700)]">
              {t("auth.confirm_password_label", {}, "Confirm Password")}
              <span className="text-red-500 ml-1 font-semibold" aria-hidden="true">*</span>
            </label>
            <div className="relative">
              <input
                id="confirmPassword"
                type={showCfm ? "text" : "password"}
                autoComplete="new-password"
                required
                aria-required="true"
                value={form.confirmPassword}
                onChange={set("confirmPassword")}
                placeholder={t("auth.confirm_password_placeholder", {}, "Repeat your password")}
                className={`${inputCls} pr-11`}
              />
              <button
                type="button"
                onClick={() => setShowCfm((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--hw-neutral-500)] hover:text-[var(--hw-neutral-600)] p-1"
                aria-label={showCfm ? "Hide password" : "Show password"}
              >
                {showCfm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            {form.confirmPassword && (
              <p
                role="status"
                aria-live="polite"
                className={`text-[12px] mt-1 ${
                  form.password === form.confirmPassword ? "text-emerald-600" : "text-red-600"
                }`}
              >
                {form.password === form.confirmPassword
                  ? t("auth.passwords_match", {}, "Passwords match.")
                  : t("auth.errors.password_mismatch", {}, "Passwords do not match.")}
              </p>
            )}
            {errors.confirmPassword && (
              <p role="alert" className="text-[12px] text-red-600 mt-1">{errors.confirmPassword}</p>
            )}
          </div>

          {/* Registration Agreement Notice with Checkbox */}
          <div className="pt-1 flex items-start gap-2.5 text-[12px] text-[var(--hw-neutral-600)] leading-relaxed">
            <input
              id="agreeTerms"
              type="checkbox"
              checked={agreed}
              onChange={(e) => setAgreed(e.target.checked)}
              className="mt-0.5 w-4 h-4 rounded border-[var(--hw-neutral-300)] text-[var(--hw-green-700)] focus:ring-[var(--hw-green-700)] accent-[var(--hw-green-700)] cursor-pointer flex-shrink-0"
            />
            <label htmlFor="agreeTerms" className="text-[12px] text-[var(--hw-neutral-600)] leading-relaxed cursor-pointer select-none">
              {authLang === "ceb" ? (
                <span>
                  Paghimo nimo og account, mouyon ka sa{" "}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setViewLegalModal("terms");
                    }}
                    className="text-[12px] text-[var(--hw-green-800)] font-semibold underline hover:text-[var(--hw-green-900)] cursor-pointer inline align-baseline p-0 bg-transparent"
                  >
                    Mga Termino ug Kondisyon
                  </button>{" "}
                  ug nagpamatuod nga nabasa nimo ang{" "}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setViewLegalModal("privacy");
                    }}
                    className="text-[12px] text-[var(--hw-green-800)] font-semibold underline hover:text-[var(--hw-green-900)] cursor-pointer inline align-baseline p-0 bg-transparent"
                  >
                    Patakaran sa Privacy
                  </button>.
                </span>
              ) : authLang === "tl" ? (
                <span>
                  Sa paggawa ng account, sumasang-ayon ka sa{" "}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setViewLegalModal("terms");
                    }}
                    className="text-[12px] text-[var(--hw-green-800)] font-semibold underline hover:text-[var(--hw-green-900)] cursor-pointer inline align-baseline p-0 bg-transparent"
                  >
                    Mga Tuntunin at Kundisyon
                  </button>{" "}
                  at kinikilala mong nabasa mo ang{" "}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setViewLegalModal("privacy");
                    }}
                    className="text-[12px] text-[var(--hw-green-800)] font-semibold underline hover:text-[var(--hw-green-900)] cursor-pointer inline align-baseline p-0 bg-transparent"
                  >
                    Patakaran sa Privacy
                  </button>.
                </span>
              ) : (
                <span>
                  By creating an account, you agree to the{" "}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setViewLegalModal("terms");
                    }}
                    className="text-[12px] text-[var(--hw-green-800)] font-semibold underline hover:text-[var(--hw-green-900)] cursor-pointer inline align-baseline p-0 bg-transparent"
                  >
                    Terms and Conditions
                  </button>{" "}
                  and acknowledge the{" "}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setViewLegalModal("privacy");
                    }}
                    className="text-[12px] text-[var(--hw-green-800)] font-semibold underline hover:text-[var(--hw-green-900)] cursor-pointer inline align-baseline p-0 bg-transparent"
                  >
                    Privacy Policy
                  </button>.
                </span>
              )}
            </label>
          </div>

          {/* Submit */}
          <button
            type="submit"
            disabled={loading || !agreed}
            className="w-full h-11 flex items-center justify-center bg-[var(--hw-green-700)] text-white text-[15px] font-semibold rounded-xl hover:bg-[var(--hw-green-800)] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {loading
              ? t("auth.sign_up_loading", {}, "Creating account…")
              : t("auth.sign_up", {}, "Create account")}
          </button>
        </form>

        {/* Divider */}
        <div className="flex items-center gap-3">
          <div className="flex-1 h-px bg-[var(--hw-neutral-200)]" />
          <span className="text-[12px] text-[var(--hw-neutral-500)] font-medium">
            {t("auth.or", {}, "or")}
          </span>
          <div className="flex-1 h-px bg-[var(--hw-neutral-200)]" />
        </div>

        {/* Google */}
        <button
          type="button"
          onClick={handleGoogle}
          disabled={loading || googleLoading || !agreed}
          className="w-full h-11 flex items-center justify-center gap-2.5 bg-white border border-[var(--hw-neutral-200)] text-[15px] font-medium text-[var(--hw-neutral-700)] rounded-xl hover:bg-[var(--hw-neutral-50)] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          <svg viewBox="0 0 24 24" className="w-5 h-5" aria-hidden="true">
            <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
            <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
            <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" />
            <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
          </svg>
          {t("auth.google_sign_up", {}, "Sign up with Google")}
        </button>
        {googleError && (
          <p role="alert" className="text-[13px] text-red-600 font-medium text-center">
            {googleError}
          </p>
        )}

        {/* PWA install prompt — shown only when browser supports it and not yet installed */}
        {isInstallable && !isInstalled && (
          <button
            type="button"
            onClick={handleInstall}
            disabled={installing}
            className="w-full h-11 flex items-center justify-center gap-2.5 bg-[var(--hw-green-50)] border border-[var(--hw-green-200)] text-[15px] font-medium text-[var(--hw-green-800)] rounded-xl hover:bg-[var(--hw-green-100)] disabled:opacity-60 transition-colors"
          >
            <Download className="w-4.5 h-4.5" aria-hidden="true" />
            {installing
              ? t("auth.installing_pwa", {}, "Installing…")
              : t("auth.install_pwa", {}, "Install HarvestWise app")}
          </button>
        )}

        <p className="text-center text-[14px] text-[var(--hw-neutral-600)]">
          {t("auth.already_have_farmer_account", {}, "Already have an account?")}{" "}
          <Link
            to="/login"
            className="font-semibold text-[var(--hw-green-700)] hover:text-[var(--hw-green-800)] transition-colors"
          >
            {t("auth.sign_in_link", {}, "Sign in")}
          </Link>
        </p>
      </div>

      {emailOtpStep === "verify" && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
          <div className="w-full max-w-sm bg-white rounded-2xl p-6 space-y-4">
            <h2 className="text-[18px] font-bold text-[var(--hw-neutral-900)]">Verify your email</h2>
            <p className="text-[13px] text-[var(--hw-neutral-600)]">Enter the code sent to {form.contact.trim()}.</p>
            <input
              type="text"
              value={emailOtpCode}
              onChange={(e) => setEmailOtpCode(e.target.value)}
              placeholder="Verification code"
              className={inputCls}
            />
            {emailOtpError && <p className="text-[12px] text-red-600">{emailOtpError}</p>}
            <div className="flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => { setEmailOtpStep(null); setEmailOtpCode(""); }}
                className="h-10 px-3.5 text-[13px] font-medium border border-[var(--hw-neutral-200)] rounded-xl"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleVerifyEmailOtp}
                disabled={emailOtpSending}
                className="h-10 px-3.5 text-[13px] font-medium text-white bg-[var(--hw-green-700)] rounded-xl disabled:opacity-60"
              >
                {emailOtpSending ? "Verifying…" : "Verify"}
              </button>
            </div>
          </div>
        </div>
      )}

      {phoneOtpStep === "verify" && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
          <div className="w-full max-w-sm bg-white rounded-2xl p-6 space-y-4">
            <h2 className="text-[18px] font-bold text-[var(--hw-neutral-900)]">
              {t("auth.phone_otp_title", {}, "Verify your phone")}
            </h2>
            <p className="text-[13px] text-[var(--hw-neutral-600)]">
              {t("auth.phone_otp_instruction", { phone: form.contact.trim() }, "Enter the code sent to {phone}.")}
            </p>
            <input
              type="text"
              value={phoneOtpCode}
              onChange={(e) => setPhoneOtpCode(e.target.value)}
              placeholder={t("auth.phone_otp_placeholder", {}, "Verification code")}
              className={inputCls}
            />
            {phoneOtpError && <p className="text-[12px] text-red-600">{phoneOtpError}</p>}
            <div className="flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => { setPhoneOtpStep(null); setPhoneOtpCode(""); }}
                className="h-10 px-3.5 text-[13px] font-medium border border-[var(--hw-neutral-200)] rounded-xl"
              >
                {t("auth.phone_otp_cancel", {}, "Cancel")}
              </button>
              <button
                type="button"
                onClick={handleVerifyPhoneOtp}
                disabled={phoneOtpSending}
                className="h-10 px-3.5 text-[13px] font-medium text-white bg-[var(--hw-green-700)] rounded-xl disabled:opacity-60"
              >
                {phoneOtpSending
                  ? t("auth.phone_otp_verifying", {}, "Verifying…")
                  : t("auth.phone_otp_verify", {}, "Verify")}
              </button>
            </div>
          </div>
        </div>
      )}

      <Footer lang={authLang} className="mt-2" />

      {/* Informational Legal Modal on link click */}
      {viewLegalModal === "terms" && (
        <LegalModal
          docType="terms"
          onClose={() => setViewLegalModal(null)}
        >
          <TermsContent />
        </LegalModal>
      )}
      {viewLegalModal === "privacy" && (
        <LegalModal
          docType="privacy"
          onClose={() => setViewLegalModal(null)}
        >
          <PrivacyPolicyContent />
        </LegalModal>
      )}

      {/* Google Sign-up Post-Auth Consent Flow Modal */}
      {googleConsentStep && (
        <LegalModal
          docType={googleConsentStep}
          onClose={handleCancelGoogleAuth}
          footer={
            <GoogleConsentFooter
              step={googleConsentStep}
              onCancel={handleCancelGoogleAuth}
              onBack={
                googleConsentStep === "privacy"
                  ? () => setGoogleConsentStep("terms")
                  : handleCancelGoogleAuth
              }
              onProceed={
                googleConsentStep === "terms"
                  ? () => setGoogleConsentStep("privacy")
                  : handleCompleteGoogleAuth
              }
              isSubmitting={googleSubmitting}
            />
          }
        >
          {googleConsentStep === "terms" ? <TermsContent /> : <PrivacyPolicyContent />}
        </LegalModal>
      )}
    </main>
  );
}

export { RegisterPage as default };
