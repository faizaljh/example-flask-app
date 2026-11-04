import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";

export const GET = async (request: Request) => {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) {
      return NextResponse.json({ authenticated: false }, { status: 401 });
    }

    return NextResponse.json({
      authenticated: true,
      user: {
        id: user.id,
        username: user.username,
        isAdmin: user.isAdmin,
        agent: {
          id: user.agent.id,
          name: user.agent.name,
        },
      },
    });
  } catch (error) {
    console.error("Error getting current auth user:", error);
    return NextResponse.json({ authenticated: false }, { status: 500 });
  }
};
