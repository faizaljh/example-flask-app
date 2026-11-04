import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { hash } from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth";

export const DELETE = async (req: NextRequest) => {
  const unauthorized = await requireAdmin(req);
  if (unauthorized) {
    return unauthorized;
  }

  const userId = req.nextUrl.searchParams.get("id");

  if (!userId) {
    return NextResponse.json({ error: "User ID is required" }, { status: 400 });
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
  });

  if (!user) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  await prisma.user.delete({
    where: { id: userId },
  });

  return NextResponse.json({ ok: true });
};

export const PATCH = async (req: Request) => {
  const unauthorized = await requireAdmin(req);
  if (unauthorized) {
    return unauthorized;
  }

  const body = await req.json();
  const userId = typeof body?.id === "string" ? body.id : "";
  const nextUsername = typeof body?.username === "string" ? body.username.trim() : undefined;
  const nextPassword = typeof body?.password === "string" ? body.password : undefined;
  const nextAgentName = typeof body?.agentName === "string" ? body.agentName.trim() : undefined;
  const nextIsAdmin = typeof body?.isAdmin === "boolean" ? body.isAdmin : undefined;

  if (!userId) {
    return NextResponse.json({ error: "User ID is required" }, { status: 400 });
  }

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  if (
    nextUsername === undefined &&
    nextPassword === undefined &&
    nextAgentName === undefined &&
    nextIsAdmin === undefined
  ) {
    return NextResponse.json(
      { error: "At least one field (username, password, agentName, isAdmin) is required" },
      { status: 400 }
    );
  }

  if (nextUsername !== undefined && !nextUsername) {
    return NextResponse.json({ error: "Username cannot be empty" }, { status: 400 });
  }

  if (nextPassword !== undefined && nextPassword.length < 6) {
    return NextResponse.json(
      { error: "Password must be at least 6 characters" },
      { status: 400 }
    );
  }

  if (nextAgentName !== undefined && !nextAgentName) {
    return NextResponse.json({ error: "Agent name cannot be empty" }, { status: 400 });
  }

  if (nextUsername && nextUsername !== user.username) {
    const existingUser = await prisma.user.findUnique({ where: { username: nextUsername } });
    if (existingUser) {
      return NextResponse.json({ error: "Username already exists" }, { status: 409 });
    }
  }

  let nextAgentId: string | undefined;
  if (nextAgentName && nextAgentName !== undefined) {
    const agent = await prisma.agent.upsert({
      where: { name: nextAgentName },
      update: { isActive: true },
      create: { name: nextAgentName, isActive: true },
    });
    nextAgentId = agent.id;
  }

  const passwordHash =
    nextPassword && nextPassword.length > 0 ? await hash(nextPassword, 10) : undefined;

  const updatedUser = await prisma.user.update({
    where: { id: userId },
    data: {
      username: nextUsername,
      passwordHash,
      agentId: nextAgentId,
      isAdmin: nextIsAdmin,
    },
    include: { agent: true },
  });

  return NextResponse.json({ user: updatedUser });
};
