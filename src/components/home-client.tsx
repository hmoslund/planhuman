"use client";

import { useRouter } from "next/navigation";
import Script from "next/script";
import { FormEvent, useEffect, useRef, useState } from "react";


declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement,
        options: { sitekey: string; callback: (token: string) => void }
      ) => string;
    };
  }
}

type Branding = Partial<{
  logoSrc: string;
  brandName: string;
  tagline: string;
  heroTitle: string;
  heroDescription: string;
  featureCard1Title: string;
  featureCard1Desc: string;
  featureCard2Title: string;
  featureCard2Desc: string;
  featureCard3Title: string;
  featureCard3Desc: string;
  accessLabel: string;
  signIn: string;
  createAccount: string;
  loginBtn: string;
  registerBtn: string;
  aliasLabel: string;
  aliasPlaceholder: string;
  aliasHint: string;
  passwordLabel: string;
  passwordPlaceholder: string;
  countryLabel: string;
  countryDK: string;
  countrySE: string;
  countryNO: string;
  countryFI: string;
  countryUK: string;
  loginAliasPlaceholder: string;
  loginPasswordPlaceholder: string;
  demoText: string;
  demoAlias: string;
  demoPassword: string;
  deleteNotice: string;
  anonymousText: string;
  requestFailed: string;
  working: string;
  signInBtn: string;
  createAccountBtn: string;
  signedUpWithAlias: string;
  recoveryResetDescription: string;
  resetPasswordBtn: string;
  recoverySaved: string;
  recoveryCodeLabel: string;
  copyBtn: string;
  dataHandlingTitle: string;
  dataHandlingP1: string;
  dataHandlingP2: string;
  dataHandlingP3: string;
  peopleTitle: string;
  peopleP1: string;
  peopleP2: string;
  missionTitle: string;
  missionP1: string;
  missionP2: string;
  missionFree: string;
  missionPremium: string;
  missionP4: string;
  ideaTitle: string;
  ideaP1: string;
  ideaEmail: string;
  premiumNote: string;
  buymeacoffeeUrl: string;
  supportTitle: string;
  supportDescription: string;
  supportLinkText: string;
}>;

type Props = {
  formToken: string;
  turnstileSiteKey: string | null;
  branding?: Branding;
};

const DEFAULT_BRANDING: Required<Branding> = {
  logoSrc: "/phlogo.png",
  brandName: "PlanHumans",
  tagline: "PlanHumans",
  heroTitle: "A calm, human-first space for personal wealth planning.",
  heroDescription:
    "Track your assets, debts, income, goals and pensions in one calm dashboard built for everyday people rather than finance professionals.",
  featureCard1Title: "One page",
  featureCard1Desc: "A single dashboard with your key wealth numbers at a glance.",
  featureCard2Title: "Secure",
  featureCard2Desc: "Each user keeps their own private wealth record — no one else can see it.",
  featureCard3Title: "Free to use",
  featureCard3Desc:
    "but become premium user, or donate to support this project and feel good projects.",
  accessLabel: "Access",
  signIn: "Sign in",
  createAccount: "Create account",
  loginBtn: "Login",
  registerBtn: "Register",
  aliasLabel: "Alias",
  aliasPlaceholder: "your-alias",
  aliasHint: "Lowercase letters, numbers, - or _ only — not an email address, so no @ or dots.",
  passwordLabel: "Password",
  passwordPlaceholder: "Your password",
  countryLabel: "Country",
  countryDK: "Denmark",
  countrySE: "Sweden",
  countryNO: "Norway",
  countryFI: "Finland",
  countryUK: "United Kingdom",
  loginAliasPlaceholder: "your-alias",
  loginPasswordPlaceholder: "Your password",
  demoText: 'Want to try it out? Sign in with username',
  demoAlias: '"demo"',
  demoPassword: 'and password "demodemo".',
  deleteNotice:
    "For your safety, users without data will be deleted after 2 months. Users that have not been active for 12 months will be deleted.",
  anonymousText:
    "This account is anonymous by design — pick an alias and a password. No email required.",
  requestFailed: "The request could not be completed.",
  working: "Working...",
  signInBtn: "Sign in",
  createAccountBtn: "Create account",
  signedUpWithAlias: "Signed up with an alias?",
  recoveryResetDescription:
    "Reset your password with the alias and recovery code from signup. This issues a new recovery code — save it, it replaces the old one.",
  resetPasswordBtn: "Reset password",
  recoverySaved: "I have saved this recovery code somewhere safe.",
  recoveryCodeLabel: "Save this now",
  copyBtn: "Copy",
  dataHandlingTitle: "How Your Data Is Handled",
  dataHandlingP1:
    "Your data is securely hosted, and it belongs entirely to you. We do not sell, rent, or share your personal or financial information.",
  dataHandlingP2:
    "New accounts are anonymous by design — we don&apos;t ask for your name or email, just an alias and a password. Because there&apos;s no email on file, a one-time recovery code shown right after signup is the only way back into your account if you forget your password, so save it somewhere safe.",
  dataHandlingP3:
    "If you ever decide to leave, clicking &quot;Delete&quot; permanently removes all your data instantly. We also preserve the right to delete your data to protect your and other users data.",
  peopleTitle: "The People Behind the Project",
  peopleP1:
    "Many financial advisors push you toward expensive platforms, and similar tools often operate for profit or monetize your private information.",
  peopleP2:
    "We do things differently. We got tired of spreadsheets, and banks&apos; stupid systems — so we built this as a secure, anonymous, non-profit, hobby-based project — and we do not want your name, contact details, etc. It is your sensitive data. If you are able to support with a cup of coffee — great. All donations will be used to make this better for you.",
  missionTitle: "Our Mission Is Simple",
  missionP1:
    "We want to give everyone access to free, straightforward tools to create a wealth plan and take control of their financial future.",
  missionP2: "To keep this service free while protecting your privacy, we offer two simple options:",
  missionFree: "Free Plan: Supported by discreet advertisements.",
  missionPremium: "Premium plan: 10 USD in your local currency to unlock additional features and turn off ads.",
  missionP4: "Every donation goes directly toward hosting, security, and developing cool new features.",
  ideaTitle: "Have a great idea for the app?",
  ideaP1:
    "If you&apos;ve supported us with a coffee, we&apos;d love to hear your thoughts! Drop us an email anytime at",
  ideaEmail: "people@planhumans.com",
  premiumNote:
    "Some features (adding goals, unlimited AI suggestions) are for premium users only. Donate 10 USD to unlock premium for 1 year. PlanHumans is a non-profit — donations go toward making the solution better, more secure, and covering advertising expenses.",
  buymeacoffeeUrl: "https://buymeacoffee.com/planhumans",
  supportTitle: "Support the project",
  supportDescription:
    "PlanHumans is free to use. If you find it useful, consider buying us a coffee to support development.",
  supportLinkText: "buymeacoffee.com/planhumans",
};

export function HomeClient({ formToken, turnstileSiteKey, branding }: Props) {
  const b = { ...DEFAULT_BRANDING, ...branding };
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "register">("login");

  const [loginForm, setLoginForm] = useState({ identifier: "", password: "" });
  const [registerForm, setRegisterForm] = useState({ alias: "", password: "", country: "DK" });
  const [honeypot, setHoneypot] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");

  const [status, setStatus] = useState<string | null>(null);
  const [aliasSuggestions, setAliasSuggestions] = useState<string[]>([]);
  const [pending, setPending] = useState(false);

  const [recoveryReveal, setRecoveryReveal] = useState<string | null>(null);
  const [recoverySaved, setRecoverySaved] = useState(false);

  const [recoveryResetForm, setRecoveryResetForm] = useState({ alias: "", recoveryCode: "", password: "" });
  const [recoveryResetStatus, setRecoveryResetStatus] = useState<string | null>(null);
  const [recoveryResetReveal, setRecoveryResetReveal] = useState<string | null>(null);

  const turnstileContainerRef = useRef<HTMLDivElement>(null);
  const [turnstileScriptLoaded, setTurnstileScriptLoaded] = useState(false);

  // The register form (and its Turnstile container) only mounts once the user
  // switches to the "register" tab, which is after the Turnstile script has
  // already run its one-time implicit auto-render scan. So we render the
  // widget explicitly, once the container exists and the script is ready.
  useEffect(() => {
    if (mode !== "register" || !turnstileSiteKey || !turnstileScriptLoaded) return;
    const container = turnstileContainerRef.current;
    if (!container || container.childElementCount > 0) return;

    window.turnstile?.render(container, {
      sitekey: turnstileSiteKey,
      callback: (token: string) => setTurnstileToken(token),
    });
  }, [mode, turnstileSiteKey, turnstileScriptLoaded]);

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setStatus(null);

    const response = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(loginForm),
    });

    const data = await response.json();
    setPending(false);

    if (!response.ok) {
      setStatus(data.error ?? "The request could not be completed.");
      return;
    }

    router.push("/dashboard");
  }

  async function handleRegister(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setStatus(null);
    setAliasSuggestions([]);

    const response = await fetch("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...registerForm, formToken, turnstileToken, website: honeypot }),
    });

    const data = await response.json();
    setPending(false);

    if (!response.ok) {
      setStatus(data.error ?? "The request could not be completed.");
      setAliasSuggestions(data.suggestions ?? []);
      return;
    }

    setRecoveryReveal(data.recoveryCode);
  }

  async function handleRecoveryReset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setRecoveryResetStatus(null);
    setRecoveryResetReveal(null);

    const response = await fetch("/api/auth/recovery-reset", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(recoveryResetForm),
    });
    const data = await response.json();

    if (!response.ok) {
      setRecoveryResetStatus(data.error ?? "The request could not be completed.");
      return;
    }

    setRecoveryResetStatus(data.message ?? "Password updated.");
    setRecoveryResetReveal(data.recoveryCode);
    setRecoveryResetForm({ alias: "", recoveryCode: "", password: "" });
  }

  async function copyToClipboard(value: string) {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      // Clipboard access can fail (permissions, insecure context) — the code is still on screen to copy by hand.
    }
  }

  if (recoveryReveal) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[radial-gradient(circle_at_top,_#f7f2ea,_#f5f7fb_55%,_#eef2ff)] p-6 text-slate-900">
        <div className="w-full max-w-lg rounded-3xl border border-amber-200 bg-white p-8 shadow-[0_20px_80px_rgba(15,23,42,0.08)]">
          <span className="inline-flex rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-sm font-medium text-amber-800">
            {b.recoveryCodeLabel}
          </span>
          <h1 className="mt-4 text-2xl font-semibold text-slate-900">{b.brandName} recovery code</h1>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            Your account is anonymous — we don&apos;t have an email for you. This code is the <strong>only</strong> way
            to reset your password if you forget it. We cannot show it to you again, and we cannot recover your
            account without it.
          </p>
          <div className="mt-6 flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-4">
            <code className="break-all text-lg font-semibold tracking-wide text-slate-900">{recoveryReveal}</code>
            <button
              type="button"
              onClick={() => copyToClipboard(recoveryReveal)}
              className="shrink-0 rounded-full border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100"
            >
              Copy
            </button>
          </div>
          <label className="mt-6 flex items-start gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={recoverySaved}
              onChange={(event) => setRecoverySaved(event.target.checked)}
              className="mt-1"
            />
            {b.recoverySaved}
          </label>
          <button
            type="button"
            disabled={!recoverySaved}
            onClick={() => router.push("/dashboard")}
            className="mt-6 w-full rounded-2xl bg-slate-900 px-4 py-3 font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Continue to dashboard
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[radial-gradient(circle_at_top,_#f7f2ea,_#f5f7fb_55%,_#eef2ff)] p-6 text-slate-900">
      {turnstileSiteKey && (
        <Script
          src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
          strategy="afterInteractive"
          async
          defer
          onLoad={() => setTurnstileScriptLoaded(true)}
        />
      )}
      <div className="mx-auto flex max-w-6xl flex-col gap-8 lg:flex-row lg:items-start lg:justify-between">
        <section className="max-w-2xl rounded-3xl border border-slate-200 bg-white/80 p-8 shadow-[0_20px_80px_rgba(15,23,42,0.08)] backdrop-blur">
          <img
            src={b.logoSrc}
            alt={b.brandName}
            className="mb-4 h-20 w-auto max-w-[240px] rounded-xl object-contain"
          />
          <span className="inline-flex rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-sm font-medium text-slate-600">
            {b.tagline}
          </span>
          <h1 className="mt-5 text-4xl font-semibold tracking-tight text-slate-900 sm:text-5xl">
            {b.heroTitle}
          </h1>
          <p className="mt-4 max-w-xl text-lg leading-8 text-slate-600">
            {b.heroDescription}
          </p>
          <div className="mt-8 grid gap-4 sm:grid-cols-3">
            {[
              { title: b.featureCard1Title, description: b.featureCard1Desc },
              { title: b.featureCard2Title, description: b.featureCard2Desc },
              { title: b.featureCard3Title, description: b.featureCard3Desc },
            ].map((item) => (
              <div key={item.title} className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <h2 className="text-sm font-semibold text-slate-900">{item.title}</h2>
                <p className="mt-2 text-sm leading-6 text-slate-600">{item.description}</p>
              </div>
            ))}
          </div>

          <div className="mt-8 space-y-4">
            <img
              src="/sampleai.png"
              alt="Sample of the AI guided advisory in PlanHumans"
              className="w-full rounded-2xl border border-slate-200 shadow-sm"
            />
            <img
              src="/overview2.png"
              alt="Sample of the wealth overview dashboard in PlanHumans"
              className="w-full rounded-2xl border border-slate-200 shadow-sm"
            />
            <img
              src="/pension.png"
              alt="Plan and simulate our retirement"
              className="w-full rounded-2xl border border-slate-200 shadow-sm"
            />
          </div>

          <div className="mt-8 space-y-5 rounded-2xl border border-slate-200 bg-slate-50 p-6">
            <div>
              <h2 className="text-base font-semibold text-slate-900">{b.dataHandlingTitle}</h2>
              <p className="mt-2 text-sm leading-7 text-slate-600">{b.dataHandlingP1}</p>
              <p className="mt-3 text-sm leading-7 text-slate-600">{b.dataHandlingP2}</p>
              <p className="mt-3 text-sm leading-7 text-slate-600">{b.dataHandlingP3}</p>
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">{b.peopleTitle}</h2>
              <p className="mt-2 text-sm leading-7 text-slate-600">{b.peopleP1}</p>
              <p className="mt-3 text-sm leading-7 text-slate-600">{b.peopleP2}</p>
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">{b.missionTitle}</h2>
              <p className="mt-2 text-sm leading-7 text-slate-600">{b.missionP1}</p>
              <p className="mt-3 text-sm leading-7 text-slate-600">{b.missionP2}</p>
              <ul className="mt-3 space-y-2 text-sm leading-6 text-slate-600">
                <li><span className="font-medium text-slate-800">{b.missionFree}</span></li>
                <li><span className="font-medium text-slate-800">{b.missionPremium}</span></li>
              </ul>
              <p className="mt-3 text-sm leading-7 text-slate-600">{b.missionP4}</p>
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">{b.ideaTitle}</h2>
              <p className="mt-2 text-sm leading-7 text-slate-600">
                {b.ideaP1}{" "}
                <a href={`mailto:${b.ideaEmail}`} className="font-medium text-slate-900 underline">
                  {b.ideaEmail}
                </a>
                .
              </p>
            </div>
          </div>
        </section>

        <section className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-8 shadow-[0_20px_80px_rgba(15,23,42,0.08)]">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium uppercase tracking-[0.2em] text-slate-500">{b.accessLabel}</p>
              <h2 className="text-2xl font-semibold text-slate-900">
                {mode === "login" ? b.signIn : b.createAccount}
              </h2>
            </div>
            <div className="rounded-full border border-slate-200 bg-slate-50 p-1">
              <button
                className={`rounded-full px-3 py-1.5 text-sm font-medium ${mode === "login" ? "bg-slate-900 text-white" : "text-slate-600"}`}
                type="button"
                onClick={() => {
                  setMode("login");
                  setStatus(null);
                  setAliasSuggestions([]);
                }}
              >
                {b.loginBtn}
              </button>
              <button
                className={`rounded-full px-3 py-1.5 text-sm font-medium ${mode === "register" ? "bg-slate-900 text-white" : "text-slate-600"}`}
                type="button"
                onClick={() => {
                  setMode("register");
                  setStatus(null);
                  setAliasSuggestions([]);
                }}
              >
                {b.registerBtn}
              </button>
            </div>
          </div>

          {mode === "login" ? (
            <form className="mt-6 space-y-4" onSubmit={handleLogin}>
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700" htmlFor="identifier">
                  {b.aliasLabel}
                </label>
                <input
                  id="identifier"
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 outline-none ring-0"
                  value={loginForm.identifier}
                  onChange={(event) => setLoginForm((value) => ({ ...value, identifier: event.target.value }))}
                  placeholder={b.aliasPlaceholder}
                  required
                />
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700" htmlFor="login-password">
                  {b.passwordLabel}
                </label>
                <input
                  id="login-password"
                  type="password"
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 outline-none ring-0"
                  value={loginForm.password}
                  onChange={(event) => setLoginForm((value) => ({ ...value, password: event.target.value }))}
                  placeholder={b.passwordPlaceholder}
                  required
                />
              </div>

              {status && <p className="rounded-2xl bg-slate-100 px-4 py-3 text-sm text-slate-700">{status}</p>}
              <p className="rounded-2xl border border-slate-100 bg-slate-50 px-4 py-3 text-xs text-slate-600 leading-5">
                {b.deleteNotice}
              </p>
              <p className="mt-3 text-xs text-slate-500">
                {b.demoText}{" "}
                <span className="font-mono text-slate-700">{b.demoAlias}</span>{" "}
                {b.demoPassword}
              </p>

              <button className="w-full rounded-2xl bg-slate-900 px-4 py-3 font-semibold text-white transition hover:bg-slate-800" type="submit" disabled={pending}>
                {pending ? b.working : b.signInBtn}
              </button>
            </form>
          ) : (
            <form className="mt-6 space-y-4" onSubmit={handleRegister}>
              <p className="text-sm leading-6 text-slate-600">{b.anonymousText}</p>

              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700" htmlFor="alias">
                  {b.aliasLabel}
                </label>
                <input
                  id="alias"
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 outline-none ring-0"
                  value={registerForm.alias}
                  onChange={(event) => setRegisterForm((value) => ({ ...value, alias: event.target.value }))}
                  placeholder={b.aliasPlaceholder}
                  required
                />
                <p className="mt-1 text-xs text-slate-500">{b.aliasHint}</p>
                {aliasSuggestions.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {aliasSuggestions.map((suggestion) => (
                      <button
                        key={suggestion}
                        type="button"
                        onClick={() => setRegisterForm((value) => ({ ...value, alias: suggestion }))}
                        className="rounded-full border border-slate-300 px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                      >
                        {suggestion}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700" htmlFor="register-password">
                  {b.passwordLabel}
                </label>
                <input
                  id="register-password"
                  type="password"
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 outline-none ring-0"
                  value={registerForm.password}
                  onChange={(event) => setRegisterForm((value) => ({ ...value, password: event.target.value }))}
                  placeholder={b.passwordPlaceholder}
                  required
                />
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700" htmlFor="country">
                  {b.countryLabel}
                </label>
                <select
                  id="country"
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 outline-none ring-0"
                  value={registerForm.country}
                  onChange={(event) => setRegisterForm((value) => ({ ...value, country: event.target.value }))}
                >
                  <option value="DK">{b.countryDK}</option>
                  <option value="SE">{b.countrySE}</option>
                  <option value="NO">{b.countryNO}</option>
                  <option value="FI">{b.countryFI}</option>
                  <option value="UK">{b.countryUK}</option>
                </select>
              </div>

              <input
                type="text"
                name="companyWebsite"
                value={honeypot}
                onChange={(event) => setHoneypot(event.target.value)}
                className="hidden"
                tabIndex={-1}
                autoComplete="off"
                aria-hidden="true"
              />

              {turnstileSiteKey && <div ref={turnstileContainerRef} />}

              {status && <p className="rounded-2xl bg-slate-100 px-4 py-3 text-sm text-slate-700">{status}</p>}

              <button
                className="w-full rounded-2xl bg-slate-900 px-4 py-3 font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                type="submit"
                disabled={pending || (Boolean(turnstileSiteKey) && !turnstileToken)}
              >
                {pending ? b.working : b.createAccountBtn}
              </button>
            </form>
          )}

          <form className="mt-6 rounded-2xl border border-slate-200 bg-slate-50 p-4" onSubmit={handleRecoveryReset}>
            <p className="text-sm font-semibold text-slate-900">{b.signedUpWithAlias}</p>
            <p className="mt-1 text-sm text-slate-600">{b.recoveryResetDescription}</p>
            <div className="mt-3 space-y-3">
              <input
                className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 outline-none"
                value={recoveryResetForm.alias}
                onChange={(event) => setRecoveryResetForm((value) => ({ ...value, alias: event.target.value }))}
                placeholder={b.aliasLabel}
              />
              <input
                className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 outline-none"
                value={recoveryResetForm.recoveryCode}
                onChange={(event) => setRecoveryResetForm((value) => ({ ...value, recoveryCode: event.target.value }))}
                placeholder={b.recoveryCodeLabel}
              />
              <input
                className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 outline-none"
                value={recoveryResetForm.password}
                onChange={(event) => setRecoveryResetForm((value) => ({ ...value, password: event.target.value }))}
                placeholder={b.passwordLabel}
                type="password"
              />
              <button className="w-full rounded-2xl border border-slate-300 px-4 py-3 font-medium text-slate-700" type="submit">
                {b.resetPasswordBtn}
              </button>
            </div>
            {recoveryResetStatus && <p className="mt-3 text-sm text-slate-700">{recoveryResetStatus}</p>}
            {recoveryResetReveal && (
              <div className="mt-3 flex items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3">
                <code className="break-all text-sm font-semibold tracking-wide text-slate-900">{recoveryResetReveal}</code>
                <button
                  type="button"
                  onClick={() => copyToClipboard(recoveryResetReveal)}
                  className="shrink-0 rounded-full border border-amber-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-amber-100"
                >
                  {b.copyBtn}
                </button>
              </div>
            )}
          </form>

          <p className="mt-6 text-xs leading-5 text-slate-500">
            {b.premiumNote}{" "}
            <a href={b.buymeacoffeeUrl} target="_blank" rel="noopener noreferrer" className="font-medium text-slate-700 underline">
              {b.supportLinkText}
            </a>
          </p>

          <div className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 p-4">
            <p className="text-sm font-semibold text-slate-900">{b.supportTitle}</p>
            <p className="mt-1 text-sm leading-6 text-slate-600">{b.supportDescription}</p>
            <a
              href={b.buymeacoffeeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 flex items-center gap-3 rounded-2xl border border-amber-200 bg-white px-4 py-3 shadow-sm"
            >
              <img
                src="/qrcode.png"
                alt="Buy us a coffee QR code"
                className="h-24 w-auto rounded-lg object-contain"
              />
              <span className="text-sm font-medium text-slate-800 underline">{b.supportLinkText}</span>
            </a>
          </div>

        </section>
      </div>
    </main>
  );
}
