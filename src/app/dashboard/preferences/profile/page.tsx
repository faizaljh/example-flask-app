"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Sidebar from "@/components/Sidebar";
import DashboardBreadcrumb from "@/components/DashboardBreadcrumb";

export default function ProfilePreferencesPage() {
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  const [agentName] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    return localStorage.getItem("agentName");
  });
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);

  const [username, setUsername] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [changingPassword, setChangingPassword] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState<string | null>(null);

  const [isOnline, setIsOnline] = useState<boolean | null>(null);
  const [statusUpdating, setStatusUpdating] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!agentName) {
      router.replace("/login");
      return;
    }

    fetch("/api/auth/me", { cache: "no-store" })
      .then((response) => {
        if (!response.ok) return null;
        return response.json();
      })
      .then((data) => {
        setIsAdmin(Boolean(data?.user?.isAdmin));
      })
      .catch(() => setIsAdmin(false));

    setUsername(localStorage.getItem("username") ?? "");

    fetch(`/api/agents?name=${encodeURIComponent(agentName)}`)
      .then((response) => response.json())
      .then((data) => {
        if (typeof data?.agent?.isActive === "boolean") {
          setIsOnline(data.agent.isActive);
        }
      })
      .catch(() => undefined);
  }, [agentName, router]);

  const updateStatus = async (nextStatus: boolean) => {
    if (!agentName) return;

    setStatusUpdating(true);
    try {
      const response = await fetch("/api/agents", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: agentName, isActive: nextStatus }),
      });

      if (response.ok) {
        setIsOnline(nextStatus);
      }
    } finally {
      setStatusUpdating(false);
    }
  };

  const changePassword = async () => {
    if (!username.trim() || !currentPassword || !newPassword || !confirmPassword) {
      setPasswordMessage("All password fields are required.");
      return;
    }

    if (newPassword.length < 6) {
      setPasswordMessage("New password must be at least 6 characters.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordMessage("New password confirmation does not match.");
      return;
    }

    setChangingPassword(true);
    setPasswordMessage(null);
    try {
      const response = await fetch("/api/users/change-password", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: username.trim(),
          currentPassword,
          newPassword,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        setPasswordMessage(data?.error ?? "Failed to change password.");
        return;
      }

      setPasswordMessage("Password updated successfully.");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch {
      setPasswordMessage("Failed to change password.");
    } finally {
      setChangingPassword(false);
    }
  };

  if (!mounted || !agentName) {
    return null;
  }

  return (
    <div className="min-h-screen bg-zinc-50 text-[15px] text-zinc-900">
      <div className="flex min-h-screen">
        <Sidebar
          agentName={agentName}
          isAdmin={isAdmin}
          isOnline={isOnline}
          statusUpdating={statusUpdating}
          onUpdateStatus={updateStatus}
          showStatusCard
        />

        <div className="min-w-0 flex-1 px-6 py-10 md:px-10">
          <DashboardBreadcrumb />
          <header className="mb-8 flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
            <div>
              <p className="text-xs uppercase tracking-[0.4em] text-zinc-500">Settings</p>
              <h1 className="mt-2 text-3xl font-semibold">Profile</h1>
              <p className="mt-2 text-sm text-zinc-600">Manage your account and password.</p>
            </div>
          </header>

          <section className="rounded-2xl border border-zinc-200 bg-white p-6">
            <p className="text-xs uppercase tracking-[0.3em] text-zinc-500">Account</p>
            <h2 className="mt-2 text-xl font-semibold">Basic Info</h2>

            <div className="mt-5 grid gap-3 md:grid-cols-2">
              <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-3">
                <p className="text-xs uppercase tracking-[0.2em] text-zinc-500">Agent Name</p>
                <p className="mt-2 text-sm font-semibold text-zinc-900">{agentName}</p>
              </div>
              <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-3">
                <p className="text-xs uppercase tracking-[0.2em] text-zinc-500">Username</p>
                <p className="mt-2 text-sm font-semibold text-zinc-900">{username || "-"}</p>
              </div>
            </div>
          </section>

          <section className="mt-6 rounded-2xl border border-zinc-200 bg-white p-6">
            <div>
              <p className="text-xs uppercase tracking-[0.3em] text-zinc-500">Security</p>
              <h2 className="mt-2 text-xl font-semibold">Change Password</h2>
            </div>

            <div className="mt-5 grid gap-3 md:grid-cols-2">
              <input
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                placeholder="Username"
                className="rounded-xl border border-zinc-200 bg-white px-4 py-3 text-sm text-zinc-900 placeholder:text-zinc-500 focus:border-zinc-400 focus:outline-none"
              />
              <input
                type="password"
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
                placeholder="Current password"
                className="rounded-xl border border-zinc-200 bg-white px-4 py-3 text-sm text-zinc-900 placeholder:text-zinc-500 focus:border-zinc-400 focus:outline-none"
              />
              <input
                type="password"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                placeholder="New password"
                className="rounded-xl border border-zinc-200 bg-white px-4 py-3 text-sm text-zinc-900 placeholder:text-zinc-500 focus:border-zinc-400 focus:outline-none"
              />
              <input
                type="password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                placeholder="Confirm new password"
                className="rounded-xl border border-zinc-200 bg-white px-4 py-3 text-sm text-zinc-900 placeholder:text-zinc-500 focus:border-zinc-400 focus:outline-none"
              />
            </div>

            {passwordMessage ? <p className="mt-3 text-sm text-zinc-600">{passwordMessage}</p> : null}

            <button
              onClick={changePassword}
              disabled={changingPassword}
              className="mt-4 rounded-xl bg-zinc-900 px-5 py-2 text-sm font-semibold text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {changingPassword ? "Updating..." : "Update Password"}
            </button>
          </section>
        </div>
      </div>
    </div>
  );
}
