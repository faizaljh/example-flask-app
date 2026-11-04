"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Sidebar from "@/components/Sidebar";
import DashboardBreadcrumb from "@/components/DashboardBreadcrumb";
import { toast } from "react-toastify";

type AssignAlgorithm = "least_loaded" | "round_robin" | "random" | "manual";

type AssignmentAlgorithmLogEntry = {
  id: string;
  previousAlgorithm: AssignAlgorithm;
  newAlgorithm: AssignAlgorithm;
  changedBy: string;
  changedAt: string;
};

type PendingAssignmentApproval = {
  id: string;
  previousAlgorithm: AssignAlgorithm;
  newAlgorithm: AssignAlgorithm;
  requestedBy: string;
  requestedAt: string;
  requiredAgents: string[];
  approvedAgents: string[];
  rejectedAgents: string[];
};

type AlgorithmCooldown = {
  isActive: boolean;
  expiresAt: string | null;
  remainingMs: number;
};

const ALGORITHM_OPTIONS: { value: AssignAlgorithm; label: string; description: string }[] = [
  {
    value: "least_loaded",
    label: "Least Loaded",
    description: "Assign to the active agent with the fewest active tickets.",
  },
  {
    value: "round_robin",
    label: "Round Robin",
    description: "Assign in sequence across active agents.",
  },
  {
    value: "random",
    label: "Random",
    description: "Assign randomly to one of the active agents.",
  },
  {
    value: "manual",
    label: "Manual",
    description: "Disable auto-assignment; agents take tickets manually.",
  },
];

export default function AlgorithmPreferencesPage() {
  const router = useRouter();
  const [hydrated, setHydrated] = useState(false);
  const [agentName, setAgentName] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);

  const [isOnline, setIsOnline] = useState<boolean | null>(null);
  const [statusUpdating, setStatusUpdating] = useState(false);

  const [algorithm, setAlgorithm] = useState<AssignAlgorithm>("least_loaded");
  const [logs, setLogs] = useState<AssignmentAlgorithmLogEntry[]>([]);
  const [pendingApproval, setPendingApproval] = useState<PendingAssignmentApproval | null>(null);
  const [cooldown, setCooldown] = useState<AlgorithmCooldown>({
    isActive: false,
    expiresAt: null,
    remainingMs: 0,
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!cooldown.isActive || !cooldown.expiresAt) {
      return;
    }

    const interval = window.setInterval(() => {
      const remainingMs = new Date(cooldown.expiresAt || "").getTime() - Date.now();
      if (remainingMs <= 0) {
        setCooldown({
          isActive: false,
          expiresAt: cooldown.expiresAt,
          remainingMs: 0,
        });
        window.clearInterval(interval);
        return;
      }

      setCooldown((current) => ({
        ...current,
        remainingMs,
      }));
    }, 1000);

    return () => window.clearInterval(interval);
  }, [cooldown.expiresAt, cooldown.isActive]);

  useEffect(() => {
    setHydrated(true);
    setAgentName(localStorage.getItem("agentName"));
  }, []);

  useEffect(() => {
    if (!hydrated) {
      return;
    }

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
      })
      .catch(() => undefined);

    fetch("/api/settings/assignment")
      .then((response) => response.json())
      .then((data) => {
        if (typeof data?.algorithm === "string") {
          const found = ALGORITHM_OPTIONS.find((item) => item.value === data.algorithm);
          if (found) {
            setAlgorithm(found.value);
          }
        }

        if (Array.isArray(data?.logs)) {
          setLogs(
            data.logs.filter(
              (item: AssignmentAlgorithmLogEntry) =>
                item &&
                typeof item.id === "string" &&
                typeof item.changedBy === "string" &&
                typeof item.changedAt === "string"
            )
          );
        }

        if (data?.pendingApproval?.id) {
          setPendingApproval(data.pendingApproval);
        } else {
          setPendingApproval(null);
        }

        if (data?.cooldown && typeof data.cooldown === "object") {
          setCooldown({
            isActive: Boolean(data.cooldown.isActive),
            expiresAt:
              typeof data.cooldown.expiresAt === "string" ? data.cooldown.expiresAt : null,
            remainingMs:
              typeof data.cooldown.remainingMs === "number" ? data.cooldown.remainingMs : 0,
          });
        }
      })
      .catch(() => undefined)
      .finally(() => setLoading(false));
  }, [agentName, hydrated, router]);

  const formatRemaining = (remainingMs: number) => {
    const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;

    if (hours > 0) {
      return `${hours}h ${minutes}m ${seconds}s`;
    }

    if (minutes > 0) {
      return `${minutes}m ${seconds}s`;
    }

    return `${seconds}s`;
  };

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

  const saveAlgorithm = async () => {
    setSaving(true);

    try {
      const response = await fetch("/api/settings/assignment", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ algorithm, changedBy: agentName || "Unknown" }),
      });

      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.error || "Failed to save assignment algorithm.");
      }

      const data = await response.json().catch(() => null);
      if (Array.isArray(data?.logs)) {
        setLogs(
          data.logs.filter(
            (item: AssignmentAlgorithmLogEntry) =>
              item &&
              typeof item.id === "string" &&
              typeof item.changedBy === "string" &&
              typeof item.changedAt === "string"
          )
        );
      }

      if (data?.pendingApproval?.id) {
        setPendingApproval(data.pendingApproval);
      } else {
        setPendingApproval(null);
      }

      if (data?.cooldown && typeof data.cooldown === "object") {
        setCooldown({
          isActive: Boolean(data.cooldown.isActive),
          expiresAt:
            typeof data.cooldown.expiresAt === "string" ? data.cooldown.expiresAt : null,
          remainingMs:
            typeof data.cooldown.remainingMs === "number" ? data.cooldown.remainingMs : 0,
        });
      }

      if (data?.mode === "pending") {
        toast.info("Approval request sent. Waiting for online agents to vote (agree/disagree).");
      } else {
        toast.success("Assignment algorithm saved successfully.");
      }
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Failed to save assignment algorithm."
      );
    } finally {
      setSaving(false);
    }
  };

  const cancelPendingRequest = async () => {
    if (!pendingApproval?.id) {
      return;
    }

    setSaving(true);
    try {
      const response = await fetch("/api/settings/assignment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ approvalId: pendingApproval.id, action: "cancel" }),
      });

      const data = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(data?.error || "Failed to cancel algorithm change request.");
      }

      setPendingApproval(null);
      toast.info("Algorithm change request has been canceled.");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Failed to cancel algorithm change request."
      );
    } finally {
      setSaving(false);
    }
  };

  const canCancelPending =
    Boolean(pendingApproval) &&
    Boolean(agentName) &&
    (pendingApproval?.requestedBy === agentName || isAdmin);

  if (!hydrated || !agentName) {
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
              <h1 className="mt-2 text-3xl font-semibold">Assignment Algorithm</h1>
              <p className="mt-2 text-sm text-zinc-600">
                This setting applies globally to all agents for auto-assignment of new tickets.
              </p>
            </div>
          </header>

          <section className="rounded-2xl border border-zinc-200 bg-white p-6">
            <p className="text-xs uppercase tracking-[0.3em] text-zinc-500">Auto Assignment</p>
            <h2 className="mt-2 text-xl font-semibold">Select Algorithm</h2>

            {loading ? (
              <p className="mt-4 text-sm text-zinc-600">Loading...</p>
            ) : (
              <div className="mt-5 space-y-3">
                <label htmlFor="assignAlgorithm" className="block text-sm font-semibold text-zinc-700">
                  Ticket Assignment Algorithm
                </label>
                <select
                  id="assignAlgorithm"
                  value={algorithm}
                  onChange={(event) => setAlgorithm(event.target.value as AssignAlgorithm)}
                  className="w-full rounded-xl border border-zinc-200 px-4 py-3 text-sm focus:border-zinc-400 focus:outline-none"
                >
                  {ALGORITHM_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>

                <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 text-sm text-zinc-700">
                  {
                    ALGORITHM_OPTIONS.find((option) => option.value === algorithm)?.description ??
                    "Select an assignment algorithm."
                  }
                </div>

                <button
                  onClick={saveAlgorithm}
                  disabled={saving || cooldown.isActive}
                  className="rounded-xl bg-zinc-900 px-5 py-2 text-sm font-semibold text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {saving ? "Saving..." : "Save Algorithm"}
                </button>

                {cooldown.isActive ? (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
                    Cooldown is active. You can switch algorithm again in {formatRemaining(cooldown.remainingMs)}.
                  </div>
                ) : null}

                {pendingApproval ? (
                  <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 text-sm text-zinc-700">
                    <p>
                      Pending request by <span className="font-semibold">{pendingApproval.requestedBy}</span>:
                      <span className="font-semibold"> {pendingApproval.previousAlgorithm}</span> →
                      <span className="font-semibold"> {pendingApproval.newAlgorithm}</span>
                    </p>
                    <p className="mt-2 text-xs text-zinc-500">
                      Votes: Agree {pendingApproval.approvedAgents.length} • Disagree {pendingApproval.rejectedAgents.length}
                    </p>
                    {canCancelPending ? (
                      <button
                        onClick={cancelPendingRequest}
                        disabled={saving}
                        className="mt-3 rounded-xl border border-zinc-300 bg-white px-4 py-2 text-xs font-semibold uppercase tracking-[0.12em] text-zinc-700 transition hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {saving ? "Processing..." : "Cancel Pending Request"}
                      </button>
                    ) : null}
                  </div>
                ) : null}

                <div className="mt-3 rounded-xl border border-zinc-200 bg-zinc-50 p-4">
                  <p className="text-xs uppercase tracking-[0.2em] text-zinc-500">Change Log</p>
                  {logs.length === 0 ? (
                    <p className="mt-2 text-sm text-zinc-600">No algorithm changes yet.</p>
                  ) : (
                    <div className="mt-2 space-y-2">
                      {logs.slice(0, 10).map((item) => (
                        <div key={item.id} className="rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-700">
                          <p>
                            <span className="font-semibold">{item.changedBy}</span> changed
                            <span className="font-semibold"> {item.previousAlgorithm}</span> →
                            <span className="font-semibold"> {item.newAlgorithm}</span>
                          </p>
                          <p className="mt-1 text-xs text-zinc-500">
                            {new Date(item.changedAt).toLocaleString("id-ID", {
                              day: "2-digit",
                              month: "short",
                              year: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                              second: "2-digit",
                            })}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
