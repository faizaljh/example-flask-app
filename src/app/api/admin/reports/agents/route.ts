import { NextResponse } from "next/server";
import { TicketStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth";

type AgentMetric = {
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

type TrafficPatternInsight = {
  peakHourLabel: string | null;
  peakHourCount: number;
  peakWeekday: string | null;
  peakWeekdayCount: number;
  recommendation: string;
  hourlyDistribution: Array<{ hourLabel: string; count: number }>;
  weekdayDistribution: Array<{ weekday: string; count: number }>;
};

const OPEN_STATUSES: TicketStatus[] = [
  TicketStatus.NEW,
  TicketStatus.ASSIGNED,
  TicketStatus.INPROG,
  TicketStatus.CHECKING,
];

const DATE_KEY_FALLBACK = "0000-01-01";

const buildDateHelpers = () => {
  const dateKeyFormatter = new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: "Asia/Jakarta",
  });

  const weekdayFormatter = new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    timeZone: "Asia/Jakarta",
  });

  const dayMonthFormatter = new Intl.DateTimeFormat("en-US", {
    day: "2-digit",
    month: "short",
    timeZone: "Asia/Jakarta",
  });

  const weekdayLongFormatter = new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    timeZone: "Asia/Jakarta",
  });

  const hourFormatter = new Intl.DateTimeFormat("en-US", {
    hour: "2-digit",
    hour12: false,
    timeZone: "Asia/Jakarta",
  });

  const getDateKey = (value: Date) => {
    const parts = dateKeyFormatter.formatToParts(value);
    const year = parts.find((item) => item.type === "year")?.value;
    const month = parts.find((item) => item.type === "month")?.value;
    const day = parts.find((item) => item.type === "day")?.value;

    if (!year || !month || !day) {
      return DATE_KEY_FALLBACK;
    }

    return `${year}-${month}-${day}`;
  };

  const getWeekdayLong = (value: Date) => weekdayLongFormatter.format(value);

  const getHour24 = (value: Date) => {
    const parts = hourFormatter.formatToParts(value);
    const hourText = parts.find((item) => item.type === "hour")?.value;
    const hour = Number.parseInt(hourText ?? "-1", 10);
    return Number.isNaN(hour) ? -1 : hour;
  };

  return {
    getDateKey,
    weekdayFormatter,
    dayMonthFormatter,
    getWeekdayLong,
    getHour24,
  };
};

export const GET = async (request: Request) => {
  const unauthorized = await requireAdmin(request);
  if (unauthorized) {
    return unauthorized;
  }

  try {
    const now = new Date();

    const sevenDaysStart = new Date(now);
    sevenDaysStart.setHours(0, 0, 0, 0);
    sevenDaysStart.setDate(sevenDaysStart.getDate() - 6);

    const thirtyDaysStart = new Date(now);
    thirtyDaysStart.setHours(0, 0, 0, 0);
    thirtyDaysStart.setDate(thirtyDaysStart.getDate() - 29);

    const [
      agents,
      assignedTickets,
      weeklyCreatedTickets,
      weeklyResolvedTickets,
      monthlyCreatedTickets,
      monthlyResolvedTickets,
      monthlyAssignedTickets,
      statusGroups,
    ] = await Promise.all([
      prisma.agent.findMany({
        orderBy: { name: "asc" },
      }),
      prisma.ticket.findMany({
        where: { assignedAgentId: { not: null } },
        select: {
          assignedAgentId: true,
          status: true,
          createdAt: true,
          answeredAt: true,
        },
      }),
      prisma.ticket.findMany({
        where: {
          createdAt: {
            gte: sevenDaysStart,
          },
        },
        select: {
          createdAt: true,
        },
      }),
      prisma.ticket.findMany({
        where: {
          answeredAt: {
            gte: sevenDaysStart,
          },
          status: TicketStatus.ANSWERED,
        },
        select: {
          createdAt: true,
          answeredAt: true,
          assignedAgentId: true,
        },
      }),
      prisma.ticket.findMany({
        where: {
          createdAt: {
            gte: thirtyDaysStart,
          },
        },
        select: {
          createdAt: true,
        },
      }),
      prisma.ticket.findMany({
        where: {
          answeredAt: {
            gte: thirtyDaysStart,
          },
          status: TicketStatus.ANSWERED,
        },
        select: {
          createdAt: true,
          answeredAt: true,
          assignedAgentId: true,
        },
      }),
      prisma.ticket.findMany({
        where: {
          createdAt: {
            gte: thirtyDaysStart,
          },
          assignedAgentId: {
            not: null,
          },
        },
        select: {
          assignedAgentId: true,
        },
      }),
      prisma.ticket.groupBy({
        by: ["status"],
        _count: {
          _all: true,
        },
      }),
    ]);

    const metricsMap = new Map<string, AgentMetric>();
    for (const agent of agents) {
      metricsMap.set(agent.id, {
        id: agent.id,
        name: agent.name,
        isActive: agent.isActive,
        totalAssigned: 0,
        openTickets: 0,
        answeredTickets: 0,
        avgResolutionMinutes: null,
      });
    }

    const allTimeResolutionAccumulator = new Map<string, { totalMinutes: number; count: number }>();

    for (const ticket of assignedTickets) {
      if (!ticket.assignedAgentId) continue;
      const metric = metricsMap.get(ticket.assignedAgentId);
      if (!metric) continue;

      metric.totalAssigned += 1;

      if (OPEN_STATUSES.includes(ticket.status)) {
        metric.openTickets += 1;
      }

      if (ticket.status === TicketStatus.ANSWERED) {
        metric.answeredTickets += 1;
      }

      if (ticket.answeredAt) {
        const resolutionMinutes = Math.max(
          0,
          Math.round((ticket.answeredAt.getTime() - ticket.createdAt.getTime()) / 60000)
        );

        const current = allTimeResolutionAccumulator.get(ticket.assignedAgentId) ?? {
          totalMinutes: 0,
          count: 0,
        };

        current.totalMinutes += resolutionMinutes;
        current.count += 1;
        allTimeResolutionAccumulator.set(ticket.assignedAgentId, current);
      }
    }

    const agentMetrics = Array.from(metricsMap.values()).map((metric) => {
      const resolution = allTimeResolutionAccumulator.get(metric.id);
      return {
        ...metric,
        avgResolutionMinutes:
          resolution && resolution.count > 0
            ? Math.round(resolution.totalMinutes / resolution.count)
            : null,
      };
    });

    agentMetrics.sort((a, b) => {
      if (b.answeredTickets !== a.answeredTickets) {
        return b.answeredTickets - a.answeredTickets;
      }
      if (a.openTickets !== b.openTickets) {
        return a.openTickets - b.openTickets;
      }
      return a.name.localeCompare(b.name);
    });

    const metricsWithResolution = agentMetrics.filter(
      (metric) => metric.avgResolutionMinutes !== null
    );

    const avgResolutionMinutes =
      metricsWithResolution.length > 0
        ? Math.round(
            metricsWithResolution.reduce(
              (sum, metric) => sum + (metric.avgResolutionMinutes ?? 0),
              0
            ) / metricsWithResolution.length
          )
        : null;

    const summary = {
      totalAgents: agents.length,
      activeAgents: agents.filter((agent) => agent.isActive).length,
      totalTicketsAssigned: assignedTickets.length,
      openTickets: assignedTickets.filter((ticket) => OPEN_STATUSES.includes(ticket.status)).length,
      answeredTickets: assignedTickets.filter((ticket) => ticket.status === TicketStatus.ANSWERED)
        .length,
      avgResolutionMinutes,
    };

    const { getDateKey, weekdayFormatter, dayMonthFormatter, getWeekdayLong, getHour24 } =
      buildDateHelpers();

    const weeklyMap = new Map<string, DailyTicketSeries>();
    for (let i = 0; i < 7; i += 1) {
      const date = new Date(sevenDaysStart);
      date.setDate(sevenDaysStart.getDate() + i);
      const key = getDateKey(date);
      weeklyMap.set(key, {
        date: key,
        label: weekdayFormatter.format(date),
        created: 0,
        resolved: 0,
      });
    }

    for (const ticket of weeklyCreatedTickets) {
      const key = getDateKey(ticket.createdAt);
      const current = weeklyMap.get(key);
      if (current) {
        current.created += 1;
      }
    }

    const weeklyResolverMap = new Map<
      string,
      { resolvedCount: number; totalResolutionMinutes: number; resolutionCount: number }
    >();

    let totalResolutionMinutes7d = 0;
    let totalResolvedWithDuration7d = 0;

    for (const ticket of weeklyResolvedTickets) {
      if (!ticket.answeredAt) continue;

      const key = getDateKey(ticket.answeredAt);
      const current = weeklyMap.get(key);
      if (current) {
        current.resolved += 1;
      }

      const resolutionMinutes = Math.max(
        0,
        Math.round((ticket.answeredAt.getTime() - ticket.createdAt.getTime()) / 60000)
      );

      totalResolutionMinutes7d += resolutionMinutes;
      totalResolvedWithDuration7d += 1;

      if (ticket.assignedAgentId) {
        const resolver = weeklyResolverMap.get(ticket.assignedAgentId) ?? {
          resolvedCount: 0,
          totalResolutionMinutes: 0,
          resolutionCount: 0,
        };

        resolver.resolvedCount += 1;
        resolver.totalResolutionMinutes += resolutionMinutes;
        resolver.resolutionCount += 1;
        weeklyResolverMap.set(ticket.assignedAgentId, resolver);
      }
    }

    const weeklyDailyTickets = Array.from(weeklyMap.values());

    const topResolversWeek: TopResolver[] = Array.from(weeklyResolverMap.entries())
      .map(([agentId, data]) => {
        const agent = agents.find((item) => item.id === agentId);
        return {
          agentId,
          name: agent?.name ?? "Unknown Agent",
          resolvedCount: data.resolvedCount,
          avgResolutionMinutes:
            data.resolutionCount > 0
              ? Math.round(data.totalResolutionMinutes / data.resolutionCount)
              : null,
        };
      })
      .sort((a, b) => {
        if (b.resolvedCount !== a.resolvedCount) {
          return b.resolvedCount - a.resolvedCount;
        }
        const aMinutes = a.avgResolutionMinutes ?? Number.POSITIVE_INFINITY;
        const bMinutes = b.avgResolutionMinutes ?? Number.POSITIVE_INFINITY;
        if (aMinutes !== bMinutes) {
          return aMinutes - bMinutes;
        }
        return a.name.localeCompare(b.name);
      })
      .slice(0, 5);

    const statusCountMap = new Map<TicketStatus, number>();
    for (const group of statusGroups) {
      statusCountMap.set(group.status, group._count._all);
    }

    const statusBreakdown = Object.values(TicketStatus).map((status) => ({
      status,
      count: statusCountMap.get(status) ?? 0,
    }));

    const monthlyMap = new Map<string, DailyTicketSeries>();
    for (let i = 0; i < 30; i += 1) {
      const date = new Date(thirtyDaysStart);
      date.setDate(thirtyDaysStart.getDate() + i);
      const key = getDateKey(date);
      monthlyMap.set(key, {
        date: key,
        label: dayMonthFormatter.format(date),
        created: 0,
        resolved: 0,
      });
    }

    for (const ticket of monthlyCreatedTickets) {
      const key = getDateKey(ticket.createdAt);
      const current = monthlyMap.get(key);
      if (current) {
        current.created += 1;
      }
    }

    const weekdayOrder = [
      "Monday",
      "Tuesday",
      "Wednesday",
      "Thursday",
      "Friday",
      "Saturday",
      "Sunday",
    ];

    const weekdayCountMap = new Map<string, number>(weekdayOrder.map((day) => [day, 0]));
    const hourlyCount = Array.from({ length: 24 }, () => 0);

    for (const ticket of monthlyCreatedTickets) {
      const weekday = getWeekdayLong(ticket.createdAt);
      if (weekdayCountMap.has(weekday)) {
        weekdayCountMap.set(weekday, (weekdayCountMap.get(weekday) ?? 0) + 1);
      }

      const hour = getHour24(ticket.createdAt);
      if (hour >= 0 && hour <= 23) {
        hourlyCount[hour] += 1;
      }
    }

    const hourlyDistribution = hourlyCount.map((count, hour) => ({
      hourLabel: `${String(hour).padStart(2, "0")}:00`,
      count,
    }));

    const weekdayDistribution = weekdayOrder.map((weekday) => ({
      weekday,
      count: weekdayCountMap.get(weekday) ?? 0,
    }));

    let peakHourIndex = -1;
    let peakHourCount = 0;
    for (let i = 0; i < hourlyCount.length; i += 1) {
      if (hourlyCount[i] > peakHourCount) {
        peakHourCount = hourlyCount[i];
        peakHourIndex = i;
      }
    }

    const peakHourLabel =
      peakHourIndex >= 0
        ? `${String(peakHourIndex).padStart(2, "0")}:00-${String(peakHourIndex).padStart(2, "0")}:59 WIB`
        : null;

    const peakDayEntry = weekdayDistribution.reduce<{ weekday: string | null; count: number }>(
      (peak, current) => (current.count > peak.count ? { weekday: current.weekday, count: current.count } : peak),
      { weekday: null, count: 0 }
    );

    const trafficPattern: TrafficPatternInsight = {
      peakHourLabel,
      peakHourCount,
      peakWeekday: peakDayEntry.weekday,
      peakWeekdayCount: peakDayEntry.count,
      recommendation:
        peakHourLabel && peakDayEntry.weekday
          ? `Increase agent coverage on ${peakDayEntry.weekday} around ${peakHourLabel} to reduce queue buildup.`
          : "Not enough data yet to determine peak traffic patterns.",
      hourlyDistribution,
      weekdayDistribution,
    };

    const monthlyAssignedMap = new Map<string, number>();
    for (const ticket of monthlyAssignedTickets) {
      if (!ticket.assignedAgentId) continue;
      monthlyAssignedMap.set(
        ticket.assignedAgentId,
        (monthlyAssignedMap.get(ticket.assignedAgentId) ?? 0) + 1
      );
    }

    const monthlyResolverMap = new Map<
      string,
      { resolvedCount: number; totalResolutionMinutes: number; resolutionCount: number }
    >();

    let totalResolutionMinutes30d = 0;
    let totalResolvedWithDuration30d = 0;

    for (const ticket of monthlyResolvedTickets) {
      if (!ticket.answeredAt) continue;

      const key = getDateKey(ticket.answeredAt);
      const current = monthlyMap.get(key);
      if (current) {
        current.resolved += 1;
      }

      const resolutionMinutes = Math.max(
        0,
        Math.round((ticket.answeredAt.getTime() - ticket.createdAt.getTime()) / 60000)
      );

      totalResolutionMinutes30d += resolutionMinutes;
      totalResolvedWithDuration30d += 1;

      if (ticket.assignedAgentId) {
        const resolver = monthlyResolverMap.get(ticket.assignedAgentId) ?? {
          resolvedCount: 0,
          totalResolutionMinutes: 0,
          resolutionCount: 0,
        };

        resolver.resolvedCount += 1;
        resolver.totalResolutionMinutes += resolutionMinutes;
        resolver.resolutionCount += 1;
        monthlyResolverMap.set(ticket.assignedAgentId, resolver);
      }
    }

    const avgResolutionMinutes30d =
      totalResolvedWithDuration30d > 0
        ? Math.round(totalResolutionMinutes30d / totalResolvedWithDuration30d)
        : null;

    const agentInsights: AgentMonthlyInsight[] = agents
      .map((agent) => {
        const monthlyResolver = monthlyResolverMap.get(agent.id);
        const assigned30d = monthlyAssignedMap.get(agent.id) ?? 0;
        const resolved30d = monthlyResolver?.resolvedCount ?? 0;
        const avgResolutionForAgent30d =
          monthlyResolver && monthlyResolver.resolutionCount > 0
            ? Math.round(monthlyResolver.totalResolutionMinutes / monthlyResolver.resolutionCount)
            : null;

        const openBacklog = metricsMap.get(agent.id)?.openTickets ?? 0;
        const resolutionRate30d = assigned30d > 0 ? Math.round((resolved30d / assigned30d) * 100) : 0;

        let focusArea = "Maintain quality";
        let recommendation =
          "Maintain update rhythm and solution documentation to keep closure quality consistent.";

        if (openBacklog >= 6) {
          focusArea = "Backlog reduction";
          recommendation =
            "Prioritize the oldest open tickets and run scheduled follow-ups twice per shift.";
        } else if (
          avgResolutionMinutes30d !== null &&
          avgResolutionForAgent30d !== null &&
          avgResolutionForAgent30d > avgResolutionMinutes30d * 1.2
        ) {
          focusArea = "Speed up resolution";
          recommendation =
            "Use response templates for recurring issues and escalate faster when blocked for more than 30 minutes.";
        } else if (assigned30d >= 5 && resolutionRate30d < 70) {
          focusArea = "Closure efficiency";
          recommendation =
            "Improve assigned-to-answered conversion with a mid-shift checkpoint and earlier handoff.";
        } else if (resolved30d >= 12) {
          focusArea = "Scale best practice";
          recommendation =
            "Share this week workflow with the team as a mini playbook to sustain performance.";
        }

        return {
          agentId: agent.id,
          name: agent.name,
          assigned30d,
          resolved30d,
          openBacklog,
          avgResolutionMinutes30d: avgResolutionForAgent30d,
          resolutionRate30d,
          focusArea,
          recommendation,
        };
      })
      .sort((a, b) => {
        if (b.resolved30d !== a.resolved30d) {
          return b.resolved30d - a.resolved30d;
        }
        if (a.openBacklog !== b.openBacklog) {
          return a.openBacklog - b.openBacklog;
        }
        return a.name.localeCompare(b.name);
      });

    const created7d = weeklyCreatedTickets.length;
    const resolved7d = weeklyResolvedTickets.length;

    const weekly = {
      windowStart: sevenDaysStart.toISOString(),
      windowEnd: now.toISOString(),
      created7d,
      resolved7d,
      resolutionRate7d: created7d > 0 ? Math.round((resolved7d / created7d) * 100) : 0,
      avgResolutionMinutes7d:
        totalResolvedWithDuration7d > 0
          ? Math.round(totalResolutionMinutes7d / totalResolvedWithDuration7d)
          : null,
      dailyTickets: weeklyDailyTickets,
      topResolversWeek,
      statusBreakdown,
    };

    const created30d = monthlyCreatedTickets.length;
    const resolved30d = monthlyResolvedTickets.length;

    const monthly = {
      windowStart: thirtyDaysStart.toISOString(),
      windowEnd: now.toISOString(),
      created30d,
      resolved30d,
      resolutionRate30d: created30d > 0 ? Math.round((resolved30d / created30d) * 100) : 0,
      avgResolutionMinutes30d,
      dailyTickets: Array.from(monthlyMap.values()),
      agentInsights,
      trafficPattern,
    };

    return NextResponse.json({ summary, weekly, monthly, agents: agentMetrics });
  } catch (error) {
    console.error("Error fetching agent performance report:", error);
    return NextResponse.json(
      { error: "Failed to fetch agent performance report" },
      { status: 500 }
    );
  }
};
