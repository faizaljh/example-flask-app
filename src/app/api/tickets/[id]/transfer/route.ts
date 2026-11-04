import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSocketServer } from "@/lib/socket";
import { sendTransferToDepartmentByBot } from "@/lib/discord";

export const POST = async (
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) => {
  const { id: ticketId } = await params;
  const body = await req.json();
  const department = typeof body?.department === "string" ? body.department.trim() : "";
  const note = typeof body?.note === "string" ? body.note.trim() : "";

  if (!ticketId) {
    return NextResponse.json({ error: "Ticket ID is required" }, { status: 400 });
  }

  if (!department) {
    return NextResponse.json({ error: "Department is required" }, { status: 400 });
  }

  const ticket = await prisma.ticket.findUnique({
    where: { id: ticketId },
    include: { assignedAgent: true },
  });

  if (!ticket) {
    return NextResponse.json({ error: "Ticket not found" }, { status: 404 });
  }

  const sendResult = await sendTransferToDepartmentByBot({
    department,
    ticketId: ticket.id,
    subject: ticket.subject,
    link: ticket.link,
    fromAgent: ticket.assignedAgent?.name,
    note,
  });

  if (!sendResult.ok) {
    return NextResponse.json(
      {
        error: sendResult.error ?? "Gagal mengirim transfer ke channel departemen via bot.",
      },
      { status: 400 }
    );
  }

  await prisma.ticket.update({
    where: { id: ticket.id },
    data: {
      status: "ANSWERED",
      assignedAgentId: null,
      assignedAt: null,
      answeredAt: new Date(),
      answeredByAgentId: ticket.assignedAgentId ?? ticket.answeredByAgentId ?? null,
    },
  });

  try {
    const io = getSocketServer();
    io?.emit("tickets:updated");
  } catch (error) {
    console.error("Socket.IO emit error:", error);
  }

  return NextResponse.json({ ok: true });
};
