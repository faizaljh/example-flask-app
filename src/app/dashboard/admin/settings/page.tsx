"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Sidebar from "@/components/Sidebar";
import DashboardBreadcrumb from "@/components/DashboardBreadcrumb";

export default function AdminSettingsPage() {
  const router = useRouter();
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [reloadingBot, setReloadingBot] = useState(false);
  const [reloadSuccess, setReloadSuccess] = useState<string | null>(null);
  const [reloadError, setReloadError] = useState<string | null>(null);

  const [discordBotToken, setDiscordBotToken] = useState("");
  const [discordChannelId, setDiscordChannelId] = useState("");
  const [discordWebhookUrl, setDiscordWebhookUrl] = useState("");
  const [departmentChannels, setDepartmentChannels] = useState("");
  const [departmentWebhooks, setDepartmentWebhooks] = useState("");
  const [assignAlgorithm, setAssignAlgorithm] = useState("least_loaded");
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [maintenanceMessage, setMaintenanceMessage] = useState(
    "System is currently under maintenance. Some features may be unstable."
  );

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
        setDiscordBotToken(data.settings.discord_bot_token?.value || "");
        setDiscordChannelId(data.settings.discord_channel_id?.value || "");
        setDiscordWebhookUrl(data.settings.discord_webhook_url?.value || "");
        setDepartmentChannels(data.settings.department_channels?.value || "");
        setDepartmentWebhooks(data.settings.department_webhooks?.value || "");
        setAssignAlgorithm(data.settings.assign_algorithm?.value || "least_loaded");
        setMaintenanceMode(data.settings.maintenance_mode?.value === "true");
        setMaintenanceMessage(
          data.settings.maintenance_message?.value ||
            "System is currently under maintenance. Some features may be unstable."
        );
      }
    } catch (error) {
      console.error("Error fetching settings:", error);
    }
    setLoading(false);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveSuccess(false);
    setSaveError(null);

    const changedBy = localStorage.getItem("agentName") || "Unknown";

    try {
      const response = await fetch("/api/admin/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          changedBy,
          settings: {
            discord_bot_token: {
              value: discordBotToken,
              description: "Discord Bot Token for notification system",
            },
            discord_channel_id: {
              value: discordChannelId,
              description: "Discord Channel ID for ticket notifications",
            },
            discord_webhook_url: {
              value: discordWebhookUrl,
              description: "Discord Webhook URL for sending messages",
            },
            department_webhooks: {
              value: departmentWebhooks,
              description: "JSON map department to webhook URL",
            },
            department_channels: {
              value: departmentChannels,
              description: "JSON map department to Discord channel ID",
            },
            assign_algorithm: {
              value: assignAlgorithm,
              description: "Ticket assignment algorithm (least_loaded, round_robin, random, manual)",
            },
            maintenance_mode: {
              value: maintenanceMode ? "true" : "false",
              description: "Enable global maintenance warning banner",
            },
            maintenance_message: {
              value: maintenanceMessage,
              description: "Maintenance warning message shown to all users",
            },
          },
        }),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => null);
        const errorMessage = errorData?.details || errorData?.error || "Failed to save settings";
        throw new Error(errorMessage);
      }

      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (error) {
      console.error("Error saving settings:", error);
      setSaveError(error instanceof Error ? error.message : "Failed to save settings. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const handleReloadBot = async () => {
    setReloadingBot(true);
    setReloadSuccess(null);
    setReloadError(null);

    try {
      const response = await fetch("/api/admin/discord/reload", {
        method: "POST",
      });

      const data = await response.json().catch(() => null);

      if (!response.ok || !data?.success) {
        const message = data?.error || data?.message || "Failed to reload Discord bot.";
        throw new Error(message);
      }

      setReloadSuccess(data?.message ?? "Discord bot reloaded successfully.");
    } catch (error) {
      console.error("Error reloading Discord bot:", error);
      setReloadError(error instanceof Error ? error.message : "Failed to reload Discord bot.");
    } finally {
      setReloadingBot(false);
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
            <p className="text-xs uppercase tracking-[0.4em] text-zinc-500">Admin Settings</p>
            <h1 className="mt-2 text-3xl font-semibold">System Settings</h1>
            <p className="mt-2 text-sm text-zinc-600">
              Configure Discord integration and ticket assignment settings.
            </p>
          </header>

          <div className="rounded-2xl border border-zinc-200 bg-white p-6">
            <form onSubmit={handleSave} className="space-y-6">
              <div>
                <p className="text-xs uppercase tracking-[0.3em] text-zinc-500 mb-4">Assignment Algorithm</p>
                <label htmlFor="assignAlgorithm" className="block text-sm font-semibold text-zinc-700">
                  Ticket Assignment Algorithm
                </label>
                <p className="mt-1 text-xs text-zinc-500">
                  Choose how incoming tickets are assigned to agents
                </p>
                <select
                  id="assignAlgorithm"
                  value={assignAlgorithm}
                  onChange={(e) => setAssignAlgorithm(e.target.value)}
                  className="mt-2 w-full rounded-xl border border-zinc-200 px-4 py-3 text-sm focus:border-zinc-400 focus:outline-none"
                >
                  <option value="least_loaded">Least Loaded — Assign to agent with fewest active tickets</option>
                  <option value="round_robin">Round Robin — Rotate through agents in order</option>
                  <option value="random">Random — Randomly pick an active agent</option>
                  <option value="manual">Manual — Don&apos;t auto-assign, agents take tickets manually</option>
                </select>
              </div>

              <hr className="border-zinc-200" />

              <p className="text-xs uppercase tracking-[0.3em] text-zinc-500">Maintenance Mode</p>

              <label className="flex items-center gap-3 rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-3 text-sm text-zinc-700">
                <input
                  type="checkbox"
                  checked={maintenanceMode}
                  onChange={(e) => setMaintenanceMode(e.target.checked)}
                />
                Enable maintenance warning for all users (without blocking access)
              </label>

              <div>
                <label htmlFor="maintenanceMessage" className="block text-sm font-semibold text-zinc-700">
                  Maintenance Message
                </label>
                <p className="mt-1 text-xs text-zinc-500">
                  This message appears globally while maintenance mode is enabled.
                </p>
                <textarea
                  id="maintenanceMessage"
                  value={maintenanceMessage}
                  onChange={(e) => setMaintenanceMessage(e.target.value)}
                  rows={3}
                  className="mt-2 w-full rounded-xl border border-zinc-200 px-4 py-3 text-sm focus:border-zinc-400 focus:outline-none"
                  placeholder="System is currently under maintenance. Some features may be unstable."
                />
              </div>

              <hr className="border-zinc-200" />

              <p className="text-xs uppercase tracking-[0.3em] text-zinc-500">Discord Integration</p>

              <div>
                <label htmlFor="botToken" className="block text-sm font-semibold text-zinc-700">
                  Discord Bot Token
                </label>
                <p className="mt-1 text-xs text-zinc-500">
                  Bot token used for Discord API authentication
                </p>
                <input
                  id="botToken"
                  type="text"
                  value={discordBotToken}
                  onChange={(e) => setDiscordBotToken(e.target.value)}
                  className="mt-2 w-full rounded-xl border border-zinc-200 px-4 py-3 text-sm focus:border-zinc-400 focus:outline-none"
                  placeholder="MTQ3MzI0MTM4ODgyNDAwMjU4MQ.G8cD2U..."
                />
              </div>

              <div>
                <label htmlFor="channelId" className="block text-sm font-semibold text-zinc-700">
                  Discord Channel ID
                </label>
                <p className="mt-1 text-xs text-zinc-500">
                  Channel where ticket notifications will be sent
                </p>
                <input
                  id="channelId"
                  type="text"
                  value={discordChannelId}
                  onChange={(e) => setDiscordChannelId(e.target.value)}
                  className="mt-2 w-full rounded-xl border border-zinc-200 px-4 py-3 text-sm focus:border-zinc-400 focus:outline-none"
                  placeholder="1415152850660622358"
                />
              </div>

              <div>
                <label htmlFor="webhookUrl" className="block text-sm font-semibold text-zinc-700">
                  Discord Webhook URL
                </label>
                <p className="mt-1 text-xs text-zinc-500">
                  Webhook URL for sending messages to Discord
                </p>
                <input
                  id="webhookUrl"
                  type="text"
                  value={discordWebhookUrl}
                  onChange={(e) => setDiscordWebhookUrl(e.target.value)}
                  className="mt-2 w-full rounded-xl border border-zinc-200 px-4 py-3 text-sm focus:border-zinc-400 focus:outline-none"
                  placeholder="https://discord.com/api/webhooks/..."
                />
              </div>

              <div>
                <label htmlFor="departmentChannels" className="block text-sm font-semibold text-zinc-700">
                  Department Channels (JSON)
                </label>
                <p className="mt-1 text-xs text-zinc-500">
                  Mapping tujuan transfer tiket ke Discord channel ID bot. Contoh: {`{"Billing":"1234567890","Technical":"2345678901"}`}
                </p>
                <textarea
                  id="departmentChannels"
                  value={departmentChannels}
                  onChange={(e) => setDepartmentChannels(e.target.value)}
                  rows={4}
                  className="mt-2 w-full rounded-xl border border-zinc-200 px-4 py-3 text-sm focus:border-zinc-400 focus:outline-none"
                  placeholder='{"Billing":"1234567890","Technical":"2345678901"}'
                />
              </div>

              <div>
                <label htmlFor="departmentWebhooks" className="block text-sm font-semibold text-zinc-700">
                  Department Webhooks (JSON)
                </label>
                <p className="mt-1 text-xs text-zinc-500">
                  Mapping tujuan transfer tiket ke webhook URL. Contoh: {`{"Billing":"https://...","Technical":"https://..."}`}
                </p>
                <textarea
                  id="departmentWebhooks"
                  value={departmentWebhooks}
                  onChange={(e) => setDepartmentWebhooks(e.target.value)}
                  rows={4}
                  className="mt-2 w-full rounded-xl border border-zinc-200 px-4 py-3 text-sm focus:border-zinc-400 focus:outline-none"
                  placeholder='{"Billing":"https://discord.com/api/webhooks/...","Technical":"https://discord.com/api/webhooks/..."}'
                />
              </div>

              {saveSuccess && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
                  Settings saved successfully!
                </div>
              )}

              {saveError && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                  {saveError}
                </div>
              )}

              {reloadSuccess && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
                  {reloadSuccess}
                </div>
              )}

              {reloadError && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                  {reloadError}
                </div>
              )}

              <div className="flex gap-3">
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-zinc-900 px-6 py-3 text-sm font-semibold text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {saving ? "Saving..." : "Save Settings"}
                </button>
                <button
                  type="button"
                  disabled={reloadingBot}
                  onClick={handleReloadBot}
                  className="rounded-xl border border-zinc-200 bg-white px-6 py-3 text-sm font-semibold text-zinc-700 transition hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {reloadingBot ? "Reloading..." : "Reload Discord Bot"}
                </button>
                <button
                  type="button"
                  onClick={() => router.push("/dashboard/admin")}
                  className="rounded-xl border border-zinc-200 bg-white px-6 py-3 text-sm font-semibold text-zinc-700 transition hover:bg-zinc-100"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>

          <div className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
            <p className="font-semibold">Note:</p>
            <ul className="mt-2 ml-4 list-disc space-y-1 text-xs">
              <li>Changes will take effect immediately for new tickets</li>
              <li>Make sure to test the configuration after saving</li>
              <li>Keep your bot token and webhook URL secure</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
