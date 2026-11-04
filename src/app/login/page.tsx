"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { clearAuthToken, getAuthToken, setAuthToken } from "@/lib/client-auth";

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    const checkAuth = async () => {
      const token = getAuthToken();
      if (!token) {
        setChecking(false);
        return;
      }

      try {
        const response = await fetch("/api/auth/me", { cache: "no-store" });
        if (response.ok) {
          router.replace("/dashboard");
          return;
        }

        clearAuthToken();
      } catch {
        // ignore and show login form
      }

      setChecking(false);
    };

    void checkAuth();
  }, [router]);

  const handleLogin = async () => {
    if (!username.trim() || !password) {
      setLoginError("Username and password are required.");
      return;
    }

    setLoginError(null);
    setLoading(true);

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: username.trim(),
          password,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        setLoginError(data?.error ?? "Login failed.");
        return;
      }

      if (typeof data?.token !== "string" || !data.token.trim()) {
        setLoginError("Token tidak valid dari server.");
        return;
      }

      setAuthToken(data.token);

      if (data.agent?.name) {
        localStorage.setItem("agentName", data.agent.name);
        localStorage.setItem("username", data.username ?? username.trim());
        localStorage.setItem("isAdmin", String(Boolean(data.isAdmin)));
        router.push("/dashboard");
      }
    } finally {
      setLoading(false);
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      handleLogin();
    }
  };

  if (checking) {
    return null;
  }

  return (
    <div className="min-h-screen bg-zinc-50 px-4 py-10 text-zinc-900 md:px-6">
      <div className="mx-auto flex min-h-[calc(100vh-5rem)] w-full max-w-5xl items-center">
        <div className="grid w-full overflow-hidden rounded-3xl border border-zinc-200 bg-white md:grid-cols-2">
          <div className="hidden border-r border-zinc-200 bg-zinc-100 p-10 md:block">
            <p className="text-xs uppercase tracking-[0.4em] text-zinc-500">Ticket Ops</p>
            <h1 className="mt-4 text-3xl font-semibold leading-tight">Support Desk Dashboard</h1>
            <p className="mt-4 text-sm leading-relaxed text-zinc-600">
              Keep track of ticket flow, assign agents, and update statuses in real time — all in one place.
            </p>
          </div>

          <div className="p-6 sm:p-10">
            <p className="text-xs uppercase tracking-[0.4em] text-zinc-500">Sign in</p>
            <h2 className="mt-3 text-2xl font-semibold">Welcome back</h2>
            <p className="mt-2 text-sm text-zinc-600">Log in to continue to the ticket dashboard.</p>

            <div className="mt-8 space-y-5">
              <div>
                <label htmlFor="username" className="mb-2 block text-sm font-medium text-zinc-700">
                  Username
                </label>
                <input
                  id="username"
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  onKeyDown={handleKeyPress}
                  placeholder="Enter your username"
                  className="w-full rounded-xl border border-zinc-300 bg-white px-4 py-3 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900 focus:ring-offset-2"
                  autoComplete="username"
                />
              </div>

              <div>
                <label htmlFor="password" className="mb-2 block text-sm font-medium text-zinc-700">
                  Password
                </label>
                <input
                  id="password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  onKeyDown={handleKeyPress}
                  placeholder="Enter your password"
                  className="w-full rounded-xl border border-zinc-300 bg-white px-4 py-3 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900 focus:ring-offset-2"
                  autoComplete="current-password"
                />
              </div>

              {loginError && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">
                  {loginError}
                </div>
              )}

              <button
                onClick={handleLogin}
                disabled={loading}
                className="w-full rounded-xl bg-zinc-900 px-6 py-3 text-sm font-semibold text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {loading ? "Signing in..." : "Sign in"}
              </button>
            </div>

            <p className="mt-8 text-xs text-zinc-500">Internal tool for day-to-day ticket handling.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
