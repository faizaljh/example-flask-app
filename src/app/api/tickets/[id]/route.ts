import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSocketServer } from "@/lib/socket";
import { reactToAnsweredTicket, reactToAssignedTicket } from "@/lib/discord";

export const PATCH = async (req: NextRequest, { params }: { params: Promise<{ id: string }> }) => {
  const { id: ticketId } = await params;
  const body = await req.json();
  const status = body?.status as string | undefined;
  const assignedAgentId = body?.assignedAgentId as string | null | undefined;
  const resolutionNoteRaw = body?.resolutionNote;
  const resolutionNote =
    typeof resolutionNoteRaw === "string" ? resolutionNoteRaw.trim() : undefined;

  if (!ticketId) {
    return NextResponse.json({ error: "Ticket ID is required" }, { status: 400 });
  }

  // At least one of status or assignedAgentId must be provided
  if (!status && assignedAgentId === undefined) {
    return NextResponse.json({ error: "Status or assignedAgentId is required" }, { status: 400 });
  }

  if (status) {
    const validStatuses = ["NEW", "ASSIGNED", "INPROG", "CHECKING", "ANSWERED"];
    if (!validStatuses.includes(status)) {
      return NextResponse.json(
        { error: `Invalid status. Must be one of: ${validStatuses.join(", ")}` },
        { status: 400 }
      );
    }
  }

  const ticket = await prisma.ticket.findUnique({
    where: { id: ticketId },
    include: { assignedAgent: true },
  });

  if (!ticket) {
    return NextResponse.json({ error: "Ticket not found" }, { status: 404 });
  }

  const newStatus = status ?? ticket.status;
  const nextAnsweredByAgentId =
    newStatus === "ANSWERED"
      ? (ticket.assignedAgentId ?? ticket.answeredByAgentId ?? null)
      : ticket.answeredByAgentId;

  // Build update data
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const updateData: Record<string, any> = {
    status: newStatus,
    assignedAt: (newStatus === "ASSIGNED" || newStatus === "INPROG") && !ticket.assignedAt ? new Date() : ticket.assignedAt,
    answeredAt: newStatus === "ANSWERED" && !ticket.answeredAt ? new Date() : ticket.answeredAt,
    answeredByAgentId: nextAnsweredByAgentId,
  };

  if (newStatus === "ANSWERED" && resolutionNote !== undefined) {
    updateData.resolutionNote = resolutionNote || null;
  }

  // Handle agent reassignment
  if (assignedAgentId !== undefined) {
    if (assignedAgentId === null) {
      // Unassign: clear agent and set status to NEW
      updateData.assignedAgentId = null;
      updateData.status = "NEW";
      updateData.assignedAt = null;
    } else {
      // Reassign to a different agent
      const agent = await prisma.agent.findUnique({ where: { id: assignedAgentId } });
      if (!agent) {
        return NextResponse.json({ error: "Agent not found" }, { status: 404 });
      }
      updateData.assignedAgentId = assignedAgentId;
      // If currently NEW/unassigned, set to ASSIGNED
      if (newStatus === "NEW") {
        updateData.status = "ASSIGNED";
      }
      updateData.assignedAt = new Date();
    }
  }

  // If status is set to NEW explicitly, also clear the agent
  if (status === "NEW" && assignedAgentId === undefined) {
    updateData.assignedAgentId = null;
    updateData.assignedAt = null;
  }

  const updatedTicket = await prisma.ticket.update({
    where: { id: ticketId },
    data: updateData,
    include: { assignedAgent: true },
  });

  // Create assignment record if agent was assigned
  if (assignedAgentId && assignedAgentId !== ticket.assignedAgentId) {
    await prisma.assignment.create({
      data: {
        ticketId,
        agentId: assignedAgentId,
      },
    });

    await reactToAssignedTicket(ticket.link, assignedAgentId, ticketId);
  }

  if (status === "ANSWERED" && ticket.status !== "ANSWERED") {
    await reactToAnsweredTicket(ticket.link, ticketId);
  }

  // Emit socket event to notify clients
  try {
    const io = getSocketServer();
    if (io) {
      io.emit("tickets:updated");
    }
  } catch (error) {
    console.error("Socket.IO emit error:", error);
  }

  return NextResponse.json({ ticket: updatedTicket });
};
