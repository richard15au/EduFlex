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
  const [openFaq, setOpenFaq] = useState<number | null>(null);

  const faqs = [
    {
      q: "What are the best course management tools for higher education?",
      a: "EduFlex provides modern, lightning-fast, lightweight course management with automated grading, rubric assessments, and role-based access for students, instructors, and university administrators."
    },
    {
      q: "How does EduFlex compare to traditional LMS platforms like Canvas or Moodle?",
      a: "Unlike legacy platforms with heavy bloat, EduFlex is lightning-fast and lightweight, delivering sub-second page loads, automated quiz scoring, and cryptographic homework submission receipts (#EDF-2026)."
    },
    {
      q: "Can university administrators manage course enrollments and user permissions?",
      a: "Yes. EduFlex provides institutional role-based access control (RBAC) with strict email conventions, automated registration approval queues, course catalog administration, and real-time academic grade tracking."
    }
  ];

  return (
    <div className="min-h-screen bg-[#f8f9fe] text-[#193e9f]">
      <header className="mx-auto flex h-20 max-w-[1080px] items-center justify-between px-7">
        <Brand />
        <nav className="hidden items-center gap-10 text-sm font-medium text-slate-500 md:flex">
          <a href="#features" className="hover:text-[#173b9f] transition-colors">Features</a>
          <a href="#faq" className="hover:text-[#173b9f] transition-colors">FAQ</a>
          <a href="#about" className="hover:text-[#173b9f] transition-colors">About EduFlex</a>
        </nav>
        <div className="flex items-center gap-4 text-sm font-semibold">
          <Link href="/login" className="rounded-xl bg-[#203f9f] px-5 py-2.5 text-white shadow-md shadow-blue-900/20 hover:bg-[#102d80] transition-colors">Log in to Portal</Link>
        </div>
      </header>

      <main className="mx-auto flex max-w-[1080px] flex-col items-center px-7 pt-20 pb-32 text-center">

        <p className="flex items-center gap-2 text-[11px] font-bold tracking-[.16em] text-[#5771bd] uppercase">
          <span className="h-px w-6 bg-[#5771bd]" />
          MODERN HIGHER EDUCATION LMS
          <span className="h-px w-6 bg-[#5771bd]" />
        </p>

        <h1 className="mt-6 text-[clamp(2.5rem,5vw,3.8rem)] font-bold leading-[1.08] tracking-[-.04em] text-[#102b78] max-w-[840px]">
          The best course management tools, <br className="hidden sm:inline" />
          <span className="text-[#3675ea]">built for modern universities.</span>
        </h1>

        <p className="mt-6 max-w-[580px] text-base leading-7 text-slate-600">
          A lightning-fast, lightweight learning management platform for students, instructors, and administrators. Zero-latency course authoring, automated grading, and cryptographic submission integrity.
        </p>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Link href="/login" className="rounded-xl bg-[#203f9f] px-8 py-3.5 text-sm font-bold text-white shadow-lg shadow-blue-900/20 hover:bg-[#102d80] transition-all">Access University Portal &rarr;</Link>
        </div>

        {/* Feature Grid */}
        <section id="features" className="mt-24 grid grid-cols-1 md:grid-cols-3 gap-6 text-left w-full">
          <div className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm hover:shadow-md transition">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#173b9f] flex items-center justify-center font-bold mb-4">🎓</div>
            <h2 className="text-lg font-bold text-[#102b78]">For Students</h2>
            <p className="mt-2 text-sm text-slate-500 leading-relaxed">
              Personalized dashboard, question palette navigation on timed quizzes, and instant receipt verification (#EDF-2026) on all assessments.
            </p>
          </div>

          <div className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm hover:shadow-md transition">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#173b9f] flex items-center justify-center font-bold mb-4">📚</div>
            <h2 className="text-lg font-bold text-[#102b78]">For Instructors</h2>
            <p className="mt-2 text-sm text-slate-500 leading-relaxed">
              Interactive rubric grading, weekly module syllabus authoring, learning material PDF uploads, and real-time student submission tracking.
            </p>
          </div>

          <div className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm hover:shadow-md transition">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#173b9f] flex items-center justify-center font-bold mb-4">🏛️</div>
            <h2 className="text-lg font-bold text-[#102b78]">For Administrators</h2>
            <p className="mt-2 text-sm text-slate-500 leading-relaxed">
              Role-based user management with institutional email enforcement, registration approval queues, course catalog controls, and audit logs.
            </p>
          </div>
        </section>

        {/* FAQ Section */}
        <section id="faq" className="mt-24 max-w-[720px] w-full text-left">
          <h2 className="text-2xl font-bold text-[#102b78] text-center mb-8">Frequently Asked Questions</h2>
          <div className="space-y-3">
            {faqs.map((faq, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={idx} className="bg-white rounded-xl border border-slate-100 overflow-hidden shadow-sm">
                  <button
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="w-full px-5 py-4 text-left font-semibold text-sm text-[#102b78] flex items-center justify-between hover:bg-slate-50 transition"
                  >
                    <span>{faq.q}</span>
                    <span className="text-slate-400 font-bold ml-2">{isOpen ? "−" : "+"}</span>
                  </button>
                  {isOpen && (
                    <div className="px-5 pb-4 text-xs leading-relaxed text-slate-500 border-t border-slate-50 pt-3">
                      {faq.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </main>

      <footer id="about" className="border-t border-slate-200/80 bg-white py-10 text-center text-xs text-slate-500">
        <p className="font-semibold text-slate-700">EduFlex Learning Management System</p>
        <p className="mt-1">Engineered for high-performance higher education course administration.</p>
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
    registerUser({ name, email, password, role: "student" });
    router.push("/login");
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
        <Brand light />
        <div className="my-auto">
          <p className="text-xs font-bold uppercase tracking-[.18em] text-blue-200">EduFlex learning portal</p>
          <h1 className="mt-5 max-w-md text-5xl font-semibold leading-[1.05] tracking-[-.05em]">The whole learning day, in one place.</h1>
          <p className="mt-6 max-w-sm leading-7 text-blue-100">Plan, teach, connect, and celebrate every step of progress.</p>
        </div>
        <p className="text-sm text-blue-200">Simple and smart system</p>
        <span className="absolute -bottom-40 -right-32 h-96 w-96 rounded-full border-[50px] border-blue-400/30" />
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
