import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

const getTodayBounds = () => {
  const now = new Date();
  const todayKey = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);

  return {
    start: new Date(`${todayKey}T00:00:00+07:00`),
    end: new Date(`${todayKey}T23:59:59.999+07:00`),
  };
};

export const GET = async (request: Request) => {
  const url = new URL(request.url);
  const createdFrom = url.searchParams.get("createdFrom");
  const createdTo = url.searchParams.get("createdTo");
  const hasExplicitDateRange = Boolean(createdFrom || createdTo);

  const fallbackBounds = getTodayBounds();
  const fromDate = createdFrom ? new Date(`${createdFrom}T00:00:00+07:00`) : fallbackBounds.start;
  const toDate = createdTo ? new Date(`${createdTo}T23:59:59.999+07:00`) : fallbackBounds.end;

  const tickets = await prisma.ticket.findMany({
    where: hasExplicitDateRange
      ? {
          createdAt: {
            gte: fromDate,
            lte: toDate,
          },
        }
      : {
          OR: [
            {
              createdAt: {
                gte: fromDate,
                lte: toDate,
              },
            },
            { status: "INPROG" },
          ],
        },
    orderBy: { createdAt: "desc" },
    include: { assignedAgent: true },
  });

  return NextResponse.json({ tickets });
};
