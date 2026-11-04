import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const GET = async (request: Request) => {
  const user = await getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const unreadCount = await prisma.discussionMessage.count({
    where: {
      isRead: false,
      NOT: {
        agentName: user.agent.name,
      },
    },
  });

  const mentionUnreadCount = await prisma.discussionMessage.count({
    where: {
      isRead: false,
      mentionedAgentNames: {
        contains: `"${user.agent.name}"`,
      },
      NOT: {
        agentName: user.agent.name,
      },
    },
  });

  return NextResponse.json({ unreadCount, mentionUnreadCount });
};
