"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { forwardRef, FormEvent, useRef, useState, ReactNode } from "react";
import { registerUser, loginUser, setSessionUser } from "./auth";
import {
  completeMfaEnrollmentAction,
  loginAction,
  registerAction,
  verifyMfaLoginAction,
} from "@/src/actions/auth";

const Arrow = () => <span aria-hidden="true" className="text-lg leading-none">→</span>;

function EyeIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function EyeOffIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
      <line x1="1" y1="1" x2="23" y2="23" />
    </svg>
  );
}

function Brand({ light = false }: { light?: boolean }) {
  return (
    <Link href="/" className={`flex items-center gap-2 font-bold tracking-tight ${light ? "text-white" : "text-[#173b9f]"}`}>
      <span className={`grid h-9 w-9 place-items-center rounded-xl ${light ? "bg-white text-[#173b9f]" : "bg-[#173b9f] text-white"}`}>
        <svg viewBox="0 0 24 24" fill="currentColor" className="h-5 w-5"><path d="M12 3L1 9l11 6 9-4.91V17h2V9L12 3zM5 13.18v4L12 21l7-3.82v-4L12 17l-7-3.82z" /></svg>
      </span>
      <span className="text-xl">EduFlex</span>
    </Link>
  );
}

export function HomePage() {
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const roles = [
    {
      title: "For Students",
      desc: "View courses and upcoming deadlines, take timed quizzes with instant feedback, download study guides, and get course-focused help from EduFlex AI.",
      icon: (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5">
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 3 2 8.5 12 14l10-5.5L12 3Z" />
          <path strokeLinecap="round" strokeLinejoin="round" d="M6 11v5.5c0 1.4 2.7 2.5 6 2.5s6-1.1 6-2.5V11" />
        </svg>
      ),
    },
    {
      title: "For Instructors",
      desc: "Create quizzes, study guides, and assessments in minutes, share course materials, grade submissions with clear rubrics, and follow class progress.",
      icon: (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5">
          <path strokeLinecap="round" strokeLinejoin="round" d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 0 4 22V5.5Z" />
          <path strokeLinecap="round" strokeLinejoin="round" d="M8 7h8M8 11h8M8 15h5" />
        </svg>
      ),
    },
    {
      title: "For Administrators",
      desc: "Manage students, faculty, courses, and academic terms from one calm dashboard with built-in account protection and clear reporting.",
      icon: (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5">
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 3 4 7v5c0 5 3.4 8.6 8 10 4.6-1.4 8-5 8-10V7l-8-4Z" />
          <path strokeLinecap="round" strokeLinejoin="round" d="m9.5 12 1.8 1.8 3.5-3.8" />
        </svg>
      ),
    },
  ];

  const faqs = [
    {
      q: "What makes EduFlex a lightweight course management tool?",
      a: "EduFlex focuses on the essentials students, instructors, and administrators use every day — courses, materials, quizzes, grading, and AI study support — in a fast, uncluttered interface without the bloat of legacy LMS platforms.",
    },
    {
      q: "How does EduFlex AI help students and instructors?",
      a: "Students can ask questions about their enrolled course materials and deadlines, while instructors can quickly draft quizzes, study guides, and assessments from their uploaded content.",
    },
    {
      q: "How are university accounts kept safe?",
      a: "Every account is protected with two-step authenticator sign-in, automatic lockouts after repeated failed login attempts, and dedicated access controls for each role.",
    },
  ];

  return (
    <div className="min-h-screen bg-white text-slate-900">
      <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
          <Brand />
          <nav className="hidden items-center gap-8 text-sm font-medium text-slate-600 md:flex">
            <a href="#features" className="transition-colors hover:text-[#173b9f]">Features</a>
            <a href="#faq" className="transition-colors hover:text-[#173b9f]">FAQ</a>
          </nav>
          <div className="flex items-center gap-3">
            <Link
              href="/login"
              className="rounded-lg bg-[#173b9f] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#102b78] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#173b9f] focus-visible:ring-offset-2"
            >
              Sign in
            </Link>
          </div>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="border-b border-slate-100 bg-slate-50/60">
          <div className="mx-auto max-w-4xl px-5 py-14 text-center sm:px-6 sm:py-24">
            <p className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3.5 py-1 text-xs font-semibold tracking-wide text-[#173b9f]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#173b9f]" />
              Lightweight Course Management
            </p>

            <h1 className="mt-5 text-3xl font-bold tracking-tight text-slate-900 sm:mt-6 sm:text-5xl sm:leading-[1.12]">
              Lightweight course management,{" "}
              <span className="text-[#173b9f]">built for universities everywhere.</span>
            </h1>

            <p className="mx-auto mt-4 max-w-2xl text-sm leading-relaxed text-slate-600 sm:mt-5 sm:text-base">
              A fast, simple learning platform for students, instructors, and administrators — with AI study support, interactive quizzes, and zero legacy clutter.
            </p>

            <div className="mt-7 flex flex-col items-stretch justify-center gap-3 sm:mt-8 sm:flex-row sm:items-center">
              <Link
                href="/login"
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#173b9f] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#102b78] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#173b9f] focus-visible:ring-offset-2"
              >
                Access Portal
                <span aria-hidden="true">&rarr;</span>
              </Link>
              <a
                href="#features"
                className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white px-5 py-3 text-sm font-semibold text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50"
              >
                Explore features
              </a>
            </div>
          </div>
        </section>

        {/* Role-based Features */}
        <section id="features" className="mx-auto max-w-6xl px-5 py-14 sm:px-6 sm:py-20">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#173b9f]">Built for every role</p>
            <h2 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Simple tools that work across your campus.
            </h2>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
            {roles.map((role) => (
              <div
                key={role.title}
                className="rounded-xl border border-slate-200 bg-white p-6 transition-colors hover:border-slate-300"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50 text-[#173b9f]">
                  {role.icon}
                </div>
                <h3 className="mt-4 text-base font-bold text-slate-900">{role.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{role.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="border-t border-slate-100 bg-slate-50/40">
          <div className="mx-auto max-w-3xl px-6 py-20">
            <h2 className="text-2xl font-bold tracking-tight text-slate-900">Frequently asked questions</h2>
            <div className="mt-6 divide-y divide-slate-200 border-y border-slate-200">
              {faqs.map((faq, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={faq.q}>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                      className="flex w-full items-center justify-between gap-4 py-4 text-left text-sm font-semibold text-slate-900 transition-colors hover:text-[#173b9f] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#173b9f]"
                    >
                      <span>{faq.q}</span>
                      <span className="shrink-0 text-slate-400" aria-hidden="true">
                        {isOpen ? "−" : "+"}
                      </span>
                    </button>
                    {isOpen && (
                      <p className="pb-4 text-sm leading-relaxed text-slate-600">{faq.a}</p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white py-8">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-6 text-xs text-slate-500 sm:flex-row">
          <p className="font-semibold text-slate-700">EduFlex Learning Management System</p>
          <div className="flex items-center gap-5">
            <p>Modern course management for higher education worldwide.</p>
            <a
              href="https://docs.google.com/forms/d/e/1FAIpQLScAD_H5w8HIckUuXHU_xlRzTTwuZeoPEhke1VyX4GRh39b21g/viewform"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-[#173b9f] hover:underline"
            >
              Give Feedback
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}

export function LoginPage() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  // MFA flow state
  const [mfaStep, setMfaStep] = useState<"credentials" | "enroll" | "verify" | "backup-codes">("credentials");
  const [challengeToken, setChallengeToken] = useState("");
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [manualSecret, setManualSecret] = useState("");
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [mfaCode, setMfaCode] = useState("");
  const [useBackupCode, setUseBackupCode] = useState(false);
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [copiedBackups, setCopiedBackups] = useState(false);
  const [pendingRole, setPendingRole] = useState<"student" | "instructor" | "admin" | null>(null);

  const resetMfa = () => {
    setMfaStep("credentials");
    setChallengeToken("");
    setQrDataUrl("");
    setManualSecret("");
    setMfaCode("");
    setUseBackupCode(false);
    setBackupCodes([]);
    setPendingRole(null);
    setError("");
    setIsLoading(false);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (isLoading) return;
    setError("");
    setIsLoading(true);
    try {
      const email = emailRef.current?.value ?? "";
      const password = passwordRef.current?.value ?? "";
      const res = await loginAction({ email, password });

      if (res.mfaRequired && res.challengeToken) {
        setChallengeToken(res.challengeToken);
        setMfaCode("");
        setUseBackupCode(false);
        if (res.mfaMode === "enroll") {
          setQrDataUrl(res.qrDataUrl || "");
          setManualSecret(res.manualSecret || "");
          setMfaStep("enroll");
        } else {
          setMfaStep("verify");
        }
        setIsLoading(false);
        return;
      }

      if (res.success && res.role && res.user) {
        setSessionUser({
          name: res.user.name,
          email: res.user.email,
          password: "",
          role: res.role,
        });
        router.push(`/${res.role}`);
        return;
      }

      setError(res.error || "Invalid email or password.");
      setIsLoading(false);
    } catch {
      setError("Unable to sign in right now. Please try again.");
      setIsLoading(false);
    }
  };

  const submitMfa = async (event: FormEvent) => {
    event.preventDefault();
    if (isLoading || !mfaCode.trim()) return;
    setError("");
    setIsLoading(true);
    try {
      const res =
        mfaStep === "enroll"
          ? await completeMfaEnrollmentAction({ challengeToken, code: mfaCode.trim() })
          : await verifyMfaLoginAction({ challengeToken, code: mfaCode.trim(), useBackupCode });

      if (!res.success || !res.role || !res.user) {
        setError(res.error || "Verification failed. Please try again.");
        setIsLoading(false);
        return;
      }

      setSessionUser({
        name: res.user.name,
        email: res.user.email,
        password: "",
        role: res.role,
      });

      if (mfaStep === "enroll" && res.backupCodes && res.backupCodes.length > 0) {
        setBackupCodes(res.backupCodes);
        setPendingRole(res.role);
        setMfaStep("backup-codes");
        setIsLoading(false);
        return;
      }

      router.push(`/${res.role}`);
    } catch {
      setError("Unable to verify right now. Please try again.");
      setIsLoading(false);
    }
  };

  const downloadBackupCodes = () => {
    const content = [
      "EduFlex MFA Backup Recovery Codes",
      "Each code can be used once if you lose access to your authenticator app.",
      "",
      ...backupCodes,
      "",
    ].join("\n");
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "eduflex-mfa-backup-codes.txt";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  if (mfaStep === "enroll") {
    return (
      <AuthLayout
        eyebrow="Security setup"
        title="Set up your authenticator app."
        note="Multi-factor authentication is required for all EduFlex accounts."
        link=""
        to=""
      >
        <form onSubmit={submitMfa} className="mt-6 space-y-4">
          <p className="text-xs text-slate-600 leading-relaxed">
            Scan this QR code with Google Authenticator, Microsoft Authenticator, Authy, or Vaultwarden, then enter the 6-digit code below.
          </p>

          {qrDataUrl && (
            <div className="flex justify-center rounded-2xl border border-slate-200 bg-white p-4">
              <img src={qrDataUrl} alt="Authenticator setup QR code" className="h-44 w-44" />
            </div>
          )}

          {manualSecret && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Manual Setup Key
                </span>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(manualSecret);
                    setCopiedSecret(true);
                    setTimeout(() => setCopiedSecret(false), 2000);
                  }}
                  className="text-xs font-semibold text-[#173b9f] hover:underline cursor-pointer"
                >
                  {copiedSecret ? "Copied" : "Copy"}
                </button>
              </div>
              <p className="mt-1 break-all font-mono text-xs font-semibold text-slate-800">
                {manualSecret}
              </p>
            </div>
          )}

          <div>
            <label htmlFor="mfa-enroll-code" className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-500">
              6-Digit Authenticator Code
            </label>
            <input
              id="mfa-enroll-code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              required
              value={mfaCode}
              onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder="123456"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-center font-mono text-lg tracking-[0.35em] text-slate-900 focus:border-[#173b9f] focus:bg-white focus:outline-none"
            />
          </div>

          {error && <p className="text-xs text-red-500">{error}</p>}

          <button
            type="submit"
            disabled={isLoading || mfaCode.length !== 6}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#173b9f] py-3.5 text-sm font-bold text-white shadow-lg shadow-blue-900/15 transition hover:bg-[#102d80] disabled:opacity-60 cursor-pointer"
          >
            {isLoading ? "Verifying..." : "Enable MFA & Continue"}
          </button>

          <button
            type="button"
            onClick={resetMfa}
            className="w-full text-center text-xs font-medium text-slate-500 hover:text-slate-700 cursor-pointer"
          >
            ← Back to sign in
          </button>
        </form>
      </AuthLayout>
    );
  }

  if (mfaStep === "backup-codes") {
    return (
      <AuthLayout
        eyebrow="Save your recovery codes"
        title="MFA is now enabled."
        note="Store these one-time recovery codes somewhere safe (e.g. your password manager). They will only be shown once."
        link=""
        to=""
      >
        <div className="mt-6 space-y-4">
          <div className="grid grid-cols-2 gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-4 font-mono text-xs font-semibold text-slate-800">
            {backupCodes.map((code) => (
              <div key={code} className="rounded-lg bg-white px-3 py-2 text-center border border-slate-200/80">
                {code}
              </div>
            ))}
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(backupCodes.join("\n"));
                setCopiedBackups(true);
                setTimeout(() => setCopiedBackups(false), 2000);
              }}
              className="flex-1 rounded-xl border border-slate-200 bg-white py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              {copiedBackups ? "Copied All" : "Copy Codes"}
            </button>
            <button
              type="button"
              onClick={downloadBackupCodes}
              className="flex-1 rounded-xl border border-slate-200 bg-white py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Download .txt
            </button>
          </div>

          <button
            type="button"
            onClick={() => router.push(`/${pendingRole || "student"}`)}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#173b9f] py-3.5 text-sm font-bold text-white shadow-lg shadow-blue-900/15 transition hover:bg-[#102d80] cursor-pointer"
          >
            Continue to Portal <Arrow />
          </button>
        </div>
      </AuthLayout>
    );
  }

  if (mfaStep === "verify") {
    return (
      <AuthLayout
        eyebrow="Two-step verification"
        title="Verify your identity."
        note="Enter the 6-digit code from your authenticator app to complete sign-in."
        link=""
        to=""
      >
        <form onSubmit={submitMfa} className="mt-6 space-y-4">
          <div>
            <label htmlFor="mfa-verify-code" className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-500">
              {useBackupCode ? "Backup Recovery Code" : "6-Digit Authenticator Code"}
            </label>
            <input
              id="mfa-verify-code"
              type="text"
              inputMode={useBackupCode ? "text" : "numeric"}
              autoComplete="one-time-code"
              maxLength={useBackupCode ? 12 : 6}
              required
              value={mfaCode}
              onChange={(e) =>
                setMfaCode(
                  useBackupCode
                    ? e.target.value.toUpperCase()
                    : e.target.value.replace(/\D/g, "").slice(0, 6)
                )
              }
              placeholder={useBackupCode ? "XXXX-XXXX" : "123456"}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-center font-mono text-lg tracking-[0.3em] text-slate-900 focus:border-[#173b9f] focus:bg-white focus:outline-none"
            />
          </div>

          {error && <p className="text-xs text-red-500">{error}</p>}

          <button
            type="submit"
            disabled={isLoading || (!useBackupCode && mfaCode.length !== 6) || (useBackupCode && mfaCode.trim().length < 6)}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#173b9f] py-3.5 text-sm font-bold text-white shadow-lg shadow-blue-900/15 transition hover:bg-[#102d80] disabled:opacity-60 cursor-pointer"
          >
            {isLoading ? "Verifying..." : "Verify & Log in"}
          </button>

          <div className="flex items-center justify-between pt-1 text-xs">
            <button
              type="button"
              onClick={resetMfa}
              className="font-medium text-slate-500 hover:text-slate-700 cursor-pointer"
            >
              ← Back to sign in
            </button>
            <button
              type="button"
              onClick={() => {
                setUseBackupCode((prev) => !prev);
                setMfaCode("");
                setError("");
              }}
              className="font-semibold text-[#173b9f] hover:underline cursor-pointer"
            >
              {useBackupCode ? "Use authenticator code" : "Use backup recovery code"}
            </button>
          </div>
        </form>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout eyebrow="Welcome back" title="Pick up where you left off." note="Accounts are provisioned by University Administration." link="" to="">
      <form onSubmit={submit} className="mt-8 space-y-4">
        <FieldRef label="Email address" type="email" placeholder="you@eduflex.edu" ref={emailRef} />
        <FieldRef
          label="Password"
          type={showPassword ? "text" : "password"}
          placeholder="••••••••"
          ref={passwordRef}
          rightElement={
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              className="absolute inset-y-0 right-0 flex items-center pr-3.5 text-slate-400 transition hover:text-slate-600 focus:outline-none"
              aria-label={showPassword ? "Hide password" : "Show password"}
            >
              {showPassword ? <EyeOffIcon /> : <EyeIcon />}
            </button>
          }
        />
        <div className="flex items-center justify-between text-sm">
          <label className="flex items-center gap-2 text-slate-500"><input type="checkbox" className="accent-[#173b9f]" />Remember me</label>
          <button type="button" className="font-semibold text-[#173b9f]">Forgot password?</button>
        </div>
        {error && <p className="text-xs text-red-500">{error}</p>}
        <button
          type="submit"
          disabled={isLoading}
          className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-[#173b9f] py-3.5 text-sm font-bold text-white shadow-lg shadow-blue-900/15 transition hover:bg-[#102d80] disabled:opacity-75 disabled:cursor-not-allowed cursor-pointer"
        >
          {isLoading ? (
            <>
              <svg className="h-4 w-4 animate-spin text-white" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3.5" />
                <path className="opacity-90" fill="currentColor" d="M4 12a8 8 0 018-8v3.5a4.5 4.5 0 00-4.5 4.5H4z" />
              </svg>
              <span>Logging in...</span>
            </>
          ) : (
            <>
              Log in <Arrow />
            </>
          )}
        </button>
      </form>
    </AuthLayout>
  );
}

export function RegisterPage() {
  const router = useRouter();
  const nameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const confirmPasswordRef = useRef<HTMLInputElement>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [passwordError, setPasswordError] = useState("");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const password = passwordRef.current?.value ?? "";
    const confirmPassword = confirmPasswordRef.current?.value ?? "";
    if (password !== confirmPassword) {
      setPasswordError("Passwords do not match.");
      return;
    }
    setPasswordError("");
    const name = nameRef.current?.value ?? "";
    const email = emailRef.current?.value ?? "";
    const res = await registerAction({ name, email, password });
    if (res.success) {
      router.push("/login");
      return;
    }
    setPasswordError(res.error || "Failed to register account. Please try again.");
  };

  return (
    <AuthLayout eyebrow="Get started" title="Start your learning journey." note="Already have an account?" link="Log in" to="/login">
      <form onSubmit={submit} className="mt-8 grid gap-4">
        <FieldRef label="Full name" placeholder="Your full name" ref={nameRef} />
        <FieldRef label="Email address" type="email" placeholder="you@eduflex.edu" ref={emailRef} />
        <FieldRef
          label="Create password"
          type={showPassword ? "text" : "password"}
          placeholder="At least 8 characters"
          ref={passwordRef}
          rightElement={
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              className="absolute inset-y-0 right-0 flex items-center pr-3.5 text-slate-400 transition hover:text-slate-600 focus:outline-none"
              aria-label={showPassword ? "Hide password" : "Show password"}
            >
              {showPassword ? <EyeOffIcon /> : <EyeIcon />}
            </button>
          }
        />
        <div className="grid gap-1">
          <FieldRef
            label="Confirm password"
            type={showConfirmPassword ? "text" : "password"}
            placeholder="Re-enter your password"
            ref={confirmPasswordRef}
            rightElement={
              <button
                type="button"
                onClick={() => setShowConfirmPassword((prev) => !prev)}
                className="absolute inset-y-0 right-0 flex items-center pr-3.5 text-slate-400 transition hover:text-slate-600 focus:outline-none"
                aria-label={showConfirmPassword ? "Hide password" : "Show password"}
              >
                {showConfirmPassword ? <EyeOffIcon /> : <EyeIcon />}
              </button>
            }
          />
          {passwordError && <p className="text-xs text-red-500">{passwordError}</p>}
        </div>
        <label className="flex items-start gap-2 text-xs leading-5 text-slate-500"><input required type="checkbox" className="mt-1 accent-[#173b9f]" />I agree to the Terms of Service and Privacy Policy.</label>
        <button className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-[#173b9f] py-3.5 text-sm font-bold text-white shadow-lg shadow-blue-900/15 transition hover:bg-[#102d80]">Create account <Arrow /></button>
      </form>
    </AuthLayout>
  );
}

const FieldRef = forwardRef<
  HTMLInputElement,
  { label: string; type?: string; placeholder: string; rightElement?: ReactNode }
>(({ label, type = "text", placeholder, rightElement }, ref) => (
  <label className="block text-sm font-semibold text-slate-700">
    {label}
    <div className="relative mt-2">
      <input
        required
        ref={ref}
        type={type}
        placeholder={placeholder}
        className={`w-full rounded-xl border border-slate-200 bg-white py-3 text-sm font-normal text-slate-700 outline-none placeholder:text-slate-400 focus:border-[#173b9f] focus:ring-2 focus:ring-blue-100 ${
          rightElement ? "pl-4 pr-11" : "px-4"
        }`}
      />
      {rightElement}
    </div>
  </label>
));
FieldRef.displayName = "FieldRef";

function AuthLayout({ eyebrow, title, note, link, to, children }: { eyebrow: string; title: string; note: string; link: string; to: string; children: React.ReactNode }) {
  return (
    <main className="min-h-screen bg-[#f7f9ff] lg:grid lg:grid-cols-[.95fr_1.05fr]">
      <section className="relative hidden overflow-hidden bg-[#173b9f] p-12 text-white lg:flex lg:flex-col">
        <div className="relative z-10">
          <Brand light />
        </div>
        <div className="relative z-10 my-auto">
          <p className="text-xs font-bold uppercase tracking-[.18em] text-blue-200">Lightweight course management</p>
          <h1 className="mt-5 max-w-md text-5xl font-semibold leading-[1.06] tracking-[-.04em]">Learning made simple, in one place.</h1>
          <p className="mt-6 max-w-sm leading-7 text-blue-100">Courses, materials, quizzes, and AI study support — fast, clear, and built for everyday university life.</p>
        </div>
        <p className="relative z-10 text-sm text-blue-200">Lightweight &middot; Secure &middot; Built for universities</p>

        {/* Subtle rotating orbital spiral accent */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-44 -right-36 h-[440px] w-[440px]"
        >
          <svg
            viewBox="0 0 400 400"
            fill="none"
            className="h-full w-full animate-[spin_42s_linear_infinite] motion-reduce:animate-none"
          >
            <circle
              cx="200"
              cy="200"
              r="176"
              stroke="rgba(147, 197, 253, 0.22)"
              strokeWidth="26"
              strokeDasharray="680 180"
              strokeLinecap="round"
            />
            <circle
              cx="200"
              cy="200"
              r="130"
              stroke="rgba(191, 219, 254, 0.28)"
              strokeWidth="2"
              strokeDasharray="10 14"
            />
            <circle cx="200" cy="24" r="6" fill="rgba(219, 234, 254, 0.65)" />
          </svg>
          <svg
            viewBox="0 0 400 400"
            fill="none"
            className="absolute inset-0 h-full w-full animate-[spin_28s_linear_infinite_reverse] motion-reduce:animate-none"
          >
            <circle
              cx="200"
              cy="200"
              r="98"
              stroke="rgba(147, 197, 253, 0.28)"
              strokeWidth="16"
              strokeDasharray="340 160"
              strokeLinecap="round"
            />
            <circle
              cx="200"
              cy="200"
              r="58"
              stroke="rgba(219, 234, 254, 0.22)"
              strokeWidth="1.5"
              strokeDasharray="6 10"
            />
          </svg>
        </div>
      </section>
      <section className="flex min-h-screen items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md">
          <div className="lg:hidden"><Brand /></div>
          <p className="mt-10 text-xs font-bold uppercase tracking-[.18em] text-[#3156bb]">{eyebrow}</p>
          <h2 className="mt-3 text-4xl font-semibold leading-tight tracking-[-.045em] text-[#102b78]">{title}</h2>
          {children}
          <p className="mt-7 text-center text-sm text-slate-500">
            {note} {link ? <Link href={to} className="font-bold text-[#173b9f] hover:underline">{link}</Link> : null}
          </p>
          <Link href="/" className="mt-8 block text-center text-sm font-semibold text-slate-500 hover:text-[#173b9f]">← Back to EduFlex</Link>
        </div>
      </section>
    </main>
  );
}
