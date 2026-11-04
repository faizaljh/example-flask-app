import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { readSessionFromRequest } from "@/lib/auth-session";

export const getAuthenticatedUser = async (request: Request) => {
  const session = readSessionFromRequest(request);
  if (!session) {
    return null;
  }

  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    include: { agent: true },
  });

  if (!user) {
    return null;
  }

  return user;
};

export const requireAdmin = async (request: Request) => {
  const user = await getAuthenticatedUser(request);
  if (!user || !user.isAdmin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return null;
};
