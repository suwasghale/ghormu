import type { Metadata } from "next";

import { AuthShell } from "@/components/auth/auth-shell";

import LoginForm from "./login-form";

// A sign-in page is not something to find through a search engine, and it
// should not appear in search results.
export const metadata: Metadata = {
  title: "Sign in",
  robots: { index: false, follow: true },
};

export default function LoginPage() {
  return (
    <AuthShell>
      <LoginForm />
    </AuthShell>
  );
}
