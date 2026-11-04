import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

const formatTicketMessage = (id: string, subject: string, link: string) => {
  return `:mailbox_with_mail: [#${id} - ${subject}](${link})`;
};

const getWebhookUrl = async () => {
  try {
    const setting = await prisma.settings.findUnique({
      where: { key: "discord_webhook_url" },
    });
    return setting?.value;
  } catch (error) {
    console.error("Error fetching webhook URL from DB:", error);
    return undefined;
  }
};

export const POST = async (req: Request) => {
  const body = await req.json();
  const id = typeof body?.id === "string" ? body.id.trim() : "";
  const subject = typeof body?.subject === "string" ? body.subject.trim() : "";
  const link = typeof body?.link === "string" ? body.link.trim() : "";

  if (!id || !subject || !link) {
    return NextResponse.json(
      { error: "id, subject, and link are required" },
      { status: 400 }
    );
  }

  const webhookUrl = await getWebhookUrl();
  if (!webhookUrl) {
    return NextResponse.json(
      { error: "discord_webhook_url is not configured in settings" },
      { status: 500 }
    );
  }

  const payload = {
    content: formatTicketMessage(id, subject, link),
  };

  const response = await fetch(webhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const text = await response.text();
    return NextResponse.json(
      { error: "Webhook request failed", detail: text },
      { status: 502 }
    );
  }

  return NextResponse.json({ ok: true });
};
