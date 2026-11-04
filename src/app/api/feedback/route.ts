import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedUser } from "@/lib/auth";

type FeedbackDelegate = {
  findMany: (args: unknown) => Promise<unknown[]>;
  create: (args: unknown) => Promise<unknown>;
};

export const GET = async (request: Request) => {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const feedbacks = await (prisma as unknown as { feedback: FeedbackDelegate }).feedback.findMany({
      where: { authorId: user.id },
      include: {
        handledBy: {
          select: {
            id: true,
            username: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({ feedbacks });
  } catch (error) {
    console.error("Failed to fetch feedbacks", error);
    return NextResponse.json({ error: "Failed to load feedback." }, { status: 500 });
  }
};

export const POST = async (request: Request) => {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const title = typeof body?.title === "string" ? body.title.trim() : "";
    const message = typeof body?.message === "string" ? body.message.trim() : "";

    if (!title || !message) {
      return NextResponse.json(
        { error: "Title and message are required." },
        { status: 400 }
      );
    }

    const feedback = await (prisma as unknown as { feedback: FeedbackDelegate }).feedback.create({
      data: {
        title,
        message,
        authorId: user.id,
      },
    });

    return NextResponse.json({ feedback }, { status: 201 });
  } catch (error) {
    console.error("Failed to create feedback", error);
    return NextResponse.json({ error: "Failed to submit feedback." }, { status: 500 });
  }
};
