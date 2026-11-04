import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedUser, requireAdmin } from "@/lib/auth";

const allowedStatuses = new Set(["PENDING", "IN_REVIEW", "IN_PROGRESS", "DONE", "REJECTED"]);

type FeedbackDelegate = {
  findMany: (args: unknown) => Promise<unknown[]>;
  findUnique: (args: unknown) => Promise<unknown | null>;
  update: (args: unknown) => Promise<unknown>;
};

type FeedbackStatusHistoryDelegate = {
  create: (args: unknown) => Promise<unknown>;
};

export const GET = async (request: Request) => {
  const unauthorized = await requireAdmin(request);
  if (unauthorized) {
    return unauthorized;
  }

  const feedbacks = await (prisma as unknown as { feedback: FeedbackDelegate }).feedback.findMany({
    include: {
      author: {
        select: {
          id: true,
          username: true,
          agent: {
            select: {
              name: true,
            },
          },
        },
      },
      handledBy: {
        select: {
          id: true,
          username: true,
        },
      },
      statusHistory: {
        include: {
          changedBy: {
            select: {
              username: true,
              agent: {
                select: {
                  name: true,
                },
              },
            },
          },
        },
        orderBy: { changedAt: "desc" },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({ feedbacks });
};

export const PATCH = async (request: Request) => {
  const unauthorized = await requireAdmin(request);
  if (unauthorized) {
    return unauthorized;
  }

  const admin = await getAuthenticatedUser(request);
  if (!admin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json();
  const id = typeof body?.id === "string" ? body.id.trim() : "";
  const status = typeof body?.status === "string" ? body.status.trim() : "";
  const adminNote = typeof body?.adminNote === "string" ? body.adminNote.trim() : "";

  if (!id || !status) {
    return NextResponse.json({ error: "Feedback id and status are required." }, { status: 400 });
  }

  if (!allowedStatuses.has(status)) {
    return NextResponse.json({ error: "Invalid feedback status." }, { status: 400 });
  }

  const existing = await (prisma as unknown as { feedback: FeedbackDelegate }).feedback.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "Feedback not found." }, { status: 404 });
  }

  const previousStatus = (existing as { status: string }).status;
  
  const feedback = await (prisma as unknown as { feedback: FeedbackDelegate }).feedback.update({
    where: { id },
    data: {
      status: status as "PENDING" | "IN_REVIEW" | "IN_PROGRESS" | "DONE" | "REJECTED",
      adminNote: adminNote || null,
      handledById: admin.id,
    },
    include: {
      author: {
        select: {
          id: true,
          username: true,
          agent: {
            select: {
              name: true,
            },
          },
        },
      },
      handledBy: {
        select: {
          id: true,
          username: true,
        },
      },
      statusHistory: {
        include: {
          changedBy: {
            select: {
              username: true,
              agent: {
                select: {
                  name: true,
                },
              },
            },
          },
        },
        orderBy: { changedAt: "desc" },
      },
    },
  });

  // Record status change in history only if status actually changed
  if (previousStatus !== status) {
    await (prisma as unknown as { feedbackStatusHistory: FeedbackStatusHistoryDelegate }).feedbackStatusHistory.create({
      data: {
        feedbackId: id,
        previousStatus: previousStatus as "PENDING" | "IN_REVIEW" | "IN_PROGRESS" | "DONE" | "REJECTED",
        newStatus: status as "PENDING" | "IN_REVIEW" | "IN_PROGRESS" | "DONE" | "REJECTED",
        changedById: admin.id,
      },
    });
  }

  return NextResponse.json({ feedback });
};
