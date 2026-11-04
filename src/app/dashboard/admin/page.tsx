"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Sidebar from "@/components/Sidebar";
import DashboardBreadcrumb from "@/components/DashboardBreadcrumb";
import TimeShiftBadge from "@/components/TimeShiftBadge";
import { useWibClock } from "@/lib/use-wib-clock";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  HourlyTrafficBarChart,
  TicketStatusPieChart,
  TicketTrendChart,
  TopResolverBarChart,
  WeekdayTrafficBarChart,
} from "@/components/admin/AdminAnalyticsCharts";

type PerformanceSummary = {
  totalAgents: number;
  activeAgents: number;
  totalTicketsAssigned: number;
  openTickets: number;
  answeredTickets: number;
  avgResolutionMinutes: number | null;
};

type AgentPerformance = {
  id: string;
  name: string;
  isActive: boolean;
  totalAssigned: number;
  openTickets: number;
  answeredTickets: number;
  avgResolutionMinutes: number | null;
};

type DailyTicketSeries = {
  date: string;
  label: string;
  created: number;
  resolved: number;
};

type TopResolver = {
  agentId: string;
  name: string;
  resolvedCount: number;
  avgResolutionMinutes: number | null;
};

type StatusBreakdown = {
  status: string;
  count: number;
};

type AgentMonthlyInsight = {
  agentId: string;
  name: string;
  assigned30d: number;
  resolved30d: number;
  openBacklog: number;
  avgResolutionMinutes30d: number | null;
  resolutionRate30d: number;
  focusArea: string;
  recommendation: string;
};

type WeeklyInsights = {
  created7d: number;
  resolved7d: number;
  resolutionRate7d: number;
  avgResolutionMinutes7d: number | null;
  dailyTickets: DailyTicketSeries[];
  topResolversWeek: TopResolver[];
  statusBreakdown: StatusBreakdown[];
};

type MonthlyInsights = {
  created30d: number;
  resolved30d: number;
  resolutionRate30d: number;
  avgResolutionMinutes30d: number | null;
  dailyTickets: DailyTicketSeries[];
  agentInsights: AgentMonthlyInsight[];
  trafficPattern: {
    peakHourLabel: string | null;
    peakHourCount: number;
    peakWeekday: string | null;
    peakWeekdayCount: number;
    recommendation: string;
    hourlyDistribution: Array<{ hourLabel: string; count: number }>;
    weekdayDistribution: Array<{ weekday: string; count: number }>;
  };
};

export default function AdminPage() {
  const router = useRouter();
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [reportLoading, setReportLoading] = useState(true);
  const [reportError, setReportError] = useState<string | null>(null);
  const [performanceSummary, setPerformanceSummary] = useState<PerformanceSummary | null>(null);
  const [agentPerformance, setAgentPerformance] = useState<AgentPerformance[]>([]);
  const [weeklyInsights, setWeeklyInsights] = useState<WeeklyInsights | null>(null);
  const [monthlyInsights, setMonthlyInsights] = useState<MonthlyInsights | null>(null);
  const [updatingAgentId, setUpdatingAgentId] = useState<string | null>(null);
  const [selectedMonthlyInsight, setSelectedMonthlyInsight] = useState<AgentMonthlyInsight | null>(null);
  const { currentTime } = useWibClock();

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
        await fetchAgentPerformance();
      } catch {
        router.replace("/login");
      }
    };

    void initialize();
  }, [router]);

  const fetchAgentPerformance = async () => {
    setReportLoading(true);
    setReportError(null);

    try {
      const response = await fetch("/api/admin/reports/agents");
      const data = await response.json();

      if (!response.ok) {
        setReportError(data?.error ?? "Failed to load performance report.");
        return;
      }

      setPerformanceSummary(data.summary ?? null);
      setAgentPerformance(data.agents ?? []);
      setWeeklyInsights(data.weekly ?? null);
      setMonthlyInsights(data.monthly ?? null);
    } catch {
      setReportError("Failed to load performance report.");
    } finally {
      setReportLoading(false);
    }
  };

  const formatMinutes = (minutes: number | null) => {
    if (minutes === null) return "-";
    if (minutes < 60) return `${minutes}m`;

    const hours = Math.floor(minutes / 60);
    const remainingMinutes = minutes % 60;
    return `${hours}h ${remainingMinutes}m`;
  };

  const updateAgentStatus = async (agentName: string, newStatus: boolean) => {
    setUpdatingAgentId(agentName);
    try {
      const response = await fetch("/api/admin/agents", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ agentName, isActive: newStatus }),
      });

      if (response.ok) {
        // Update local state
        setAgentPerformance((current) =>
          current.map((agent) =>
            agent.name === agentName ? { ...agent, isActive: newStatus } : agent
          )
        );
      } else {
        const error = await response.json();
        console.error("Failed to update agent status:", error);
      }
    } catch (error) {
      console.error("Error updating agent status:", error);
    } finally {
      setUpdatingAgentId(null);
    }
  };

  if (!authChecked) {
    return null;
  }

  return (
    <div className="min-h-screen bg-zinc-50 text-[15px] text-zinc-900">
      <div className="flex min-h-screen">
        <Sidebar agentName={null} isAdmin={isAdmin} />

        <div className="min-w-0 flex-1 px-6 py-10 md:px-10">
          <DashboardBreadcrumb />
          <header className="mb-8 flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
            <div>
              <p className="text-xs uppercase tracking-[0.4em] text-zinc-500">Admin Panel</p>
              <h1 className="mt-2 text-3xl font-semibold">Admin Analytics Hub</h1>
            </div>
            <div className="flex items-center gap-3">
              <TimeShiftBadge time={currentTime} />
              <button
                onClick={fetchAgentPerformance}
                disabled={reportLoading}
                className="rounded-xl bg-zinc-900 px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-white transition hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {reportLoading ? "Syncing..." : "Refresh"}
              </button>
            </div>
          </header>

          {reportError ? (
            <section className="mb-6 rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
              {reportError}
            </section>
          ) : null}

          <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-8">
            <div className="rounded-2xl border border-zinc-200 bg-white p-5">
              <p className="text-xs uppercase tracking-[0.2em] text-zinc-500">Created 7D</p>
              <p className="mt-2 text-3xl font-semibold text-zinc-900">{weeklyInsights?.created7d ?? 0}</p>
            </div>
            <div className="rounded-2xl border border-zinc-200 bg-white p-5">
              <p className="text-xs uppercase tracking-[0.2em] text-zinc-500">Resolved 7D</p>
              <p className="mt-2 text-3xl font-semibold text-zinc-900">{weeklyInsights?.resolved7d ?? 0}</p>
            </div>
            <div className="rounded-2xl border border-zinc-200 bg-white p-5">
              <p className="text-xs uppercase tracking-[0.2em] text-zinc-500">Rate 7D</p>
              <p className="mt-2 text-3xl font-semibold text-zinc-900">{weeklyInsights?.resolutionRate7d ?? 0}%</p>
            </div>
            <div className="rounded-2xl border border-zinc-200 bg-white p-5">
              <p className="text-xs uppercase tracking-[0.2em] text-zinc-500">Created 30D</p>
              <p className="mt-2 text-3xl font-semibold text-zinc-900">{monthlyInsights?.created30d ?? 0}</p>
            </div>
            <div className="rounded-2xl border border-zinc-200 bg-white p-5">
              <p className="text-xs uppercase tracking-[0.2em] text-zinc-500">Resolved 30D</p>
              <p className="mt-2 text-3xl font-semibold text-zinc-900">{monthlyInsights?.resolved30d ?? 0}</p>
            </div>
            <div className="rounded-2xl border border-zinc-200 bg-white p-5">
              <p className="text-xs uppercase tracking-[0.2em] text-zinc-500">Avg Resolve 30D</p>
              <p className="mt-2 text-3xl font-semibold text-zinc-900">
                {formatMinutes(monthlyInsights?.avgResolutionMinutes30d ?? null)}
              </p>
            </div>
            <div className="rounded-2xl border border-zinc-200 bg-white p-5">
              <p className="text-xs uppercase tracking-[0.2em] text-zinc-500">Active Agents</p>
              <p className="mt-2 text-3xl font-semibold text-zinc-900">{performanceSummary?.activeAgents ?? 0}</p>
            </div>
            <div className="rounded-2xl border border-zinc-200 bg-white p-5">
              <p className="text-xs uppercase tracking-[0.2em] text-zinc-500">Open Queue</p>
              <p className="mt-2 text-3xl font-semibold text-zinc-900">{performanceSummary?.openTickets ?? 0}</p>
            </div>
          </section>

          <section className="mt-6 grid gap-6 xl:grid-cols-2">
            <TicketTrendChart
              data={weeklyInsights?.dailyTickets ?? []}
              title="Ticket trend (7 days)"
              subtitle="Daily movement of created and resolved tickets."
            />
            <TicketTrendChart
              data={monthlyInsights?.dailyTickets ?? []}
              title="Ticket trend (30 days)"
              subtitle="Monthly trend to track load and closure momentum."
            />
            <TopResolverBarChart
              data={(weeklyInsights?.topResolversWeek ?? []).map((item) => ({
                name: item.name,
                resolvedCount: item.resolvedCount,
              }))}
            />
            <TicketStatusPieChart data={weeklyInsights?.statusBreakdown ?? []} />
            <HourlyTrafficBarChart data={monthlyInsights?.trafficPattern.hourlyDistribution ?? []} />
            <WeekdayTrafficBarChart data={monthlyInsights?.trafficPattern.weekdayDistribution ?? []} />
          </section>

          <section className="mt-6 grid gap-4 lg:grid-cols-3">
            <div className="rounded-2xl border border-zinc-200 bg-white p-5">
              <p className="text-xs uppercase tracking-[0.2em] text-zinc-500">Peak Hour (WIB)</p>
              <p className="mt-2 text-2xl font-semibold text-zinc-900">
                {monthlyInsights?.trafficPattern.peakHourLabel ?? "-"}
              </p>
              <p className="mt-1 text-xs text-zinc-600">
                {monthlyInsights?.trafficPattern.peakHourCount ?? 0} tickets are created during this hour.
              </p>
            </div>

            <div className="rounded-2xl border border-zinc-200 bg-white p-5">
              <p className="text-xs uppercase tracking-[0.2em] text-zinc-500">Peak Day</p>
              <p className="mt-2 text-2xl font-semibold text-zinc-900">
                {monthlyInsights?.trafficPattern.peakWeekday ?? "-"}
              </p>
              <p className="mt-1 text-xs text-zinc-600">
                {monthlyInsights?.trafficPattern.peakWeekdayCount ?? 0} tickets are created on this day.
              </p>
            </div>

            <div className="rounded-2xl border border-zinc-200 bg-white p-5">
              <p className="text-xs uppercase tracking-[0.2em] text-zinc-500">Improvement Action</p>
              <p className="mt-2 text-sm text-zinc-700">
                {monthlyInsights?.trafficPattern.recommendation ??
                  "No recommendation yet because traffic data is still insufficient."}
              </p>
            </div>
          </section>

          <section className="mt-6 rounded-2xl border border-zinc-200 bg-white p-6">
            <p className="text-xs uppercase tracking-[0.25em] text-zinc-500">Monthly Agent Insights</p>
            <h2 className="mt-2 text-xl font-semibold">Open an agent to view detailed stats and improvement plan</h2>
            <p className="mt-1 text-sm text-zinc-600">
              This keeps the layout compact while preserving full monthly coaching detail.
            </p>

            <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {(monthlyInsights?.agentInsights ?? []).length === 0 ? (
                <p className="rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-3 text-sm text-zinc-500">
                  No monthly insight data yet.
                </p>
              ) : (
                (monthlyInsights?.agentInsights ?? []).map((insight) => (
                  <button
                    type="button"
                    key={insight.agentId}
                    onClick={() => setSelectedMonthlyInsight(insight)}
                    className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 text-left transition hover:border-zinc-400 hover:bg-white"
                  >
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-zinc-900">{insight.name}</h3>
                      <span className="rounded-full bg-white px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-700">
                        {insight.focusArea}
                      </span>
                    </div>

                    <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-zinc-600">
                      <p>Resolved: {insight.resolved30d}</p>
                      <p>Rate: {insight.resolutionRate30d}%</p>
                    </div>

                    <p className="mt-3 inline-flex rounded-full bg-zinc-200 px-2.5 py-1 text-[11px] font-semibold text-zinc-700">
                      Open insight
                    </p>
                  </button>
                ))
              )}
            </div>
          </section>

          <Dialog
            open={Boolean(selectedMonthlyInsight)}
            onOpenChange={(open) => !open && setSelectedMonthlyInsight(null)}
          >
            {selectedMonthlyInsight ? (
              <DialogContent className="max-w-2xl">
                <DialogHeader>
                  <p className="text-xs font-medium uppercase tracking-[0.18em] text-muted-foreground">Monthly agent insight</p>
                  <DialogTitle>{selectedMonthlyInsight.name}</DialogTitle>
                  <DialogDescription>Thirty-day performance summary and improvement recommendation.</DialogDescription>
                </DialogHeader>

                <div className="mt-4 flex items-center gap-2">
                  <span className="rounded-full bg-zinc-100 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-700">
                    Focus: {selectedMonthlyInsight.focusArea}
                  </span>
                </div>

                <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2">
                    <p className="text-[10px] uppercase tracking-[0.1em] text-zinc-500">Assigned (30D)</p>
                    <p className="mt-1 text-lg font-semibold text-zinc-900">{selectedMonthlyInsight.assigned30d}</p>
                  </div>
                  <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2">
                    <p className="text-[10px] uppercase tracking-[0.1em] text-zinc-500">Resolved (30D)</p>
                    <p className="mt-1 text-lg font-semibold text-zinc-900">{selectedMonthlyInsight.resolved30d}</p>
                  </div>
                  <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2">
                    <p className="text-[10px] uppercase tracking-[0.1em] text-zinc-500">Resolution Rate</p>
                    <p className="mt-1 text-lg font-semibold text-zinc-900">{selectedMonthlyInsight.resolutionRate30d}%</p>
                  </div>
                  <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2">
                    <p className="text-[10px] uppercase tracking-[0.1em] text-zinc-500">Open Backlog</p>
                    <p className="mt-1 text-lg font-semibold text-zinc-900">{selectedMonthlyInsight.openBacklog}</p>
                  </div>
                  <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 sm:col-span-2">
                    <p className="text-[10px] uppercase tracking-[0.1em] text-zinc-500">Average Resolution</p>
                    <p className="mt-1 text-lg font-semibold text-zinc-900">
                      {formatMinutes(selectedMonthlyInsight.avgResolutionMinutes30d)}
                    </p>
                  </div>
                </div>

                <div className="mt-5 rounded-lg border border-zinc-200 bg-zinc-50 p-4">
                  <p className="text-xs uppercase tracking-[0.16em] text-zinc-500">Improvement Recommendation</p>
                  <p className="mt-2 text-sm text-zinc-700">{selectedMonthlyInsight.recommendation}</p>
                </div>
              </DialogContent>
            ) : null}
          </Dialog>

          <section className="mt-6 rounded-2xl border border-zinc-200 bg-white p-6">
            <div>
              <p className="text-xs uppercase tracking-[0.25em] text-zinc-500">Agent Performance</p>
              <h2 className="mt-2 text-xl font-semibold">Workload and resolution speed per agent</h2>
            </div>

            <div className="mt-6 overflow-x-auto rounded-2xl border border-zinc-200">
              <div className="grid min-w-[760px] grid-cols-12 gap-2 border-b border-zinc-200 bg-zinc-50 px-4 py-3 text-xs uppercase tracking-[0.3em] text-zinc-500">
                <span className="col-span-3">Agent</span>
                <span className="col-span-2">Status</span>
                <span className="col-span-2 text-right">Assigned</span>
                <span className="col-span-2 text-right">Open</span>
                <span className="col-span-1 text-right">Done</span>
                <span className="col-span-2 text-right">Avg Res.</span>
              </div>

              <div className="divide-y divide-zinc-200 bg-white">
                {reportLoading ? (
                  <div className="px-6 py-10 text-sm text-zinc-500">Loading report...</div>
                ) : reportError ? (
                  <div className="px-6 py-10 text-sm text-red-600">{reportError}</div>
                ) : agentPerformance.length === 0 ? (
                  <div className="px-6 py-10 text-sm text-zinc-500">No performance data yet.</div>
                ) : (
                  agentPerformance.map((agent) => (
                    <div key={agent.id} className="grid min-w-[760px] grid-cols-12 items-center gap-2 px-4 py-4 text-sm">
                      <div className="col-span-3 font-medium">{agent.name}</div>
                      <div className="col-span-2">
                        <button
                          onClick={() => updateAgentStatus(agent.name, !agent.isActive)}
                          disabled={updatingAgentId === agent.id}
                          className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold transition disabled:opacity-60 ${
                            agent.isActive
                              ? "bg-emerald-100 text-emerald-700 hover:bg-emerald-200"
                              : "bg-zinc-200 text-zinc-700 hover:bg-zinc-300"
                          }`}
                        >
                          {updatingAgentId === agent.id ? "Updating..." : agent.isActive ? "Active" : "Inactive"}
                        </button>
                      </div>
                      <div className="col-span-2 text-right text-zinc-700">{agent.totalAssigned}</div>
                      <div className="col-span-2 text-right text-zinc-700">{agent.openTickets}</div>
                      <div className="col-span-1 text-right text-zinc-700">{agent.answeredTickets}</div>
                      <div className="col-span-2 text-right text-zinc-700">
                        {formatMinutes(agent.avgResolutionMinutes)}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
