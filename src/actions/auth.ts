"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { randomBytes, createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { hashPassword, verifyPassword } from "@/lib/password";
import { emitTelemetryLog } from "@/src/lib/telemetry";
import {
  buildOtpAuthUri,
  consumeBackupCode,
  decryptTotpSecret,
  encryptTotpSecret,
  generateBackupCodes,
  generateTotpQrDataUrl,
  generateTotpSecret,
  hashBackupCode,
  verifyTotpCode,
} from "@/lib/totp";
import type { User, UserRole as PrismaUserRole } from "@prisma/client";

export type AuthRole = "student" | "instructor" | "admin";

export interface AuthUser {
  id: string;
  externalId: string | null;
  name: string;
  email: string;
  role: AuthRole;
  status: string;
  avatarUrl?: string | null;
  program?: string | null;
  department?: string | null;
}

export interface AuthResponse {
  success: boolean;
  role?: AuthRole;
  user?: AuthUser;
  error?: string;
  mfaRequired?: boolean;
  mfaMode?: "enroll" | "verify";
  challengeToken?: string;
  qrDataUrl?: string;
  manualSecret?: string;
  backupCodes?: string[];
}

const SESSION_COOKIE_NAME = "eduflex_session_token";
const SESSION_DURATION_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const MFA_CHALLENGE_DURATION_MS = 10 * 60 * 1000; // 10 minutes
const MAX_FAILED_LOGIN_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15 minutes

async function isAccountLockoutEnabled(): Promise<boolean> {
  try {
    const settings = await prisma.systemSetting.findUnique({
      where: { id: "default" },
      select: { loginSecurity: true },
    });
    return settings ? settings.loginSecurity : true;
  } catch {
    return true;
  }
}

function getRemainingLockoutMessage(lockedUntil: Date | null): string | null {
  if (!lockedUntil || lockedUntil <= new Date()) return null;
  const mins = Math.max(1, Math.ceil((lockedUntil.getTime() - Date.now()) / 60_000));
  return `Account temporarily locked due to too many failed attempts. Please try again in ${mins} minute${mins === 1 ? "" : "s"}.`;
}

async function recordFailedAttempt(user: User, lockoutEnabled: boolean): Promise<string | null> {
  if (!lockoutEnabled) return null;
  const nextAttempts = (user.failedLoginAttempts ?? 0) + 1;
  const shouldLock = nextAttempts >= MAX_FAILED_LOGIN_ATTEMPTS;
  const lockedUntil = shouldLock ? new Date(Date.now() + LOCKOUT_DURATION_MS) : null;

  await prisma.user.update({
    where: { id: user.id },
    data: {
      failedLoginAttempts: shouldLock ? 0 : nextAttempts,
      lockedUntil,
    },
  });

  if (shouldLock) {
    return "Account temporarily locked for 15 minutes after 5 failed attempts.";
  }
  return null;
}

const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  maxAge: 7 * 24 * 60 * 60, // 7 days in seconds
};

function hashToken(rawToken: string): string {
  return createHash("sha256").update(rawToken).digest("hex");
}

function normalizeRole(role: PrismaUserRole): AuthRole {
  switch (role) {
    case "STUDENT":
      return "student";
    case "INSTRUCTOR":
      return "instructor";
    case "ADMIN":
      return "admin";
    default:
      return "student";
  }
}

async function establishSessionForUser(user: User): Promise<AuthResponse> {
  const rawToken = randomBytes(32).toString("hex");
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_DURATION_MS);

  await prisma.session.create({
    data: {
      userId: user.id,
      tokenHash,
      expiresAt,
    },
  });

  await prisma.user.update({
    where: { id: user.id },
    data: {
      lastActiveAt: new Date(),
      failedLoginAttempts: 0,
      lockedUntil: null,
    },
  });

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, rawToken, cookieOptions);

  const role = normalizeRole(user.role);

  return {
    success: true,
    role,
    user: {
      id: user.id,
      externalId: user.externalId,
      name: user.name,
      email: user.email,
      role,
      status: user.status,
      avatarUrl: user.avatarUrl,
      program: user.program,
      department: user.department,
    },
  };
}

/**
 * Server Action: Authenticate user against Neon DB and initiate mandatory TOTP MFA challenge.
 */
export async function loginAction(
  credentials: { email: string; password: string }
): Promise<AuthResponse> {
  let email = credentials.email?.trim().toLowerCase();
  const password = credentials.password;

  if (!email || !password) {
    return { success: false, error: "Please enter your email and password." };
  }

  try {
    let user = await prisma.user.findUnique({
      where: { email },
    });

    if (!user) {
      let aliasEmail = email;

      // Domain & ID alias normalization fallback for legacy domains
      if (aliasEmail.endsWith("@eduflex.edu") || aliasEmail.endsWith("@eduflex.en-rich.me") || aliasEmail.endsWith("@richacademy.richv.win")) {
        const userPart = aliasEmail.split("@")[0];
        if (userPart === "2003988" || userPart === "20030988" || userPart === "richard") {
          aliasEmail = "20030988@eduflex.richv.win";
        } else {
          aliasEmail = `${userPart}@eduflex.richv.win`;
        }
      }
      // Short name aliases on authoritative domain
      if (aliasEmail === "richard@eduflex.richv.win" || aliasEmail === "2003988@eduflex.richv.win") {
        aliasEmail = "20030988@eduflex.richv.win";
      } else if (aliasEmail === "yusuf@eduflex.richv.win") {
        aliasEmail = "20027782@eduflex.richv.win";
      } else if (aliasEmail === "sadia@eduflex.richv.win") {
        aliasEmail = "20035294@eduflex.richv.win";
      } else if (aliasEmail === "anita@eduflex.richv.win") {
        aliasEmail = "anita.humagain@eduflex.richv.win";
      } else if (aliasEmail === "rojit@eduflex.richv.win" || aliasEmail === "rojit.munankarmi@eduflex.richv.win") {
        aliasEmail = "a.rojit.munankarmi@eduflex.richv.win";
      }

      if (aliasEmail !== email) {
        user = await prisma.user.findUnique({
          where: { email: aliasEmail },
        });
      }
    }

    if (!user) {
      return { success: false, error: "Invalid email or password." };
    }

    if (user.status !== "ACTIVE") {
      return {
        success: false,
        error: "Your account is pending administrator approval.",
      };
    }

    const lockoutEnabled = await isAccountLockoutEnabled();
    if (lockoutEnabled) {
      const lockMsg = getRemainingLockoutMessage(user.lockedUntil);
      if (lockMsg) {
        void emitTelemetryLog("warn", "auth.lockout.blocked", {
          role: normalizeRole(user.role),
          stage: "password",
        });
        return { success: false, error: lockMsg };
      }
    }

    if (!user.passwordHash) {
      return { success: false, error: "Invalid email or password." };
    }

    const isMatch = verifyPassword(password, user.passwordHash);
    if (!isMatch) {
      const lockedMsg = await recordFailedAttempt(user, lockoutEnabled);
      void emitTelemetryLog("warn", "auth.login.failed", {
        role: normalizeRole(user.role),
        locked: Boolean(lockedMsg),
      });
      return { success: false, error: lockedMsg || "Invalid email or password." };
    }

    // Mandatory MFA: issue a short-lived challenge instead of an active session cookie
    await prisma.mfaChallenge.deleteMany({
      where: { userId: user.id, expiresAt: { lte: new Date() } },
    });

    const rawChallenge = randomBytes(32).toString("hex");
    const challengeHash = hashToken(rawChallenge);
    const challengeExpiresAt = new Date(Date.now() + MFA_CHALLENGE_DURATION_MS);

    if (user.totpEnabled && user.totpSecretEnc) {
      await prisma.mfaChallenge.create({
        data: {
          tokenHash: challengeHash,
          userId: user.id,
          purpose: "VERIFY",
          expiresAt: challengeExpiresAt,
        },
      });

      return {
        success: false,
        mfaRequired: true,
        mfaMode: "verify",
        challengeToken: rawChallenge,
      };
    }

    // First-time MFA enrollment: generate fresh TOTP secret + QR code
    const freshSecret = generateTotpSecret();
    const pendingSecretEnc = encryptTotpSecret(freshSecret);
    const otpAuthUri = buildOtpAuthUri(user.email, freshSecret, "EduFlex");
    const qrDataUrl = await generateTotpQrDataUrl(otpAuthUri);

    await prisma.mfaChallenge.create({
      data: {
        tokenHash: challengeHash,
        userId: user.id,
        purpose: "ENROLL",
        pendingSecretEnc,
        expiresAt: challengeExpiresAt,
      },
    });

    return {
      success: false,
      mfaRequired: true,
      mfaMode: "enroll",
      challengeToken: rawChallenge,
      qrDataUrl,
      manualSecret: freshSecret,
    };
  } catch (error) {
    console.error("[loginAction error]:", error);
    return { success: false, error: "An unexpected error occurred during sign-in." };
  }
}

/**
 * Server Action: Complete first-time TOTP MFA enrollment, save encrypted secret + backup codes, and establish session.
 */
export async function completeMfaEnrollmentAction(input: {
  challengeToken: string;
  code: string;
}): Promise<AuthResponse> {
  try {
    const rawChallenge = input.challengeToken?.trim();
    const code = input.code?.trim();
    if (!rawChallenge || !code) {
      return { success: false, error: "Enter the 6-digit code from your authenticator app." };
    }

    const challenge = await prisma.mfaChallenge.findUnique({
      where: { tokenHash: hashToken(rawChallenge) },
      include: { user: true },
    });

    if (!challenge || challenge.purpose !== "ENROLL" || !challenge.pendingSecretEnc) {
      return { success: false, error: "MFA setup session expired. Please sign in again." };
    }
    if (challenge.expiresAt <= new Date()) {
      await prisma.mfaChallenge.delete({ where: { id: challenge.id } }).catch(() => {});
      return { success: false, error: "MFA setup session expired. Please sign in again." };
    }

    const secret = decryptTotpSecret(challenge.pendingSecretEnc);
    if (!verifyTotpCode(secret, code)) {
      return { success: false, error: "Invalid 6-digit code. Check your authenticator app and try again." };
    }

    const backupCodes = generateBackupCodes(8);
    const hashedBackups = backupCodes.map(hashBackupCode);

    const updatedUser = await prisma.user.update({
      where: { id: challenge.userId },
      data: {
        totpEnabled: true,
        totpSecretEnc: challenge.pendingSecretEnc,
        mfaBackupCodesJson: hashedBackups,
      },
    });

    await prisma.mfaChallenge.delete({ where: { id: challenge.id } }).catch(() => {});

    const sessionRes = await establishSessionForUser(updatedUser);
    void emitTelemetryLog("info", "auth.mfa.enrolled", {
      role: normalizeRole(updatedUser.role),
    });
    return {
      ...sessionRes,
      backupCodes,
    };
  } catch (error) {
    console.error("[completeMfaEnrollmentAction error]:", error);
    return { success: false, error: "Unable to complete authenticator setup. Please try again." };
  }
}

/**
 * Server Action: Verify a TOTP 6-digit code or one-time backup recovery code and establish session.
 */
export async function verifyMfaLoginAction(input: {
  challengeToken: string;
  code: string;
  useBackupCode?: boolean;
}): Promise<AuthResponse> {
  try {
    const rawChallenge = input.challengeToken?.trim();
    const code = input.code?.trim();
    if (!rawChallenge || !code) {
      return { success: false, error: "Please enter your verification code." };
    }

    const challenge = await prisma.mfaChallenge.findUnique({
      where: { tokenHash: hashToken(rawChallenge) },
      include: { user: true },
    });

    if (!challenge || challenge.purpose !== "VERIFY") {
      return { success: false, error: "Verification session expired. Please sign in again." };
    }
    if (challenge.expiresAt <= new Date()) {
      await prisma.mfaChallenge.delete({ where: { id: challenge.id } }).catch(() => {});
      return { success: false, error: "Verification session expired. Please sign in again." };
    }

    const user = challenge.user;
    const lockoutEnabled = await isAccountLockoutEnabled();
    if (lockoutEnabled) {
      const lockMsg = getRemainingLockoutMessage(user.lockedUntil);
      if (lockMsg) {
        void emitTelemetryLog("warn", "auth.lockout.blocked", {
          role: normalizeRole(user.role),
          stage: "mfa",
        });
        return { success: false, error: lockMsg };
      }
    }

    if (!user.totpEnabled || !user.totpSecretEnc) {
      return { success: false, error: "MFA is not configured for this account. Please sign in again." };
    }

    const method = input.useBackupCode ? "backup_code" : "totp";
    if (input.useBackupCode) {
      const { matched, remainingHashes } = consumeBackupCode(user.mfaBackupCodesJson, code);
      if (!matched) {
        const lockedMsg = await recordFailedAttempt(user, lockoutEnabled);
        void emitTelemetryLog("warn", "auth.mfa.failed", {
          role: normalizeRole(user.role),
          method,
          locked: Boolean(lockedMsg),
        });
        return { success: false, error: lockedMsg || "Invalid or already used backup recovery code." };
      }
      await prisma.user.update({
        where: { id: user.id },
        data: { mfaBackupCodesJson: remainingHashes },
      });
    } else {
      const secret = decryptTotpSecret(user.totpSecretEnc);
      if (!verifyTotpCode(secret, code)) {
        const lockedMsg = await recordFailedAttempt(user, lockoutEnabled);
        void emitTelemetryLog("warn", "auth.mfa.failed", {
          role: normalizeRole(user.role),
          method,
          locked: Boolean(lockedMsg),
        });
        return { success: false, error: lockedMsg || "Invalid 6-digit authenticator code. Please try again." };
      }
    }

    await prisma.mfaChallenge.delete({ where: { id: challenge.id } }).catch(() => {});
    void emitTelemetryLog("info", "auth.mfa.verified", {
      role: normalizeRole(user.role),
      method,
    });
    return establishSessionForUser(user);
  } catch (error) {
    console.error("[verifyMfaLoginAction error]:", error);
    return { success: false, error: "Unable to verify code right now. Please try again." };
  }
}

/**
 * Server Action: Register new student account and establish session.
 */
export async function registerAction(data: {
  name: string;
  email: string;
  password: string;
}): Promise<AuthResponse> {
  const name = data.name?.trim();
  const email = data.email?.trim().toLowerCase();
  const password = data.password;

  if (!name || !email || !password) {
    return { success: false, error: "Please fill in all required fields." };
  }

  if (password.length < 6) {
    return { success: false, error: "Password must be at least 6 characters long." };
  }

  try {
    const existing = await prisma.user.findUnique({
      where: { email },
    });

    if (existing) {
      return { success: false, error: "An account with this email already exists." };
    }

    const passwordHash = hashPassword(password);

    // Self-registration creates a STUDENT account with ACTIVE status
    const user = await prisma.user.create({
      data: {
        name,
        email,
        passwordHash,
        role: "STUDENT",
        status: "ACTIVE",
      },
    });

    const rawToken = randomBytes(32).toString("hex");
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(Date.now() + SESSION_DURATION_MS);

    await prisma.session.create({
      data: {
        userId: user.id,
        tokenHash,
        expiresAt,
      },
    });

    const cookieStore = await cookies();
    cookieStore.set(SESSION_COOKIE_NAME, rawToken, cookieOptions);

    return {
      success: true,
      role: "student",
      user: {
        id: user.id,
        externalId: user.externalId,
        name: user.name,
        email: user.email,
        role: "student",
        status: user.status,
      },
    };
  } catch (error) {
    console.error("[registerAction error]:", error);
    return { success: false, error: "Failed to register account. Please try again." };
  }
}

/**
 * Server Action: Revoke current session in Neon DB and clear session cookie.
 */
export async function logoutAction(): Promise<{ success: boolean }> {
  try {
    const cookieStore = await cookies();
    const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;

    if (rawToken) {
      const tokenHash = hashToken(rawToken);
      await prisma.session.deleteMany({
        where: { tokenHash },
      });
    }

    cookieStore.delete(SESSION_COOKIE_NAME);
  } catch (error) {
    console.error("[logoutAction error]:", error);
  }

  return { success: true };
}

/**
 * Server Helper: Retrieve authenticated user and session directly inside Server Components / Actions.
 * Returns null if unauthenticated, expired, or inactive.
 */
export async function getServerSession(): Promise<{
  user: AuthUser;
  session: { id: string; expiresAt: Date };
} | null> {
  try {
    const cookieStore = await cookies();
    const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;

    if (!rawToken) {
      return null;
    }

    const tokenHash = hashToken(rawToken);
    const now = new Date();

    const session = await prisma.session.findUnique({
      where: { tokenHash },
      include: {
        user: true,
      },
    });

    if (!session || session.revokedAt || session.expiresAt <= now) {
      return null;
    }

    if (session.user.status !== "ACTIVE") {
      return null;
    }

    const role = normalizeRole(session.user.role);

    return {
      user: {
        id: session.user.id,
        externalId: session.user.externalId,
        name: session.user.name,
        email: session.user.email,
        role,
        status: session.user.status,
        avatarUrl: session.user.avatarUrl,
        program: session.user.program,
        department: session.user.department,
      },
      session: {
        id: session.id,
        expiresAt: session.expiresAt,
      },
    };
  } catch (error) {
    console.error("[getServerSession error]:", error);
    return null;
  }
}

/**
 * Server Helper: Enforces role-based route access in Server Components.
 * Redirects unauthorized visitors to /login or their authorized role portal.
 */
export async function requireRole(allowedRoles: AuthRole[]) {
  const session = await getServerSession();

  if (!session) {
    redirect("/login");
  }

  if (!allowedRoles.includes(session.user.role)) {
    redirect(`/${session.user.role}`);
  }

  return session;
}
