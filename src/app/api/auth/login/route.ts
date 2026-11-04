import { compare } from "bcryptjs";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createSessionToken } from "@/lib/auth-session";

export const POST = async (req: Request) => {
  const body = await req.json();
  const username = typeof body?.username === "string" ? body.username.trim() : "";
  const password = typeof body?.password === "string" ? body.password : "";

  if (!username || !password) {
    return NextResponse.json({ error: "Username dan password wajib" }, { status: 400 });
  }

  const user = await prisma.user.findUnique({
    where: { username },
    include: { agent: true },
  });

  if (!user) {
    return NextResponse.json({ error: "Kredensial salah" }, { status: 401 });
  }

  const isValid = await compare(password, user.passwordHash);
  if (!isValid) {
    return NextResponse.json({ error: "Kredensial salah" }, { status: 401 });
  }

  const agent = await prisma.agent.update({
    where: { id: user.agentId },
    data: { isActive: false },
  });

  const token = createSessionToken({
    userId: user.id,
    username: user.username,
    agentId: user.agentId,
    agentName: agent.name,
    isAdmin: user.isAdmin,
  });

  return NextResponse.json({
    agent,
    isAdmin: user.isAdmin,
    username: user.username,
    token,
  });
};
