import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSocketServer } from "@/lib/socket";
import { reactToAssignedTicket } from "@/lib/discord";

export const GET = async (req: NextRequest) => {
  const name = req.nextUrl.searchParams.get("name");

  if (name) {
    const agent = await prisma.agent.findUnique({
      where: { name },
    });

    return NextResponse.json({ agent });
  }

  const agents = await prisma.agent.findMany({
    orderBy: { createdAt: "asc" },
  });

  return NextResponse.json({ agents });
};

export const POST = async (req: Request) => {
  const body = await req.json();
  const name = typeof body?.name === "string" ? body.name.trim() : "";

  if (!name) {
    return NextResponse.json({ error: "Name is required" }, { status: 400 });
  }

  const existing = await prisma.agent.findUnique({
    where: { name },
  });

  if (existing) {
    return NextResponse.json({ agent: existing });
  }

  const agent = await prisma.agent.create({
    data: { name },
  });

  return NextResponse.json({ agent });
};

export const PATCH = async (req: Request) => {
  const body = await req.json();
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  const isActive = typeof body?.isActive === "boolean" ? body.isActive : null;
  const reactionEmoji = typeof body?.reactionEmoji === "string" ? body.reactionEmoji.trim() : undefined;

  if (!name || (isActive === null && reactionEmoji === undefined)) {
    return NextResponse.json(
      { error: "Name and at least one of isActive or reactionEmoji are required" },
      { status: 400 }
    );
  }

  const updateData: { isActive?: boolean; reactionEmoji?: string | null } = {};
  if (isActive !== null) {
    updateData.isActive = isActive;
  }
  if (reactionEmoji !== undefined) {
    updateData.reactionEmoji = reactionEmoji || null;
  }

  const agent = await prisma.agent.update({
    where: { name },
    data: updateData,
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

      // Create assignment record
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
      io.emit("agent:status-changed", { agentName: agent.name, isActive: agent.isActive });
    }
  } catch (error) {
    console.error("Socket.IO emit error:", error);
  }

  return NextResponse.json({ agent });
};
