"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { auth } from "@/lib/api";
import { AuthHeading, AuthShell, friendlyAuthError } from "@/components/auth/auth-shell";
import { Button, IconButton } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Notice } from "@/components/ui/feedback";

export default function SignupPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await auth.signup(email, password);
      const { access_token } = await auth.login(email, password);
      localStorage.setItem("token", access_token);
      router.push("/chat");
    } catch (err: unknown) {
      setError(friendlyAuthError(err instanceof Error ? err.message : "", "Couldn't create the account. Try again."));
    } finally {
      setLoading(false);
    }
  }

  const tooShort = password.length > 0 && password.length < 6;

  return (
    <AuthShell>
      <AuthHeading title="Create your account" description="Set up access to your team's Switchboard workspace." />

      {error && <Notice tone="error" className="mb-6">{error}</Notice>}

      <form onSubmit={handleSubmit} className="flex flex-col gap-5">
        <Field label="Email address" htmlFor="email">
          <Input
            id="email"
            type="email"
            icon="mail"
            inputSize="lg"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@company.com"
            required
            autoFocus
          />
        </Field>
        <Field
          label="Password"
          htmlFor="password"
          hint="At least 6 characters."
          error={tooShort ? "Use at least 6 characters." : undefined}
        >
          {({ describedBy, invalid }) => (
            <Input
              id="password"
              type={showPassword ? "text" : "password"}
              icon="lock"
              inputSize="lg"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Choose a password"
              required
              minLength={6}
              aria-describedby={describedBy}
              aria-invalid={invalid || undefined}
              trailing={
                <IconButton
                  icon={showPassword ? "visibility_off" : "visibility"}
                  label={showPassword ? "Hide password" : "Show password"}
                  size="sm"
                  onClick={() => setShowPassword(!showPassword)}
                />
              }
            />
          )}
        </Field>

        <Button type="submit" variant="primary" size="lg" block loading={loading} className="mt-2">
          {loading ? "Creating account…" : "Create account"}
        </Button>
      </form>

      <p className="mt-8 text-[14px] text-fg-3">
        Already have an account?{" "}
        <Link href="/login" className="font-medium text-fg underline decoration-line-strong underline-offset-4 hover:decoration-fg">
          Sign in
        </Link>
      </p>
    </AuthShell>
  );
}
