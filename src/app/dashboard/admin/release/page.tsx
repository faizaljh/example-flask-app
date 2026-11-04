"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Sidebar from "@/components/Sidebar";
import DashboardBreadcrumb from "@/components/DashboardBreadcrumb";

export default function AdminReleasePage() {
  const router = useRouter();
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [webAppVersion, setWebAppVersion] = useState("1.0.2 beta");
  const [whatsNewTitle, setWhatsNewTitle] = useState("Dashboard Update");
  const [whatsNewReleaseDate, setWhatsNewReleaseDate] = useState("04 Mar 2026");
  const [whatsNewChangesText, setWhatsNewChangesText] = useState("");

  useEffect(() => {
    const initialize = async () => {
      const agentName = localStorage.getItem("agentName");
      if (!agentName) {
        router.replace("/login");
        return;
      }

      try {
        const response = await fetch("/api/auth/me", { cache: "no-store" });
        if (!response.ok) {
          router.replace("/login");
          return;
        }

        const data = await response.json();
        if (!data?.user?.isAdmin) {
          router.replace("/dashboard");
          return;
        }

        setIsAdmin(true);
        setAuthChecked(true);
        await fetchSettings();
      } catch {
        router.replace("/login");
      }
    };

    void initialize();
  }, [router]);

  const fetchSettings = async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/admin/settings");
      const data = await response.json();

      if (data.settings) {
        setWebAppVersion(data.settings.web_app_version?.value || "1.0.2 beta");
        setWhatsNewTitle(data.settings.whats_new_title?.value || "Dashboard Update");
        setWhatsNewReleaseDate(data.settings.whats_new_release_date?.value || "04 Mar 2026");

        const rawChanges = data.settings.whats_new_changes?.value || "";
        try {
          const parsed = JSON.parse(rawChanges);
          if (Array.isArray(parsed)) {
            const lines = parsed.map((item) => String(item).trim()).filter(Boolean);
            setWhatsNewChangesText(lines.join("\n"));
          } else {
            setWhatsNewChangesText(rawChanges);
          }
        } catch {
          setWhatsNewChangesText(rawChanges);
        }
      }
    } catch (error) {
      console.error("Error fetching release settings:", error);
    }
    setLoading(false);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveSuccess(false);
    setSaveError(null);

    try {
      const response = await fetch("/api/admin/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          settings: {
            web_app_version: {
              value: webAppVersion,
              description: "Current web app version shown in dashboard",
            },
            whats_new_title: {
              value: whatsNewTitle,
              description: "What's New modal title",
            },
            whats_new_release_date: {
              value: whatsNewReleaseDate,
              description: "What's New release date label",
            },
            whats_new_changes: {
              value: JSON.stringify(
                whatsNewChangesText
                  .split("\n")
                  .map((line) => line.trim())
                  .filter(Boolean)
              ),
              description: "What's New items as JSON array",
            },
          },
        }),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => null);
        const errorMessage = errorData?.details || errorData?.error || "Failed to save release settings";
        throw new Error(errorMessage);
      }

      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (error) {
      console.error("Error saving release settings:", error);
      setSaveError(error instanceof Error ? error.message : "Failed to save release settings.");
    } finally {
      setSaving(false);
    }
  };

  if (!authChecked || loading) {
    return (
      <div className="min-h-screen bg-zinc-50 text-[15px] text-zinc-900">
        <div className="flex min-h-screen items-center justify-center">
          <div className="text-center">
            <div className="mb-4 inline-block h-8 w-8 animate-spin rounded-full border-4 border-zinc-300 border-t-zinc-900"></div>
            <p className="text-sm text-zinc-600">Loading...</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-50 text-[15px] text-zinc-900">
      <div className="flex min-h-screen">
        <Sidebar agentName={null} isAdmin={isAdmin} />

        <div className="min-w-0 flex-1 px-6 py-10 md:px-10">
          <DashboardBreadcrumb />
          <header className="mb-8">
            <p className="text-xs uppercase tracking-[0.4em] text-zinc-500">Admin Release</p>
            <h1 className="mt-2 text-3xl font-semibold">Web Release Settings</h1>
            <p className="mt-2 text-sm text-zinc-600">
              Configure current web version and What&apos;s New popup content.
            </p>
          </header>

          <div className="rounded-2xl border border-zinc-200 bg-white p-6">
            <form onSubmit={handleSave} className="space-y-6">
              <div>
                <label htmlFor="webAppVersion" className="block text-sm font-semibold text-zinc-700">
                  Web App Version
                </label>
                <p className="mt-1 text-xs text-zinc-500">
                  Version label shown in sidebar and What&apos;s New popup.
                </p>
                <input
                  id="webAppVersion"
                  type="text"
                  value={webAppVersion}
                  onChange={(e) => setWebAppVersion(e.target.value)}
                  className="mt-2 w-full rounded-xl border border-zinc-200 px-4 py-3 text-sm focus:border-zinc-400 focus:outline-none"
                  placeholder="1.0.2 beta"
                />
              </div>

              <div>
                <label htmlFor="whatsNewTitle" className="block text-sm font-semibold text-zinc-700">
                  What&apos;s New Title
                </label>
                <input
                  id="whatsNewTitle"
                  type="text"
                  value={whatsNewTitle}
                  onChange={(e) => setWhatsNewTitle(e.target.value)}
                  className="mt-2 w-full rounded-xl border border-zinc-200 px-4 py-3 text-sm focus:border-zinc-400 focus:outline-none"
                  placeholder="Dashboard Update"
                />
              </div>

              <div>
                <label htmlFor="whatsNewReleaseDate" className="block text-sm font-semibold text-zinc-700">
                  What&apos;s New Release Date
                </label>
                <input
                  id="whatsNewReleaseDate"
                  type="text"
                  value={whatsNewReleaseDate}
                  onChange={(e) => setWhatsNewReleaseDate(e.target.value)}
                  className="mt-2 w-full rounded-xl border border-zinc-200 px-4 py-3 text-sm focus:border-zinc-400 focus:outline-none"
                  placeholder="04 Mar 2026"
                />
              </div>

              <div>
                <label htmlFor="whatsNewChanges" className="block text-sm font-semibold text-zinc-700">
                  What&apos;s New Items (one line per item)
                </label>
                <p className="mt-1 text-xs text-zinc-500">
                  Each line will appear as a bullet in the popup.
                </p>
                <textarea
                  id="whatsNewChanges"
                  value={whatsNewChangesText}
                  onChange={(e) => setWhatsNewChangesText(e.target.value)}
                  rows={6}
                  className="mt-2 w-full rounded-xl border border-zinc-200 px-4 py-3 text-sm focus:border-zinc-400 focus:outline-none"
                  placeholder={"Added feature A\nImproved filter B\nFixed issue C"}
                />
              </div>

              {saveSuccess && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
                  Release settings saved successfully!
                </div>
              )}

              {saveError && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                  {saveError}
                </div>
              )}

              <div className="flex gap-3">
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-zinc-900 px-6 py-3 text-sm font-semibold text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {saving ? "Saving..." : "Save Release Settings"}
                </button>
                <button
                  type="button"
                  onClick={() => router.push("/dashboard/admin")}
                  className="rounded-xl border border-zinc-200 bg-white px-6 py-3 text-sm font-semibold text-zinc-700 transition hover:bg-zinc-100"
                >
                  Back
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
