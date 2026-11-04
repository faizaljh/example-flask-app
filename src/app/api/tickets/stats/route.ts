import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import type { TicketStatus } from "@prisma/client";
import getRedis from "@/lib/redis";

export const GET = async () => {
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const nextMonthStart = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  // Try Redis cache first
  try {
    const redis = await getRedis();
    const cacheKey = `stats:${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    const cached = await redis.get(cacheKey);
    if (cached) {
      try {
        return NextResponse.json(JSON.parse(cached));
      } catch {
        // Fall through to recompute if parse fails
      }
    }
  } catch {
    // ignore redis read errors and continue to compute fresh stats
  }

  // Return aggregated stats to avoid sending full ticket lists to the client
  const [
    totalTickets,
    answeredTickets,
    assignedTickets,
    inprogTickets,
    agents,
  ] = await Promise.all([
    prisma.ticket.count({ where: { createdAt: { gte: monthStart, lt: nextMonthStart } } }),
    prisma.ticket.count({ where: { status: "ANSWERED", answeredAt: { gte: monthStart, lt: nextMonthStart } } }),
    prisma.ticket.count({ where: { status: "ASSIGNED" } }),
    prisma.ticket.count({ where: { status: "INPROG" } }),
    prisma.agent.findMany({ select: { id: true, name: true, isActive: true } }),
  ]);

  // Build 7-day trend (created / resolved) — use scalar counts per day to keep payload small
  const days: Array<{ key: string; start: Date; end: Date; label: string }> = [];
  for (let i = 6; i >= 0; i -= 1) {
    const day = new Date();
    day.setHours(0, 0, 0, 0);
    day.setDate(day.getDate() - i);
    const start = new Date(day);
    const end = new Date(day);
    end.setDate(end.getDate() + 1);
    const key = start.toISOString().slice(0, 10);
    const label = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short" }).format(start);
    days.push({ key, start, end, label });
  }

  const trendPromises = days.map(async (d) => {
    const created = await prisma.ticket.count({ where: { createdAt: { gte: d.start, lt: d.end } } });
    const resolved = await prisma.ticket.count({ where: { status: "ANSWERED", answeredAt: { gte: d.start, lt: d.end } } });
    return { label: d.label, created, resolved };
  });

  const recentTrend = await Promise.all(trendPromises);

  // Compute agent load summary (tickets in tracked statuses assigned to each agent)
  const trackedStatuses = ["ASSIGNED", "INPROG", "CHECKING"] as unknown as TicketStatus[];
  const agentLoadsPromises = agents.map(async (agent) => {
    const ticketLoad = await prisma.ticket.count({
      where: {
        assignedAgentId: agent.id,
        status: { in: trackedStatuses },
      },
    });

    return {
      id: agent.id,
      name: agent.name,
      isActive: agent.isActive,
      ticketLoad,
    };
  });

  const agentLoads = await Promise.all(agentLoadsPromises);
  const result = {
    totals: {
      totalTickets,
      answeredTickets,
      assignedTickets,
      inprogTickets,
    },
    recentTrend,
    agentLoads,
  };

  // Cache result for short TTL to reduce DB load on frequent dashboard loads
  try {
    const redis = await getRedis();
    const cacheKey = `stats:${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    // TTL: 30 seconds
    await redis.setEx(cacheKey, 30, JSON.stringify(result));
  } catch {
    // ignore cache errors
  }

  return NextResponse.json(result);
};
