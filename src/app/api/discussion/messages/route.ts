import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";
import { getSocketServer } from "@/lib/socket";
import { prisma } from "@/lib/prisma";

const MAX_MESSAGE_LENGTH = 500;
const MAX_STORED_MESSAGES = 200;
const MAX_ATTACHMENTS = 5;
const CONTENT_PAYLOAD_PREFIX = "__CHATJSON__";

type DiscussionAttachmentPayload = {
  name: string;
  url: string;
  mimeType: string;
  size: number;
};

type DiscussionReplyPayload = {
  messageId: string;
  agentName: string;
  content: string;
  createdAt: string;
};

type DiscussionTicketReferencePayload = {
  id: string;
  subject: string;
  link: string;
  status: string;
};

type DiscussionMessagePayload = {
  id: string;
  agentName: string;
  content: string;
  isRead: boolean;
  mentionedAgentNames: string[];
  attachments: DiscussionAttachmentPayload[];
  replyTo: DiscussionReplyPayload | null;
  ticketReferences: DiscussionTicketReferencePayload[];
  createdAt: string;
};

type StoredContentPayload = {
  text: string;
  attachments: DiscussionAttachmentPayload[];
  replyTo: DiscussionReplyPayload | null;
  ticketReferences: DiscussionTicketReferencePayload[];
};

const parseStoredContent = (rawContent: string): StoredContentPayload => {
  if (!rawContent.startsWith(CONTENT_PAYLOAD_PREFIX)) {
    return {
      text: rawContent,
      attachments: [],
      replyTo: null,
      ticketReferences: [],
    };
  }

  const payloadText = rawContent.slice(CONTENT_PAYLOAD_PREFIX.length);
  try {
    const parsed = JSON.parse(payloadText) as {
      text?: unknown;
      attachments?: unknown;
      replyTo?: unknown;
      ticketReferences?: unknown;
    };

    const text = typeof parsed?.text === "string" ? parsed.text : "";
    const attachments = Array.isArray(parsed?.attachments)
      ? parsed.attachments
          .map((item) => {
            const candidate = item as {
              name?: unknown;
              url?: unknown;
              mimeType?: unknown;
              size?: unknown;
            };

            if (
              typeof candidate?.name !== "string" ||
              typeof candidate?.url !== "string" ||
              typeof candidate?.mimeType !== "string" ||
              typeof candidate?.size !== "number"
            ) {
              return null;
            }

            return {
              name: candidate.name,
              url: candidate.url,
              mimeType: candidate.mimeType,
              size: candidate.size,
            } satisfies DiscussionAttachmentPayload;
          })
          .filter((item): item is DiscussionAttachmentPayload => item !== null)
      : [];

    const replyCandidate = parsed?.replyTo as {
      messageId?: unknown;
      agentName?: unknown;
      content?: unknown;
      createdAt?: unknown;
    };

    const replyTo =
      replyCandidate &&
      typeof replyCandidate.messageId === "string" &&
      typeof replyCandidate.agentName === "string" &&
      typeof replyCandidate.content === "string" &&
      typeof replyCandidate.createdAt === "string"
        ? {
            messageId: replyCandidate.messageId,
            agentName: replyCandidate.agentName,
            content: replyCandidate.content,
            createdAt: replyCandidate.createdAt,
          }
        : null;

    const ticketReferences = Array.isArray(parsed?.ticketReferences)
      ? parsed.ticketReferences
          .map((item) => {
            const candidate = item as {
              id?: unknown;
              subject?: unknown;
              link?: unknown;
              status?: unknown;
            };

            if (
              typeof candidate?.id !== "string" ||
              typeof candidate?.subject !== "string" ||
              typeof candidate?.link !== "string" ||
              typeof candidate?.status !== "string"
            ) {
              return null;
            }

            return {
              id: candidate.id,
              subject: candidate.subject,
              link: candidate.link,
              status: candidate.status,
            } satisfies DiscussionTicketReferencePayload;
          })
          .filter((item): item is DiscussionTicketReferencePayload => item !== null)
      : [];

    return {
      text,
      attachments,
      replyTo,
      ticketReferences,
    };
  } catch {
    return {
      text: rawContent,
      attachments: [],
      replyTo: null,
      ticketReferences: [],
    };
  }
};

const encodeStoredContent = (
  text: string,
  attachments: DiscussionAttachmentPayload[],
  replyTo: DiscussionReplyPayload | null,
  ticketReferences: DiscussionTicketReferencePayload[]
): string => {
  return `${CONTENT_PAYLOAD_PREFIX}${JSON.stringify({ text, attachments, replyTo, ticketReferences })}`;
};

const normalizeAttachments = (raw: unknown): DiscussionAttachmentPayload[] => {
  if (!Array.isArray(raw)) {
    return [];
  }

  return raw
    .map((item) => {
      const candidate = item as {
        name?: unknown;
        url?: unknown;
        mimeType?: unknown;
        size?: unknown;
      };

      if (
        typeof candidate?.name !== "string" ||
        typeof candidate?.url !== "string" ||
        typeof candidate?.mimeType !== "string" ||
        typeof candidate?.size !== "number"
      ) {
        return null;
      }

      return {
        name: candidate.name.trim(),
        url: candidate.url.trim(),
        mimeType: candidate.mimeType.trim(),
        size: candidate.size,
      } satisfies DiscussionAttachmentPayload;
    })
    .filter((item): item is DiscussionAttachmentPayload => {
      return (
        item !== null &&
        Boolean(item.name) &&
        item.url.startsWith("/uploads/discussion/") &&
        Boolean(item.mimeType) &&
        Number.isFinite(item.size) &&
        item.size > 0
      );
    })
    .slice(0, MAX_ATTACHMENTS);
};

const toPayload = (message: {
  id: string;
  agentName: string;
  content: string;
  isRead: boolean;
  mentionedAgentNames: string;
  createdAt: Date;
}): DiscussionMessagePayload => {
  const parsedContent = parseStoredContent(message.content);

  return {
    id: message.id,
    agentName: message.agentName,
    content: parsedContent.text,
    isRead: message.isRead,
    mentionedAgentNames: JSON.parse(message.mentionedAgentNames || "[]"),
    attachments: parsedContent.attachments,
    replyTo: parsedContent.replyTo,
    ticketReferences: parsedContent.ticketReferences,
    createdAt: message.createdAt.toISOString(),
  };
};

const normalizeContent = (raw: unknown) => {
  if (typeof raw !== "string") {
    return "";
  }

  return raw.trim();
};

const extractMentions = (content: string): string[] => {
  const mentionRegex = /@([a-zA-Z0-9_-]+)/g;
  const matches = content.match(mentionRegex) ?? [];
  return [...new Set(matches.map((m) => m.slice(1)))];
};

export const GET = async (request: Request) => {
  const user = await getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const latestMessages = await prisma.discussionMessage.findMany({
    orderBy: { createdAt: "desc" },
    take: MAX_STORED_MESSAGES,
  });

  const messages = latestMessages.reverse().map(toPayload);
  return NextResponse.json({ messages });
};

export const POST = async (request: Request) => {
  const user = await getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const content = normalizeContent(body?.content);
  const attachments = normalizeAttachments(body?.attachments);
  const replyToMessageId = typeof body?.replyToMessageId === "string" ? body.replyToMessageId.trim() : "";
  const rawTicketIds: unknown[] = Array.isArray(body?.ticketIds) ? body.ticketIds : [];
  const ticketIds: string[] = [
    ...new Set(rawTicketIds.filter((item: unknown): item is string => typeof item === "string")),
  ].slice(0, 5);

  if (!content && attachments.length === 0 && !replyToMessageId && ticketIds.length === 0) {
    return NextResponse.json({ error: "Message cannot be empty." }, { status: 400 });
  }

  if (content.length > MAX_MESSAGE_LENGTH) {
    return NextResponse.json(
      { error: `Message cannot exceed ${MAX_MESSAGE_LENGTH} characters.` },
      { status: 400 }
    );
  }

  let replyTo: DiscussionReplyPayload | null = null;
  if (replyToMessageId) {
    const repliedMessage = await prisma.discussionMessage.findUnique({
      where: { id: replyToMessageId },
      select: {
        id: true,
        agentName: true,
        content: true,
        createdAt: true,
      },
    });

    if (!repliedMessage) {
      return NextResponse.json({ error: "Reply target message not found." }, { status: 400 });
    }

    const repliedContent = parseStoredContent(repliedMessage.content);
    replyTo = {
      messageId: repliedMessage.id,
      agentName: repliedMessage.agentName,
      content: repliedContent.text || "(attachment)",
      createdAt: repliedMessage.createdAt.toISOString(),
    };
  }

  let ticketReferences: DiscussionTicketReferencePayload[] = [];
  if (ticketIds.length > 0) {
    const tickets = await prisma.ticket.findMany({
      where: {
        id: {
          in: ticketIds,
        },
      },
      select: {
        id: true,
        subject: true,
        link: true,
        status: true,
      },
    });

    ticketReferences = tickets.map((ticket) => ({
      id: ticket.id,
      subject: ticket.subject,
      link: ticket.link,
      status: ticket.status,
    }));
  }

  const mentions = extractMentions(content);

  const savedMessage = await prisma.discussionMessage.create({
    data: {
      agentName: user.agent.name,
      content: encodeStoredContent(content, attachments, replyTo, ticketReferences),
      mentionedAgentNames: JSON.stringify(mentions),
    },
  });

  const message = toPayload(savedMessage);

  const latestIds = (
    await prisma.discussionMessage.findMany({
      select: { id: true },
      orderBy: { createdAt: "desc" },
      take: MAX_STORED_MESSAGES,
    })
  ).map((item) => item.id);

  await prisma.discussionMessage.deleteMany({
    where: {
      id: {
        notIn: latestIds,
      },
    },
  });

  try {
    const io = getSocketServer();
    io?.emit("discussion:new-message", message);

    if (mentions.length > 0) {
      io?.emit("discussion:user-mentioned", {
        messageId: message.id,
        senderName: user.agent.name,
        mentionedAgents: mentions,
        content: content || attachments.map((attachment) => attachment.name).join(", "),
      });
    }
  } catch (error) {
    console.error("Socket.IO discussion emit error:", error);
  }

  return NextResponse.json({ message }, { status: 201 });
};

export const PATCH = async (request: Request) => {
  const user = await getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const messageId = typeof body?.messageId === "string" ? body.messageId : "";

  if (!messageId) {
    return NextResponse.json({ error: "Message ID is required." }, { status: 400 });
  }

  const updated = await prisma.discussionMessage.update({
    where: { id: messageId },
    data: { isRead: true },
  });

  return NextResponse.json({ message: toPayload(updated) });
};
