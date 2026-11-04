import { hash } from "bcryptjs";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth";

export const GET = async (request: Request) => {
  const unauthorized = await requireAdmin(request);
  if (unauthorized) {
    return unauthorized;
  }

  const users = await prisma.user.findMany({
    include: { agent: true },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({ users });
};

export const POST = async (req: Request) => {
  const unauthorized = await requireAdmin(req);
  if (unauthorized) {
    return unauthorized;
  }

  const body = await req.json();
  const username = typeof body?.username === "string" ? body.username.trim() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  const agentName = typeof body?.agentName === "string" ? body.agentName.trim() : "";

  if (!username || !password || !agentName) {
    return NextResponse.json(
      { error: "Username, password, and agent name are required" },
      { status: 400 }
    );
  }

  const existingUser = await prisma.user.findUnique({
    where: { username },
  });

  if (existingUser) {
    return NextResponse.json({ error: "Username already exists" }, { status: 409 });
  }

  const agent = await prisma.agent.upsert({
    where: { name: agentName },
    update: {},
    create: { name: agentName, isActive: false },
  });

  const passwordHash = await hash(password, 10);

  const user = await prisma.user.create({
    data: {
      username,
      passwordHash,
      agentId: agent.id,
      isAdmin: false,
    },
    include: { agent: true },
  });

  return NextResponse.json({ user });
};
