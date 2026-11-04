import { NextResponse } from "next/server";
import { TicketStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedUser } from "@/lib/auth";

const toWibDateKey = (date: Date) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);

const getDateRangeFromQuery = (searchParams: URLSearchParams) => {
  const todayWib = toWibDateKey(new Date());
  const from = searchParams.get("from")?.trim() || todayWib;
  const to = searchParams.get("to")?.trim() || from;

  const fromDate = new Date(`${from}T00:00:00+07:00`);
  const toDate = new Date(`${to}T23:59:59.999+07:00`);

  return {
    from,
    to,
    fromDate,
    toDate,
  };
};

export const GET = async (request: Request) => {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const { from, to, fromDate, toDate } = getDateRangeFromQuery(searchParams);

    if (Number.isNaN(fromDate.getTime()) || Number.isNaN(toDate.getTime())) {
      return NextResponse.json({ error: "Invalid date filter." }, { status: 400 });
    }

    const requestedAgentId = searchParams.get("agentId")?.trim();
    const agentIdFilter = user.isAdmin
      ? requestedAgentId || undefined
      : user.agent.id;

    const tickets = await prisma.ticket.findMany({
      where: {
        status: TicketStatus.ANSWERED,
        answeredAt: {
          gte: fromDate,
          lte: toDate,
        },
        resolutionNote: {
          not: null,
        },
        ...(agentIdFilter ? { answeredByAgentId: agentIdFilter } : {}),
      },
      select: {
        id: true,
        subject: true,
        answeredAt: true,
        resolutionNote: true,
        answeredByAgent: {
          select: {
            id: true,
            name: true,
          },
        },
      },
      orderBy: {
        answeredAt: "desc",
      },
    });

    const agentOptions = user.isAdmin
      ? await prisma.agent.findMany({
          select: {
            id: true,
            name: true,
            isActive: true,
          },
          orderBy: {
            name: "asc",
          },
        })
      : [];

    const noteTickets = tickets.filter((ticket) => Boolean(ticket.resolutionNote?.trim()));

    return NextResponse.json({
      filters: {
        from,
        to,
        agentId: agentIdFilter ?? null,
      },
      summary: {
        totalCases: noteTickets.length,
        casesWithNote: noteTickets.length,
      },
      tickets: noteTickets,
      agentOptions,
    });
  } catch (error) {
    console.error("Failed to fetch report cases", error);
    return NextResponse.json({ error: "Failed to load report." }, { status: 500 });
  }
};
