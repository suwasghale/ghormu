"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import GuestRoute from "@/components/auth/guest-route";
import MfaChallengeForm, { type MfaChallenge } from "@/components/auth/mfa-challenge-form";
import SocialSignIn from "@/components/auth/social-sign-in";
import { AuthHeading, AuthSwitch, FormAlert, inputClass, labelClass, primaryClass } from "@/components/auth/auth-ui";
import { login } from "@/lib/api/auth/login";
import { ApiError } from "@/lib/api/client";
import { postLoginPath } from "@/lib/auth/redirect";
import { useAuthStore } from "@/store/auth-store";
import type { LoginResponse } from "@/types/auth";

export default function LoginForm() {
  const router = useRouter();
  const loginStore = useAuthStore((state) => state.login);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [challenge, setChallenge] = useState<MfaChallenge | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  function complete(session: LoginResponse["data"]) {
    loginStore(session.user);
    setPassword("");
    setChallenge(null);
    // Read at the moment of use rather than through useSearchParams, which
    // would force a Suspense boundary around the whole page.
    const next = new URLSearchParams(window.location.search).get("next");
    router.replace(postLoginPath(session.user, next));
  }

  function restart(message?: string) {
    setChallenge(null);
    setError(message ?? "");
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;
    setLoading(true);
    setError("");
    try {
      const result = await login({ email, password });
      if (result.kind === "mfa") {
        setChallenge({ ticket: result.ticket, expiresAt: Date.now() + result.expiresIn * 1000 });
        setPassword("");
      } else {
        complete(result.session);
      }
    } catch (caught) {
      if (caught instanceof ApiError && caught.data && typeof caught.data === "object") {
        const message = (caught.data as { message?: unknown }).message;
        setError(typeof message === "string" ? message : "Invalid email or password.");
      } else {
        setError("Unable to connect. Please check your connection and try again.");
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <GuestRoute>
      {challenge ? (
        <MfaChallengeForm challenge={challenge} onAuthenticated={complete} onRestart={restart} />
      ) : (
        <form onSubmit={handleSubmit} aria-busy={loading} className="space-y-6">
          <AuthHeading title="स्वागत छ">Welcome back. Sign in to your account.</AuthHeading>

          <SocialSignIn />

          <div>
            <label htmlFor="login-email" className={labelClass}>
              Email
            </label>
            <input
              id="login-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              required
              className={inputClass}
            />
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between gap-3">
              <label htmlFor="login-password" className="text-sm font-semibold text-gray-800">
                Password
              </label>
              <Link href="/forgot-password" className="text-sm font-medium text-brand hover:underline">
                Forgot password?
              </Link>
            </div>
            <div className="relative">
              <input
                id="login-password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                aria-describedby={error ? "login-error" : undefined}
                className={`${inputClass} pr-12`}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute top-1/2 right-2 flex size-9 -translate-y-1/2 items-center justify-center rounded-lg text-gray-600 hover:bg-gray-100 hover:text-gray-900 focus-visible:outline-2 focus-visible:outline-brand"
              >
                {showPassword ? <EyeOff size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}
              </button>
            </div>
          </div>

          <FormAlert id="login-error" variant="error" message={error} />

          <button
            type="submit"
            disabled={loading}
            className={primaryClass}
          >
            {loading && <Loader2 aria-hidden="true" className="size-4 animate-spin" />}
            {loading ? "Signing in..." : "Sign In"}
          </button>

          <AuthSwitch question="No account yet?" href="/register" label="Create one" />
        </form>
      )}
    </GuestRoute>
  );
}
