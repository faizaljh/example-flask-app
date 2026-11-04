import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth";

export const DELETE = async (request: Request) => {
  const unauthorized = await requireAdmin(request);
  if (unauthorized) {
    return unauthorized;
  }

  try {
    // Delete assignments first (they have foreign key to tickets)
    await prisma.assignment.deleteMany({});
    
    // Then delete tickets
    const deletedCount = await prisma.ticket.deleteMany({});
    return NextResponse.json({ success: true, deletedCount: deletedCount.count });
  } catch (error) {
    console.error("Failed to delete tickets:", error);
    return NextResponse.json(
      { error: "Failed to delete tickets" },
      { status: 500 }
    );
  }
};
