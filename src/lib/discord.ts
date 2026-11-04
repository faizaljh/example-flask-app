import { ChannelType, Client, DiscordAPIError, Events, GatewayIntentBits } from "discord.js";
import { TicketStatus } from "@prisma/client";
import { prisma } from "./prisma";
import { autoAssignTicket } from "./assign";
import { getSocketServer } from "./socket";

type DiscordRuntimeState = {
  started: boolean;
  activeClient: Client | null;
  activeConfigKey: string | null;
  isReconfiguring: boolean;
};

declare global {
  var __ticketDashboardDiscordRuntimeState: DiscordRuntimeState | undefined;
}

const runtimeState: DiscordRuntimeState =
  globalThis.__ticketDashboardDiscordRuntimeState ??
  (globalThis.__ticketDashboardDiscordRuntimeState = {
    started: false,
    activeClient: null,
    activeConfigKey: null,
    isReconfiguring: false,
  });

export type DiscordReloadResult = {
  success: boolean;
  message: string;
  error?: string;
};

export type DiscordBotStatus = {
  connected: boolean;
  configured: boolean;
  reloading: boolean;
  message: string;
};

type InprogReminderPayload = {
  ticketId: string;
  subject: string;
  link: string;
  agentId: string;
  agentName: string;
  occurredAt: string;
};

const getDiscordConfig = async () => {
  try {
    const settings = await prisma.settings.findMany({
      where: {
        key: {
          in: ["discord_bot_token", "discord_channel_id", "discord_webhook_url"],
        },
      },
    });

    const dbConfig = settings.reduce((acc, setting) => {
      acc[setting.key] = setting.value;
      return acc;
    }, {} as Record<string, string>);

    return {
      token: dbConfig.discord_bot_token,
      channelId: dbConfig.discord_channel_id,
      webhookUrl: dbConfig.discord_webhook_url,
    };
  } catch (error) {
    console.error("Error fetching Discord config from DB:", error);
    return {
      token: undefined,
      channelId: undefined,
      webhookUrl: undefined,
    };
  }
};

const extractTicketFromMessage = (content: string) => {
  const ticketMatch = content.match(/\[#\d+\s*-\s*(.+?)\]\((https?:\/\/[^)\s]+)\)/i);
  if (!ticketMatch) {
    return null;
  }

  return {
    subject: ticketMatch[1].trim() || "No subject",
    link: ticketMatch[2].trim(),
  };
};

const buildConfigKey = (token?: string, channelId?: string) => {
  return `${token ?? ""}::${channelId ?? ""}`;
};

const normalizeCustomEmoji = (value: string) => {
  const match = value.match(/^<(a?):([a-zA-Z0-9_]+):(\d+)>$/);
  if (!match) return value;
  const animated = match[1] === "a";
  const name = match[2];
  const id = match[3];
  return `${animated ? "a:" : ""}${name}:${id}`;
};

const buildEmojiCandidates = (value: string) => {
  const cleaned = value.trim();
  const withoutVariationSelectors = cleaned.replace(/[\uFE00-\uFE0F]/g, "");
  const customNormalized = normalizeCustomEmoji(cleaned);

  return Array.from(
    new Set([cleaned, withoutVariationSelectors, customNormalized].filter(Boolean))
  );
};

const reactToTicketWithEmoji = async (
  ticketId: string | undefined,
  ticketLink: string,
  emojiValue: string,
  context: string
) => {
  if (!runtimeState.activeClient || !runtimeState.started || !ticketLink || !emojiValue) {
    return;
  }

  const { channelId } = await getDiscordConfig();
  if (!channelId) {
    return;
  }

  try {
    const channel = await runtimeState.activeClient.channels.fetch(channelId);
    if (!channel || channel.type !== ChannelType.GuildText) {
      return;
    }

    let ticketMessage = null;

    if (ticketId) {
      const ticket = await prisma.ticket.findUnique({
        where: { id: ticketId },
        select: { discordMessageId: true },
      });

      if (ticket?.discordMessageId) {
        try {
          ticketMessage = await channel.messages.fetch(ticket.discordMessageId);
        } catch {
          ticketMessage = null;
        }
      }
    }

    if (!ticketMessage) {
      const messages = await channel.messages.fetch({ limit: 100 });
      ticketMessage = messages.find((msg) => (msg.content ?? "").includes(ticketLink)) ?? null;
    }

    if (!ticketMessage) {
      return;
    }

    const candidates = buildEmojiCandidates(emojiValue);

    let reacted = false;
    for (const candidate of candidates) {
      try {
        await ticketMessage.react(candidate);
        reacted = true;
        break;
      } catch (error) {
        const isUnknownEmoji = error instanceof DiscordAPIError && error.code === 10014;
        if (!isUnknownEmoji) {
          throw error;
        }
      }
    }

    if (!reacted) {
      console.warn(`Skipped invalid reaction emoji (${context}): ${emojiValue}`);
    }
  } catch (error) {
    console.error(`Failed to react ticket (${context}):`, error);
  }
};

export const reactToAssignedTicket = async (
  ticketLink: string,
  agentId: string,
  ticketId?: string
) => {
  if (!runtimeState.activeClient || !runtimeState.started || !ticketLink || !agentId) {
    return;
  }

  const agent = await prisma.agent.findUnique({
    where: { id: agentId },
    select: { reactionEmoji: true },
  });

  const emoji = agent?.reactionEmoji?.trim();
  if (!emoji) {
    return;
  }

  await reactToTicketWithEmoji(ticketId, ticketLink, emoji, `assigned agent ${agentId}`);
};

export const reactToAnsweredTicket = async (ticketLink: string, ticketId?: string) => {
  if (!ticketLink) {
    return;
  }

  await reactToTicketWithEmoji(ticketId, ticketLink, "✅", "answered");
};

const parseDepartmentChannels = (raw: string | null | undefined) => {
  if (!raw) {
    return {} as Record<string, string>;
  }

  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return Object.entries(parsed).reduce((acc, [key, value]) => {
      if (typeof value === "string" && value.trim()) {
        acc[key.trim()] = value.trim();
      }
      return acc;
    }, {} as Record<string, string>);
  } catch {
    return {} as Record<string, string>;
  }
};

const sendInprogReminderToDiscord = async (
  channelId: string,
  payload: InprogReminderPayload
) => {
  if (!runtimeState.activeClient || !runtimeState.started) {
    return;
  }

  try {
    const channel = await runtimeState.activeClient.channels.fetch(channelId);
    if (!channel || channel.type !== ChannelType.GuildText) {
      return;
    }

    await channel.send({
      content: [
        "**In-Progress Ticket Reminder**",
        `Ticket [#${payload.ticketId} - ${payload.subject}](${payload.link}) appeared again while still **INPROG**.`,
        `Agent: **${payload.agentName}**`,
      ].join("\n"),
    });
  } catch (error) {
    console.error("Failed to send INPROG reminder to Discord:", error);
  }
};

export const sendTransferToDepartmentByBot = async ({
  department,
  ticketId,
  subject,
  link,
  fromAgent,
  note,
}: {
  department: string;
  ticketId: string;
  subject: string;
  link: string;
  fromAgent?: string | null;
  note?: string;
}) => {
  const settings = await prisma.settings.findMany({
    where: {
      key: {
        in: ["department_channels", "discord_channel_id", "discord_bot_token"],
      },
    },
  });

  const settingsByKey = settings.reduce((acc, setting) => {
    acc[setting.key] = setting.value;
    return acc;
  }, {} as Record<string, string>);

  const departmentChannels = parseDepartmentChannels(settingsByKey.department_channels);
  const targetChannelId = departmentChannels[department] || settingsByKey.discord_channel_id;
  const botToken = settingsByKey.discord_bot_token;

  if (!targetChannelId) {
    return {
      ok: false,
      error:
        "Target channel untuk departemen tidak ditemukan. Set department_channels atau discord_channel_id.",
    };
  }

  if (!botToken) {
    return {
      ok: false,
      error: "discord_bot_token belum dikonfigurasi",
    };
  }

  const contentLines = [
    `**Transfer To Department: ${department}**`,
    `Ticket: [#${ticketId} - ${subject}](${link})`,
    `From Agent: ${fromAgent ?? "Unassigned"}`,
  ];

  if (note?.trim()) {
    contentLines.push(`Note: ${note.trim()}`);
  }

  const messageContent = contentLines.join("\n");

  try {
    if (runtimeState.activeClient && runtimeState.started) {
      const channel = await runtimeState.activeClient.channels.fetch(targetChannelId);
      if (!channel || channel.type !== ChannelType.GuildText) {
        return {
          ok: false,
          error: "Target channel bukan text channel",
        };
      }

      await channel.send({ content: messageContent });
      return { ok: true };
    }

    const response = await fetch(`https://discord.com/api/v10/channels/${targetChannelId}/messages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bot ${botToken}`,
      },
      body: JSON.stringify({ content: messageContent }),
    });

    if (!response.ok) {
      const detail = await response.text();
      return {
        ok: false,
        error: `Gagal kirim pesan transfer via bot API: ${detail}`,
      };
    }

    return { ok: true };
  } catch (error) {
    console.error("Failed to send transfer by bot:", error);
    return {
      ok: false,
      error: "Gagal kirim pesan transfer via bot",
    };
  }
};

const stopDiscordBot = () => {
  if (runtimeState.activeClient) {
    runtimeState.activeClient.destroy();
    runtimeState.activeClient = null;
  }
  runtimeState.started = false;
  runtimeState.activeConfigKey = null;
};

const applyDiscordConfig = async (forceReconnect = false): Promise<DiscordReloadResult> => {
  if (runtimeState.isReconfiguring) {
    return {
      success: false,
      message: "Discord bot is currently reloading. Please try again.",
      error: "Reload already in progress",
    };
  }

  runtimeState.isReconfiguring = true;
  try {
    const config = await getDiscordConfig();
    const { token, channelId } = config;

    if (!token || !channelId) {
      if (runtimeState.activeClient) {
        stopDiscordBot();
      }
      console.warn("Discord bot is disabled. Missing discord_bot_token or discord_channel_id in settings.");
      return {
        success: false,
        message: "Discord bot is disabled. Missing token or channel ID.",
        error: "Missing discord_bot_token or discord_channel_id",
      };
    }

    const nextConfigKey = buildConfigKey(token, channelId);
    if (!forceReconnect && runtimeState.activeClient && runtimeState.activeConfigKey === nextConfigKey) {
      return {
        success: true,
        message: "Discord bot is already connected.",
      };
    }

    if (runtimeState.activeClient) {
      stopDiscordBot();
    }

    const client = new Client({
      intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
      ],
    });

    client.once(Events.ClientReady, () => {
      runtimeState.started = true;
      console.log("Discord bot connected.");
    });

    client.on(Events.MessageCreate, async (message) => {
      if (message.author.bot && !message.webhookId) return;
      if (message.channelId !== channelId) return;

      const extracted = extractTicketFromMessage(message.content ?? "");
      if (!extracted?.link) return;

      const { subject, link } = extracted;

      const existingInprogTicket = await prisma.ticket.findFirst({
        where: {
          link,
          status: TicketStatus.INPROG,
          assignedAgentId: { not: null },
        },
        include: {
          assignedAgent: {
            select: {
              id: true,
              name: true,
            },
          },
        },
        orderBy: {
          createdAt: "desc",
        },
      });

      if (existingInprogTicket?.assignedAgent) {
        const reminderPayload: InprogReminderPayload = {
          ticketId: existingInprogTicket.id,
          subject: existingInprogTicket.subject,
          link: existingInprogTicket.link,
          agentId: existingInprogTicket.assignedAgent.id,
          agentName: existingInprogTicket.assignedAgent.name,
          occurredAt: new Date().toISOString(),
        };

        await sendInprogReminderToDiscord(channelId, reminderPayload);

        const io = getSocketServer();
        io?.emit("ticket:inprog-reminder", reminderPayload);
        return;
      }

      const created = await prisma.ticket.create({
        data: {
          subject,
          link,
          discordMessageId: message.id,
          status: TicketStatus.NEW,
        },
      });

      const assignedTicket = await autoAssignTicket(created.id);

      if (assignedTicket?.assignedAgentId) {
        await reactToAssignedTicket(link, assignedTicket.assignedAgentId, created.id);
      }

      const io = getSocketServer();
      io?.emit("tickets:updated");
    });

    await client.login(token);
    runtimeState.activeClient = client;
    runtimeState.activeConfigKey = nextConfigKey;

    return {
      success: true,
      message: "Discord bot connected successfully.",
    };
  } catch (error) {
    console.error("Discord bot login failed:", error);
    stopDiscordBot();

    return {
      success: false,
      message: "Failed to reload Discord bot.",
      error: error instanceof Error ? error.message : "Unknown Discord login error",
    };
  } finally {
    runtimeState.isReconfiguring = false;
  }
};

export const startDiscordBot = async () => {
  if (runtimeState.started) return;
  const result = await applyDiscordConfig(false);
  if (!result.success) {
    console.warn("Discord bot start skipped:", result.error ?? result.message);
  }
};

export const reloadDiscordBot = async () => {
  return applyDiscordConfig(true);
};

export const getDiscordBotStatus = async (): Promise<DiscordBotStatus> => {
  const { token, channelId } = await getDiscordConfig();
  const configured = Boolean(token && channelId);
  const connected = Boolean(runtimeState.activeClient && runtimeState.started);

  if (!configured) {
    return {
      connected: false,
      configured: false,
      reloading: runtimeState.isReconfiguring,
      message: "Discord bot belum dikonfigurasi.",
    };
  }

  if (runtimeState.isReconfiguring) {
    return {
      connected,
      configured: true,
      reloading: true,
      message: "Discord bot sedang memuat ulang konfigurasi.",
    };
  }

  return {
    connected,
    configured: true,
    reloading: false,
    message: connected ? "Discord bot terhubung." : "Discord bot tidak terhubung.",
  };
};
