"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Sidebar from "@/components/Sidebar";
import DashboardBreadcrumb from "@/components/DashboardBreadcrumb";

type AgentOption = {
  id: string;
  name: string;
};

type ReportTicket = {
  id: string;
  subject: string;
  answeredAt: string | null;
  resolutionNote: string | null;
  answeredByAgent: {
    id: string;
    name: string;
  } | null;
};

type ReportResponse = {
  filters: {
    from: string;
    to: string;
    agentId: string | null;
  };
  tickets: ReportTicket[];
  agentOptions: AgentOption[];
};

const toWibDateKey = (date: Date) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);

export default function ReportsPage() {
  const router = useRouter();
  const [authChecked, setAuthChecked] = useState(false);
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [agentName, setAgentName] = useState<string | null>(null);
  const [currentAgentId, setCurrentAgentId] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState<boolean | null>(null);
  const [statusUpdating, setStatusUpdating] = useState(false);

  const [fromDate, setFromDate] = useState(() => toWibDateKey(new Date()));
  const [toDate, setToDate] = useState(() => toWibDateKey(new Date()));
  const [agentId, setAgentId] = useState<string>("ALL");
  const [agentOptions, setAgentOptions] = useState<AgentOption[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tickets, setTickets] = useState<ReportTicket[]>([]);
  const [copyStatus, setCopyStatus] = useState<string | null>(null);

  const fetchReport = async (from: string, to: string, selectedAgentId: string) => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ from, to });
      if (selectedAgentId !== "ALL") {
        params.set("agentId", selectedAgentId);
      }

      const response = await fetch(`/api/reports/cases?${params.toString()}`, {
        cache: "no-store",
      });

      const data = (await response.json()) as ReportResponse & { error?: string };
      if (!response.ok) {
        setError(data?.error ?? "Failed to load report.");
        return;
      }

      setTickets(data.tickets ?? []);
      setAgentOptions(data.agentOptions ?? []);
    } catch {
      setError("Failed to load report.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const initialize = async () => {
      const storedName = localStorage.getItem("agentName");
      if (!storedName) {
        router.replace("/login");
        return;
      }

      setAgentName(storedName);
      let resolvedAgentId: string | null = null;

      try {
        const authResponse = await fetch("/api/auth/me", { cache: "no-store" });
        if (!authResponse.ok) {
          router.replace("/login");
          return;
        }

        const authData = await authResponse.json();
        resolvedAgentId = typeof authData?.user?.agent?.id === "string" ? authData.user.agent.id : null;
        setIsAdmin(Boolean(authData?.user?.isAdmin));
        setCurrentAgentId(resolvedAgentId);
        setAgentId(resolvedAgentId ?? "ALL");
      } catch {
        setIsAdmin(false);
        setCurrentAgentId(null);
        setAgentId("ALL");
      }

      fetch(`/api/agents?name=${encodeURIComponent(storedName)}`)
        .then((response) => response.json())
        .then((data) => {
          if (typeof data?.agent?.isActive === "boolean") {
            setIsOnline(data.agent.isActive);
          }
        })
        .catch(() => undefined);

      setAuthChecked(true);
      const today = toWibDateKey(new Date());
      setFromDate(today);
      setToDate(today);
      await fetchReport(today, today, resolvedAgentId ?? "ALL");
    };

    void initialize();
  }, [router]);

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

  const applyFilters = async () => {
    await fetchReport(fromDate, toDate, agentId);
  };

  const setTodayFilter = async () => {
    const today = toWibDateKey(new Date());
    setFromDate(today);
    setToDate(today);
    await fetchReport(today, today, agentId);
  };

  const noteText = useMemo(() => {
    return tickets
      .map((ticket) => ticket.resolutionNote?.trim())
      .filter((note): note is string => Boolean(note));
  }, [tickets]);

  const copyAllNotes = async () => {
    if (noteText.length === 0) return;

    const content = noteText.map((note) => `- ${note}`).join("\n");
    try {
      await navigator.clipboard.writeText(content);
      setCopyStatus("Copied");
      setTimeout(() => setCopyStatus(null), 2000);
    } catch {
      setCopyStatus("Copy failed");
      setTimeout(() => setCopyStatus(null), 2000);
    }
  };

  if (!authChecked) {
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
          <header className="mb-8">
            <p className="text-xs uppercase tracking-[0.4em] text-zinc-500">Report</p>
            <h1 className="mt-2 text-3xl font-semibold">Daily Notes</h1>
            <p className="mt-2 text-sm text-zinc-600">
              Simple list of case notes from answered tickets.
            </p>
          </header>

          <section className="rounded-2xl border border-zinc-200 bg-white p-6">
            <p className="text-xs uppercase tracking-[0.3em] text-zinc-500">Filters</p>
            <div className="mt-4 grid gap-3 md:grid-cols-2 lg:grid-cols-4">
              <label className="text-sm text-zinc-600">
                <span className="mb-1 block text-xs uppercase tracking-[0.25em] text-zinc-500">From</span>
                <input
                  type="date"
                  value={fromDate}
                  onChange={(event) => setFromDate(event.target.value)}
                  className="w-full rounded-xl border border-zinc-200 bg-white px-4 py-2 text-sm text-zinc-700 focus:border-zinc-400 focus:outline-none"
                />
              </label>

              <label className="text-sm text-zinc-600">
                <span className="mb-1 block text-xs uppercase tracking-[0.25em] text-zinc-500">To</span>
                <input
                  type="date"
                  value={toDate}
                  onChange={(event) => setToDate(event.target.value)}
                  className="w-full rounded-xl border border-zinc-200 bg-white px-4 py-2 text-sm text-zinc-700 focus:border-zinc-400 focus:outline-none"
                />
              </label>

              {isAdmin ? (
                <label className="text-sm text-zinc-600">
                  <span className="mb-1 block text-xs uppercase tracking-[0.25em] text-zinc-500">Agent</span>
                  <select
                    value={agentId}
                    onChange={(event) => setAgentId(event.target.value)}
                    className="w-full rounded-xl border border-zinc-200 bg-white px-4 py-2 text-sm text-zinc-700 focus:border-zinc-400 focus:outline-none"
                  >
                    <option value={currentAgentId ?? "ALL"}>My Agent</option>
                    {agentOptions.map((agent) => (
                      <option key={agent.id} value={agent.id}>
                        {agent.name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <button
                onClick={() => void applyFilters()}
                className="rounded-xl bg-zinc-900 px-4 py-2 text-xs font-semibold uppercase tracking-[0.2em] text-white transition hover:bg-zinc-800"
              >
                Apply Filters
              </button>
              <button
                onClick={() => void setTodayFilter()}
                className="rounded-xl border border-zinc-200 bg-white px-4 py-2 text-xs font-semibold uppercase tracking-[0.2em] text-zinc-700 transition hover:bg-zinc-100"
              >
                Today
              </button>
              <button
                onClick={() => void copyAllNotes()}
                disabled={noteText.length === 0}
                className="rounded-xl border border-zinc-200 bg-white px-4 py-2 text-xs font-semibold uppercase tracking-[0.2em] text-zinc-700 transition hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-60"
              >
                Copy All
              </button>
              {copyStatus ? <span className="self-center text-xs text-zinc-500">{copyStatus}</span> : null}
            </div>
          </section>

          <section className="mt-6 rounded-2xl border border-zinc-200 bg-white p-6">
            <p className="text-xs uppercase tracking-[0.3em] text-zinc-500">Notes</p>

            {loading ? (
              <p className="mt-4 text-sm text-zinc-500">Loading notes...</p>
            ) : error ? (
              <p className="mt-4 text-sm text-red-600">{error}</p>
            ) : tickets.length === 0 ? (
              <p className="mt-4 text-sm text-zinc-500">No notes found in this period.</p>
            ) : (
              <div className="mt-4 space-y-3">
                {tickets.map((ticket) => (
                  <article
                    key={ticket.id}
                    className="rounded-xl border border-zinc-700 bg-zinc-900/85 p-4 shadow-sm shadow-black/20"
                  >
                    <p className="text-sm font-medium leading-6 text-white">- {ticket.resolutionNote?.trim()}</p>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
