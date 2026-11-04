import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedUser, requireAdmin } from "@/lib/auth";
import { getSocketServer } from "@/lib/socket";
import { reactToAssignedTicket } from "@/lib/discord";

export const GET = async (request: Request) => {
  const unauthorized = await requireAdmin(request);
  if (unauthorized) {
    return unauthorized;
  }

  const agents = await prisma.agent.findMany({
    select: {
      id: true,
      name: true,
      isActive: true,
      reactionEmoji: true,
      createdAt: true,
      user: {
        select: {
          username: true,
          isAdmin: true,
        },
      },
    },
    orderBy: { createdAt: "asc" },
  });

  return NextResponse.json({ agents });
};

export const PATCH = async (request: Request) => {
  const unauthorized = await requireAdmin(request);
  if (unauthorized) {
    return unauthorized;
  }

  const body = await request.json();
  const agentName = typeof body?.agentName === "string" ? body.agentName.trim() : "";
  const isActive = typeof body?.isActive === "boolean" ? body.isActive : null;

  if (!agentName || isActive === null) {
    return NextResponse.json(
      { error: "Agent name and isActive status are required" },
      { status: 400 }
    );
  }

  const agent = await prisma.agent.findUnique({
    where: { name: agentName },
  });

  if (!agent) {
    return NextResponse.json({ error: "Agent not found" }, { status: 404 });
  }

  // Get authenticated admin for logging
  const admin = await getAuthenticatedUser(request);
  if (!admin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const updatedAgent = await prisma.agent.update({
    where: { name: agentName },
    data: { isActive },
    include: {
      user: {
        select: {
          username: true,
          isAdmin: true,
        },
      },
    },
  });

  // Auto-assign NEW tickets when agent comes online
  if (isActive === true) {
    const newTickets = await prisma.ticket.findMany({
      where: { status: "NEW" },
      orderBy: { createdAt: "asc" },
    });

    for (const ticket of newTickets) {
      await prisma.ticket.update({
        where: { id: ticket.id },
        data: {
          status: "ASSIGNED",
          assignedAgentId: agent.id,
          assignedAt: new Date(),
        },
      });

      await prisma.assignment.create({
        data: {
          ticketId: ticket.id,
          agentId: agent.id,
        },
      });

      await reactToAssignedTicket(ticket.link, agent.id, ticket.id);
    }
  }

  // Emit Socket.IO events to notify all clients
  try {
    const io = getSocketServer();
    if (io) {
      io.emit("tickets:updated");
      io.emit("agent:status-changed", {
        agentName: updatedAgent.name,
        isActive: updatedAgent.isActive,
        changedBy: admin.username,
      });
    }
  } catch (error) {
    console.error("Socket.IO emit error:", error);
  }

  return NextResponse.json({ agent: updatedAgent });
};
