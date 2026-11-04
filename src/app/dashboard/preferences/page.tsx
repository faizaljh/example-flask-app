"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Sidebar from "@/components/Sidebar";
import DashboardBreadcrumb from "@/components/DashboardBreadcrumb";
import { useTheme } from "next-themes";

export default function PreferencesPage() {
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const [agentName] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    return localStorage.getItem("agentName");
  });
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);

  const [soundEnabled, setSoundEnabled] = useState(() => {
    if (typeof window === "undefined") return true;
    const savedSoundEnabled = localStorage.getItem("soundEnabled");
    return savedSoundEnabled !== "false";
  });
  const [soundVolume, setSoundVolume] = useState(() => {
    if (typeof window === "undefined") return 50;
    return parseInt(localStorage.getItem("soundVolume") ?? "50");
  });
  const darkMode = resolvedTheme === "dark";
  const [assignmentSoundEnabled, setAssignmentSoundEnabled] = useState(() => {
    if (typeof window === "undefined") return true;
    return localStorage.getItem("assignmentSoundEnabled") !== "false";
  });
  const [shiftStartSoundEnabled, setShiftStartSoundEnabled] = useState(() => {
    if (typeof window === "undefined") return true;
    return localStorage.getItem("shiftStartSoundEnabled") !== "false";
  });
  const [breakReminderSoundEnabled, setBreakReminderSoundEnabled] = useState(() => {
    if (typeof window === "undefined") return true;
    return localStorage.getItem("breakReminderSoundEnabled") !== "false";
  });
  const [answeredNoteModalEnabled, setAnsweredNoteModalEnabled] = useState(() => {
    if (typeof window === "undefined") return true;
    return localStorage.getItem("answeredNoteModalEnabled") !== "false";
  });
  const [customNotificationSoundName, setCustomNotificationSoundName] = useState(() => {
    if (typeof window === "undefined") return "";
    return localStorage.getItem("customNotificationSoundName") ?? "";
  });
  const [testingSound, setTestingSound] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean | null>(null);
  const [statusUpdating, setStatusUpdating] = useState(false);
  const [reactionEmoji, setReactionEmoji] = useState("✅");
  const [savingEmoji, setSavingEmoji] = useState(false);
  const [emojiSaved, setEmojiSaved] = useState<string | null>(null);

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

    fetch(`/api/agents?name=${encodeURIComponent(agentName)}`)
      .then((response) => response.json())
      .then((data) => {
        if (typeof data?.agent?.isActive === "boolean") {
          setIsOnline(data.agent.isActive);
        }
        if (typeof data?.agent?.reactionEmoji === "string" && data.agent.reactionEmoji.trim()) {
          setReactionEmoji(data.agent.reactionEmoji);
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

  const handleSoundToggle = (enabled: boolean) => {
    setSoundEnabled(enabled);
    localStorage.setItem("soundEnabled", String(enabled));
  };

  const handleVolumeChange = (volume: number) => {
    setSoundVolume(volume);
    localStorage.setItem("soundVolume", String(volume));
  };

  const handleDarkModeToggle = (nextDarkMode: boolean) => {
    setTheme(nextDarkMode ? "dark" : "light");
  };

  const handleAssignmentSoundToggle = (enabled: boolean) => {
    setAssignmentSoundEnabled(enabled);
    localStorage.setItem("assignmentSoundEnabled", String(enabled));
  };

  const handleShiftStartSoundToggle = (enabled: boolean) => {
    setShiftStartSoundEnabled(enabled);
    localStorage.setItem("shiftStartSoundEnabled", String(enabled));
  };

  const handleBreakReminderToggle = (enabled: boolean) => {
    setBreakReminderSoundEnabled(enabled);
    localStorage.setItem("breakReminderSoundEnabled", String(enabled));
  };

  const handleAnsweredNoteModalToggle = (enabled: boolean) => {
    setAnsweredNoteModalEnabled(enabled);
    localStorage.setItem("answeredNoteModalEnabled", String(enabled));
  };

  const handleCustomSoundUpload = (file: File | null) => {
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      if (!result) return;
      localStorage.setItem("customNotificationSound", result);
      localStorage.setItem("customNotificationSoundName", file.name);
      setCustomNotificationSoundName(file.name);
    };
    reader.readAsDataURL(file);
  };

  const clearCustomNotificationSound = () => {
    localStorage.removeItem("customNotificationSound");
    localStorage.removeItem("customNotificationSoundName");
    setCustomNotificationSoundName("");
  };

  const playTestSound = () => {
    setTestingSound(true);
    const customSound = localStorage.getItem("customNotificationSound");
    const audio = new Audio(customSound || "/notification.mp3");
    audio.volume = soundVolume / 100;
    audio.play().catch(() => {
      alert("Failed to play sound.");
    });
    setTimeout(() => setTestingSound(false), 1000);
  };

  const saveReactionEmoji = async () => {
    if (!agentName) return;

    setSavingEmoji(true);
    setEmojiSaved(null);
    try {
      const response = await fetch("/api/agents", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: agentName,
          reactionEmoji,
        }),
      });

      if (!response.ok) {
        throw new Error("Failed to save reaction emoji");
      }

      setEmojiSaved("Emoji reaction saved.");
      setTimeout(() => setEmojiSaved(null), 2500);
    } catch {
      setEmojiSaved("Failed to save emoji reaction.");
      setTimeout(() => setEmojiSaved(null), 2500);
    } finally {
      setSavingEmoji(false);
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
              <h1 className="mt-2 text-3xl font-semibold">Notification Preferences</h1>
              <p className="mt-2 text-sm text-zinc-600">Customize your sound and alert settings.</p>
            </div>
          </header>

          <section className="rounded-2xl border border-zinc-200 bg-white p-6">
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div>
                <p className="text-xs uppercase tracking-[0.3em] text-zinc-500">Notifications</p>
                <h2 className="mt-2 text-xl font-semibold">Sound Settings</h2>
              </div>
            </div>

            <div className="mt-5 space-y-4">
              <div className="grid gap-3 md:grid-cols-2">
                <div className="flex items-center justify-between rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-3">
                  <div>
                    <p className="text-sm font-semibold text-zinc-900">Dark Mode</p>
                    <p className="text-xs text-zinc-600">Use dark appearance</p>
                  </div>
                  <button
                    onClick={() => handleDarkModeToggle(!darkMode)}
                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                      darkMode ? "bg-emerald-500" : "bg-zinc-300"
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                        darkMode ? "translate-x-6" : "translate-x-1"
                      }`}
                    />
                  </button>
                </div>

                <div className="flex items-center justify-between rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-3">
                  <div>
                    <p className="text-sm font-semibold text-zinc-900">Sound Notifications</p>
                    <p className="text-xs text-zinc-600">Master on/off</p>
                  </div>
                  <button
                    onClick={() => handleSoundToggle(!soundEnabled)}
                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                      soundEnabled ? "bg-emerald-500" : "bg-zinc-300"
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                        soundEnabled ? "translate-x-6" : "translate-x-1"
                      }`}
                    />
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4">
                <p className="text-sm font-semibold text-zinc-900">Sound Events</p>
                <div className="mt-3 space-y-2">
                  <div className="flex items-center justify-between rounded-lg bg-white px-3 py-2">
                    <span className="text-sm text-zinc-700">Ticket Assignment</span>
                    <button
                      onClick={() => handleAssignmentSoundToggle(!assignmentSoundEnabled)}
                      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                        assignmentSoundEnabled ? "bg-emerald-500" : "bg-zinc-300"
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                          assignmentSoundEnabled ? "translate-x-6" : "translate-x-1"
                        }`}
                      />
                    </button>
                  </div>
                  <div className="flex items-center justify-between rounded-lg bg-white px-3 py-2">
                    <span className="text-sm text-zinc-700">Shift Start</span>
                    <button
                      onClick={() => handleShiftStartSoundToggle(!shiftStartSoundEnabled)}
                      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                        shiftStartSoundEnabled ? "bg-emerald-500" : "bg-zinc-300"
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                          shiftStartSoundEnabled ? "translate-x-6" : "translate-x-1"
                        }`}
                      />
                    </button>
                  </div>
                  <div className="flex items-center justify-between rounded-lg bg-white px-3 py-2">
                    <span className="text-sm text-zinc-700">Break Reminder</span>
                    <button
                      onClick={() => handleBreakReminderToggle(!breakReminderSoundEnabled)}
                      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                        breakReminderSoundEnabled ? "bg-emerald-500" : "bg-zinc-300"
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                          breakReminderSoundEnabled ? "translate-x-6" : "translate-x-1"
                        }`}
                      />
                    </button>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-semibold text-zinc-900">Volume</p>
                  <span className="text-sm font-semibold text-zinc-900">{soundVolume}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={soundVolume}
                  onChange={(e) => handleVolumeChange(parseInt(e.target.value))}
                  disabled={!soundEnabled}
                  className="mt-2 w-full accent-emerald-500 disabled:opacity-50"
                />

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <input
                    type="file"
                    accept="audio/*"
                    onChange={(event) => handleCustomSoundUpload(event.target.files?.[0] ?? null)}
                    className="rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-700"
                  />
                  <button
                    onClick={playTestSound}
                    disabled={!soundEnabled || testingSound}
                    className="rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-semibold text-zinc-700 transition hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {testingSound ? "Playing..." : "Test Sound"}
                  </button>
                  {customNotificationSoundName ? (
                    <button
                      onClick={clearCustomNotificationSound}
                      className="rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-semibold text-zinc-700 transition hover:bg-zinc-100"
                    >
                      Remove
                    </button>
                  ) : null}
                </div>
                <p className="mt-2 text-xs text-zinc-500">
                  {customNotificationSoundName
                    ? `Current file: ${customNotificationSoundName}`
                    : "Using default notification sound."}
                </p>
              </div>

              <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4">
                <p className="text-sm font-semibold text-zinc-900">Ticket Note Modal</p>
                <div className="mt-3 flex items-center justify-between rounded-lg bg-white px-3 py-2">
                  <div>
                    <span className="text-sm text-zinc-700">Show note modal when moving ticket to Answered</span>
                    <p className="text-xs text-zinc-500">Applies to All Tickets and Kanban</p>
                  </div>
                  <button
                    onClick={() => handleAnsweredNoteModalToggle(!answeredNoteModalEnabled)}
                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                      answeredNoteModalEnabled ? "bg-emerald-500" : "bg-zinc-300"
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                        answeredNoteModalEnabled ? "translate-x-6" : "translate-x-1"
                      }`}
                    />
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4">
                <p className="text-sm font-semibold text-zinc-900">Discord Auto Reaction</p>
                <div className="mt-3 flex items-center gap-2">
                  <input
                    value={reactionEmoji}
                    onChange={(e) => setReactionEmoji(e.target.value)}
                    placeholder="✅"
                    className="w-20 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-zinc-400 focus:outline-none"
                  />
                  <button
                    onClick={saveReactionEmoji}
                    disabled={savingEmoji}
                    className="rounded-xl border border-zinc-200 bg-white px-4 py-2 text-sm font-semibold text-zinc-700 transition hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {savingEmoji ? "Saving..." : "Save"}
                  </button>
                </div>
                {emojiSaved ? <p className="mt-2 text-xs text-zinc-600">{emojiSaved}</p> : null}
              </div>

              <p className="text-xs text-zinc-500">
                Custom sound files are saved per browser/device (localStorage).
              </p>
            </div>
          </section>

        </div>
      </div>
    </div>
  );
}
