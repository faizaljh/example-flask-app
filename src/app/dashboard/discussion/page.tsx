"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { io, type Socket } from "socket.io-client";
import { toast } from "react-toastify";
import {
  FileText,
  ImageIcon,
  Loader2,
  MessageCircle,
  Paperclip,
  Reply,
  Send,
  Ticket,
  UsersRound,
  X,
} from "lucide-react";
import Sidebar from "@/components/Sidebar";
import DashboardBreadcrumb from "@/components/DashboardBreadcrumb";
import { MentionText } from "@/components/MentionText";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Avatar, AvatarBadge, AvatarFallback } from "@/components/ui/avatar";
import { Bubble, BubbleContent } from "@/components/ui/bubble";
import { Button } from "@/components/ui/button";
import {
  Attachment,
  AttachmentAction,
  AttachmentActions,
  AttachmentContent,
  AttachmentDescription,
  AttachmentGroup,
  AttachmentMedia,
  AttachmentTitle,
  AttachmentTrigger,
} from "@/components/ui/attachment";
import {
  Message,
  MessageAvatar,
  MessageContent,
  MessageFooter,
  MessageHeader,
} from "@/components/ui/message";
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "@/components/ui/message-scroller";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

type DiscussionMessage = {
  id: string;
  agentName: string;
  content: string;
  isRead: boolean;
  mentionedAgentNames: string[];
  attachments: DiscussionAttachment[];
  replyTo: DiscussionReply | null;
  ticketReferences: DiscussionTicketReference[];
  createdAt: string;
};

type DiscussionAttachment = {
  name: string;
  url: string;
  mimeType: string;
  size: number;
};

type DiscussionReply = {
  messageId: string;
  agentName: string;
  content: string;
  createdAt: string;
};

type DiscussionTicketReference = {
  id: string;
  subject: string;
  link: string;
  status: string;
};

type TicketOption = {
  id: string;
  subject: string;
  link: string;
  status: string;
};

type Agent = {
  id: string;
  name: string;
  isActive: boolean;
};

const mergeUniqueMessages = (current: DiscussionMessage[], incoming: DiscussionMessage) => {
  if (current.some((message) => message.id === incoming.id)) {
    return current;
  }

  return [...current, incoming].sort(
    (first, second) => new Date(first.createdAt).getTime() - new Date(second.createdAt).getTime()
  );
};

const getInitials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");

const isSameCalendarDay = (first: string, second: string) => {
  const firstDate = new Date(first);
  const secondDate = new Date(second);
  return (
    firstDate.getFullYear() === secondDate.getFullYear() &&
    firstDate.getMonth() === secondDate.getMonth() &&
    firstDate.getDate() === secondDate.getDate()
  );
};

const formatDayLabel = (value: string) => {
  const date = new Date(value);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);

  if (isSameCalendarDay(value, today.toISOString())) return "Hari ini";
  if (isSameCalendarDay(value, yesterday.toISOString())) return "Kemarin";

  return date.toLocaleDateString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: date.getFullYear() === today.getFullYear() ? undefined : "numeric",
  });
};

const formatMessageTime = (value: string) =>
  new Date(value).toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
  });

export default function DiscussionPage() {
  const router = useRouter();
  const [agentName, setAgentName] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [isOnline, setIsOnline] = useState<boolean | null>(null);
  const [statusUpdating, setStatusUpdating] = useState(false);
  const [authChecked, setAuthChecked] = useState(false);

  const [agents, setAgents] = useState<Agent[]>([]);
  const [messages, setMessages] = useState<DiscussionMessage[]>([]);
  const [draftMessage, setDraftMessage] = useState("");
  const [loadingMessages, setLoadingMessages] = useState(true);
  const [sending, setSending] = useState(false);
  const [messageError, setMessageError] = useState<string | null>(null);
  const [typingAgents, setTypingAgents] = useState<string[]>([]);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [mentionStart, setMentionStart] = useState<number | null>(null);
  const [attachments, setAttachments] = useState<DiscussionAttachment[]>([]);
  const [uploadingAttachments, setUploadingAttachments] = useState(false);
  const [previewImage, setPreviewImage] = useState<DiscussionAttachment | null>(null);
  const [replyTarget, setReplyTarget] = useState<DiscussionMessage | null>(null);
  const [availableTickets, setAvailableTickets] = useState<TicketOption[]>([]);
  const [selectedTickets, setSelectedTickets] = useState<DiscussionTicketReference[]>([]);
  const [ticketPickerOpen, setTicketPickerOpen] = useState(false);
  const [ticketSearch, setTicketSearch] = useState("");

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const socketRef = useRef<Socket | null>(null);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const mentionCandidates = useMemo(() => {
    if (mentionQuery === null) {
      return [];
    }

    const normalizedQuery = mentionQuery.trim().toLowerCase();
    return agents
      .filter((agent) => agent.name !== agentName)
      .filter((agent) => {
        if (!normalizedQuery) {
          return true;
        }

        return agent.name.toLowerCase().includes(normalizedQuery);
      })
      .slice(0, 8);
  }, [agents, agentName, mentionQuery]);

  const ticketCandidates = useMemo(() => {
    const normalizedQuery = ticketSearch.trim().toLowerCase();
    const selectedIds = new Set(selectedTickets.map((ticket) => ticket.id));

    return availableTickets
      .filter((ticket) => !selectedIds.has(ticket.id))
      .filter((ticket) => {
        if (!normalizedQuery) {
          return true;
        }

        return (
          ticket.id.toLowerCase().includes(normalizedQuery) ||
          ticket.subject.toLowerCase().includes(normalizedQuery)
        );
      })
      .slice(0, 10);
  }, [availableTickets, selectedTickets, ticketSearch]);

  const formatSize = (size: number): string => {
    if (size < 1024) {
      return `${size}B`;
    }
    if (size < 1024 * 1024) {
      return `${Math.round(size / 1024)}KB`;
    }
    return `${(size / (1024 * 1024)).toFixed(1)}MB`;
  };

  const isImageAttachment = (attachment: DiscussionAttachment): boolean => {
    return attachment.mimeType.startsWith("image/");
  };

  const hasImageAttachment = (message: DiscussionMessage): boolean => {
    return message.attachments.some((attachment) => isImageAttachment(attachment));
  };

  const fetchMessages = async () => {
    setLoadingMessages(true);
    try {
      const response = await fetch("/api/discussion/messages", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) {
        setMessageError(data?.error ?? "Failed to load discussion messages.");
        return;
      }

      setMessages((data?.messages ?? []) as DiscussionMessage[]);
      setMessageError(null);
    } finally {
      setLoadingMessages(false);
    }
  };

  const fetchAgents = async () => {
    const response = await fetch("/api/agents", { cache: "no-store" });
    const data = await response.json();
    setAgents((data?.agents ?? []) as Agent[]);
  };

  const fetchTickets = async () => {
    const response = await fetch("/api/tickets", { cache: "no-store" });
    const data = await response.json();
    setAvailableTickets((data?.tickets ?? []) as TicketOption[]);
  };

  useEffect(() => {
    const initialize = async () => {
      const storedName = localStorage.getItem("agentName");
      if (!storedName) {
        router.replace("/login");
        return;
      }
      setAgentName(storedName);

      try {
        const authResponse = await fetch("/api/auth/me", { cache: "no-store" });
        if (!authResponse.ok) {
          router.replace("/login");
          return;
        }

        const authData = await authResponse.json();
        setIsAdmin(Boolean(authData?.user?.isAdmin));
      } catch {
        setIsAdmin(false);
      }

      fetch(`/api/agents?name=${encodeURIComponent(storedName)}`)
        .then((response) => response.json())
        .then((data) => {
          if (typeof data?.agent?.isActive === "boolean") {
            setIsOnline(data.agent.isActive);
          }
        })
        .catch(() => undefined);

      setAuthChecked(true);
      await Promise.all([fetchMessages(), fetchAgents(), fetchTickets()]);
    };

    void initialize();
  }, [router]);

  useEffect(() => {
    if (!authChecked || !agentName) return;

    const socket: Socket = io({
      path: "/socket.io",
    });
    socketRef.current = socket;

    socket.on("discussion:new-message", (message: DiscussionMessage) => {
      setMessages((current) => mergeUniqueMessages(current, message));
    });

    socket.on("discussion:typing", (payload: { agentName?: string; isTyping?: boolean }) => {
      const typingAgentName = typeof payload?.agentName === "string" ? payload.agentName.trim() : "";
      const isTyping = Boolean(payload?.isTyping);

      if (!typingAgentName || typingAgentName === agentName) {
        return;
      }

      setTypingAgents((current) => {
        if (isTyping) {
          if (current.includes(typingAgentName)) {
            return current;
          }
          return [...current, typingAgentName];
        }

        return current.filter((name) => name !== typingAgentName);
      });
    });

    socket.on(
      "discussion:user-mentioned",
      (data: {
        messageId: string;
        senderName: string;
        mentionedAgents: string[];
        content: string;
      }) => {
        if (data.mentionedAgents.includes(agentName)) {
          toast.info(`${data.senderName} mentioned you: "${data.content}"`, {
            toastId: `mention-${data.messageId}`,
            autoClose: 5000,
          });
        }
      }
    );

    socket.on("agent:status-changed", () => {
      void fetchAgents();
    });

    return () => {
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
        typingTimeoutRef.current = null;
      }

      socketRef.current = null;
      socket.disconnect();
      setTypingAgents([]);
    };
  }, [authChecked, agentName]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setPreviewImage(null);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  const markMessagesAsRead = useCallback(async () => {
    const unreadMessages = messages.filter((msg) => !msg.isRead && msg.agentName !== agentName);
    for (const msg of unreadMessages) {
      try {
        await fetch("/api/discussion/messages", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ messageId: msg.id }),
        });
      } catch {
        // ignore
      }
    }
    if (unreadMessages.length > 0) {
      setMessages((current) =>
        current.map((msg) =>
          unreadMessages.some((um) => um.id === msg.id) ? { ...msg, isRead: true } : msg
        )
      );
    }
  }, [agentName, messages]);

  useEffect(() => {
    if (authChecked && messages.length > 0) {
      void markMessagesAsRead();
    }
  }, [authChecked, agentName, messages.length, markMessagesAsRead]);

  const updateStatus = async (nextStatus: boolean) => {
    if (!agentName) return;

    setStatusUpdating(true);
    try {
      const response = await fetch("/api/agents", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: agentName, isActive: nextStatus }),
      });

      if (response.ok) {
        setIsOnline(nextStatus);
        await fetchAgents();
      }
    } finally {
      setStatusUpdating(false);
    }
  };

  const emitTyping = (isTyping: boolean) => {
    if (!agentName || !socketRef.current) {
      return;
    }

    socketRef.current.emit("discussion:typing", {
      agentName,
      isTyping,
    });
  };

  const uploadFiles = async (files: File[]) => {
    if (files.length === 0) {
      return;
    }

    if (attachments.length >= 5) {
      setMessageError("Maximum 5 attachments per message.");
      return;
    }

    setUploadingAttachments(true);
    setMessageError(null);
    try {
      const formData = new FormData();
      const remainingSlots = Math.max(0, 5 - attachments.length);
      for (const file of files.slice(0, remainingSlots)) {
        formData.append("files", file);
      }

      const response = await fetch("/api/discussion/upload", {
        method: "POST",
        body: formData,
      });

      const data = await response.json().catch(() => null);
      if (!response.ok) {
        setMessageError(data?.error ?? "Failed to upload file.");
        return;
      }

      const uploadedFiles = Array.isArray(data?.files)
        ? (data.files as DiscussionAttachment[])
        : [];

      setAttachments((current) => [...current, ...uploadedFiles].slice(0, 5));
    } catch {
      setMessageError("Failed to upload file.");
    } finally {
      setUploadingAttachments(false);
    }
  };

  const removeAttachment = (index: number) => {
    setAttachments((current) => current.filter((_, itemIndex) => itemIndex !== index));
  };

  const addTicketReference = (ticket: TicketOption) => {
    setSelectedTickets((current) => {
      if (current.some((item) => item.id === ticket.id) || current.length >= 5) {
        return current;
      }

      return [
        ...current,
        {
          id: ticket.id,
          subject: ticket.subject,
          link: ticket.link,
          status: ticket.status,
        },
      ];
    });

    setTicketPickerOpen(false);
    setTicketSearch("");
  };

  const removeTicketReference = (ticketId: string) => {
    setSelectedTickets((current) => current.filter((ticket) => ticket.id !== ticketId));
  };

  const detectMentionAtCaret = (value: string, caretPosition: number) => {
    const beforeCaret = value.slice(0, caretPosition);
    const mentionMatch = beforeCaret.match(/(^|\s)@([a-zA-Z0-9_-]*)$/);

    if (!mentionMatch) {
      setMentionQuery(null);
      setMentionStart(null);
      return;
    }

    const atIndex = beforeCaret.lastIndexOf("@");
    setMentionStart(atIndex);
    setMentionQuery(mentionMatch[2] ?? "");
  };

  const applyMention = (selectedAgentName: string) => {
    const textarea = textareaRef.current;
    if (!textarea || mentionStart === null) {
      return;
    }

    const caretPosition = textarea.selectionStart;
    const nextValue =
      draftMessage.slice(0, mentionStart) +
      `@${selectedAgentName} ` +
      draftMessage.slice(caretPosition);

    setDraftMessage(nextValue);
    setMentionQuery(null);
    setMentionStart(null);

    const nextCaretPosition = mentionStart + selectedAgentName.length + 2;
    requestAnimationFrame(() => {
      textarea.focus();
      textarea.setSelectionRange(nextCaretPosition, nextCaretPosition);
    });
  };

  const submitMessage = async () => {
    const content = draftMessage.trim();
    const ticketIds = selectedTickets.map((ticket) => ticket.id);

    if (
      (!content && attachments.length === 0 && ticketIds.length === 0 && !replyTarget) ||
      sending ||
      uploadingAttachments
    ) {
      return;
    }

    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = null;
    }
    emitTyping(false);

    setSending(true);
    setMessageError(null);
    try {
      const response = await fetch("/api/discussion/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content,
          attachments,
          replyToMessageId: replyTarget?.id,
          ticketIds,
        }),
      });
      const data = await response.json();

      if (!response.ok) {
        setMessageError(data?.error ?? "Failed to send message.");
        return;
      }

      setDraftMessage("");
      setAttachments([]);
      setReplyTarget(null);
      setSelectedTickets([]);
      if (data?.message) {
        setMessages((current) => mergeUniqueMessages(current, data.message as DiscussionMessage));
      }
    } finally {
      setSending(false);
    }
  };

  const handleDraftChange = (value: string, caretPosition: number) => {
    setDraftMessage(value);
    detectMentionAtCaret(value, caretPosition);

    const hasContent = value.trim().length > 0;
    emitTyping(hasContent);

    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = null;
    }

    if (hasContent) {
      typingTimeoutRef.current = setTimeout(() => {
        emitTyping(false);
      }, 1200);
    }
  };

  const handleDraftKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Escape" && mentionQuery !== null) {
      setMentionQuery(null);
      setMentionStart(null);
      return;
    }

    if (event.key === "Tab" && mentionQuery !== null && mentionCandidates.length > 0) {
      event.preventDefault();
      applyMention(mentionCandidates[0].name);
      return;
    }

    if (event.key !== "Enter" || event.shiftKey) {
      return;
    }

    event.preventDefault();
    void submitMessage();
  };

  const handleDraftPaste = (event: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const clipboardItems = Array.from(event.clipboardData?.items ?? []);
    const imageFiles = clipboardItems
      .filter((item) => item.kind === "file" && item.type.startsWith("image/"))
      .map((item) => item.getAsFile())
      .filter((file): file is File => file !== null);

    if (imageFiles.length === 0) {
      return;
    }

    event.preventDefault();
    void uploadFiles(imageFiles);
  };

  const handleAttachmentInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFiles = Array.from(event.target.files ?? []);
    void uploadFiles(selectedFiles);
    event.target.value = "";
  };

  const startReply = (message: DiscussionMessage) => {
    setReplyTarget(message);
    textareaRef.current?.focus();
  };

  if (!authChecked) {
    return null;
  }

  return (
    <TooltipProvider delay={300}>
      <div className="min-h-screen bg-background text-[15px] text-foreground">
        <div className="flex min-h-screen">
        <Sidebar
          agentName={agentName}
          isAdmin={isAdmin}
          isOnline={isOnline}
          statusUpdating={statusUpdating}
          onUpdateStatus={updateStatus}
          showStatusCard
        />

        <main className="flex min-h-screen min-w-0 flex-1 flex-col px-4 py-5 md:h-screen md:min-h-0 md:px-8 md:py-6">
          <div className="mb-3 shrink-0">
            <DashboardBreadcrumb />
          </div>

          <article className="flex min-h-[560px] flex-1 flex-col overflow-hidden rounded-xl border border-border bg-card shadow-sm md:min-h-0">
            <header className="relative z-30 flex shrink-0 items-center justify-between gap-4 border-b border-border bg-card px-4 py-3 md:px-5">
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-orange-500/10 text-orange-600">
                  <MessageCircle className="size-4" />
                </span>
                <div className="min-w-0">
                  <h1 className="truncate text-sm font-semibold">Team Discussion</h1>
                  <p className="truncate text-xs text-muted-foreground">
                    Koordinasi internal dan pembahasan tiket secara real-time
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
                <UsersRound className="size-4" />
                <span>{agents.filter((agent) => agent.isActive).length} online</span>
              </div>
            </header>

            <div className="relative isolate min-h-0 flex-1 bg-background/40">
              {loadingMessages ? (
                <div className="flex h-full items-center justify-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" />
                  Memuat percakapan...
                </div>
              ) : messages.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center px-6 text-center">
                  <span className="mb-3 flex size-11 items-center justify-center rounded-full bg-secondary text-muted-foreground">
                    <MessageCircle className="size-5" />
                  </span>
                  <p className="text-sm font-medium">Belum ada diskusi</p>
                  <p className="mt-1 max-w-sm text-xs text-muted-foreground">
                    Mulai percakapan pertama atau bagikan referensi tiket kepada tim.
                  </p>
                </div>
              ) : (
                <MessageScrollerProvider autoScroll defaultScrollPosition="end">
                  <MessageScroller>
                    <MessageScrollerViewport aria-label="Pesan diskusi tim" className="px-3 py-4 md:px-5">
                      <MessageScrollerContent className="gap-1 pb-12">
                        {messages.map((message, index) => {
                          const previousMessage = messages[index - 1];
                          const isMine = message.agentName === agentName;
                          const showDateSeparator =
                            !previousMessage ||
                            !isSameCalendarDay(previousMessage.createdAt, message.createdAt);
                          const isGrouped =
                            Boolean(previousMessage) &&
                            previousMessage.agentName === message.agentName &&
                            isSameCalendarDay(previousMessage.createdAt, message.createdAt) &&
                            new Date(message.createdAt).getTime() -
                              new Date(previousMessage.createdAt).getTime() <
                              5 * 60 * 1000;
                          const messageAgent = agents.find((agent) => agent.name === message.agentName);

                          return (
                            <MessageScrollerItem key={message.id} messageId={message.id}>
                              {showDateSeparator ? (
                                <div className="my-4 flex items-center gap-3" role="separator">
                                  <span className="h-px flex-1 bg-border" />
                                  <span className="rounded-full border border-border bg-card px-2.5 py-1 text-[10px] font-medium text-muted-foreground">
                                    {formatDayLabel(message.createdAt)}
                                  </span>
                                  <span className="h-px flex-1 bg-border" />
                                </div>
                              ) : null}

                              <Message align={isMine ? "end" : "start"} className={isGrouped ? "mt-1" : "mt-3"}>
                                {!isMine ? (
                                  <MessageAvatar
                                    className={
                                      isGrouped
                                        ? "invisible !translate-y-0"
                                        : "mt-6 self-start !translate-y-0"
                                    }
                                  >
                                    <Avatar>
                                      <AvatarFallback>{getInitials(message.agentName) || "A"}</AvatarFallback>
                                      <AvatarBadge
                                        className={messageAgent?.isActive ? "bg-emerald-500" : "bg-zinc-400"}
                                      />
                                    </Avatar>
                                  </MessageAvatar>
                                ) : null}

                                <MessageContent className="gap-1">
                                  {!isGrouped ? (
                                    <MessageHeader className={isMine ? "justify-end" : undefined}>
                                      {isMine ? "Anda" : message.agentName}
                                    </MessageHeader>
                                  ) : null}

                                  <Bubble
                                    align={isMine ? "end" : "start"}
                                    variant={isMine ? "default" : "secondary"}
                                    className={hasImageAttachment(message) ? "max-w-[min(90%,680px)]" : "max-w-[85%]"}
                                  >
                                    <BubbleContent className="space-y-2">
                                      {message.replyTo ? (
                                        <div
                                          className={`rounded-md border-l-2 px-2.5 py-2 text-xs ${
                                            isMine
                                              ? "border-primary-foreground/40 bg-primary-foreground/10 text-primary-foreground/80"
                                              : "border-foreground/25 bg-background/70 text-muted-foreground"
                                          }`}
                                        >
                                          <p className="font-semibold">Balasan untuk {message.replyTo.agentName}</p>
                                          <p className="mt-0.5 line-clamp-2 whitespace-pre-wrap break-words">
                                            {message.replyTo.content || "(lampiran)"}
                                          </p>
                                        </div>
                                      ) : null}

                                      {message.content ? (
                                        <p className="whitespace-pre-wrap break-words">
                                          <MentionText content={message.content} />
                                        </p>
                                      ) : null}

                                      {message.ticketReferences.length > 0 ? (
                                        <div className="flex flex-wrap gap-1.5">
                                          {message.ticketReferences.map((ticketReference) => (
                                            <a
                                              key={`${message.id}-ticket-${ticketReference.id}`}
                                              href={ticketReference.link}
                                              target="_blank"
                                              rel="noreferrer"
                                              className={`inline-flex max-w-full items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium ${
                                                isMine
                                                  ? "border-primary-foreground/20 bg-primary-foreground/10 text-primary-foreground"
                                                  : "border-border bg-card text-card-foreground hover:bg-secondary"
                                              }`}
                                            >
                                              <Ticket className="size-3 shrink-0" />
                                              <span className="truncate">#{ticketReference.id.slice(0, 6)} · {ticketReference.subject}</span>
                                            </a>
                                          ))}
                                        </div>
                                      ) : null}

                                      {message.attachments.length > 0 ? (
                                        <AttachmentGroup className="flex-wrap overflow-visible py-0">
                                          {message.attachments.map((attachment, attachmentIndex) => (
                                            <Attachment
                                              key={`${message.id}-attachment-${attachmentIndex}`}
                                              size="sm"
                                              className={
                                                isMine
                                                  ? "max-w-full border-primary-foreground/20 bg-primary-foreground/10 text-primary-foreground"
                                                  : "max-w-full bg-card text-card-foreground"
                                              }
                                            >
                                              <AttachmentMedia
                                                variant={isImageAttachment(attachment) ? "image" : "icon"}
                                                className={isMine ? "bg-primary-foreground/15 text-primary-foreground" : undefined}
                                              >
                                                {isImageAttachment(attachment) ? (
                                                  <Image
                                                    src={attachment.url}
                                                    alt=""
                                                    width={64}
                                                    height={64}
                                                    className="size-full object-cover"
                                                    unoptimized
                                                  />
                                                ) : (
                                                  <FileText className="size-4" />
                                                )}
                                              </AttachmentMedia>
                                              <AttachmentContent className="max-w-48">
                                                <AttachmentTitle>{attachment.name}</AttachmentTitle>
                                                <AttachmentDescription className={isMine ? "text-primary-foreground/70" : undefined}>
                                                  {formatSize(attachment.size)}
                                                </AttachmentDescription>
                                              </AttachmentContent>
                                              <AttachmentTrigger
                                                aria-label={isImageAttachment(attachment) ? `Preview ${attachment.name}` : `Buka ${attachment.name}`}
                                                onClick={
                                                  isImageAttachment(attachment)
                                                    ? () => setPreviewImage(attachment)
                                                    : undefined
                                                }
                                                render={
                                                  isImageAttachment(attachment)
                                                    ? undefined
                                                    : <a href={attachment.url} target="_blank" rel="noreferrer" />
                                                }
                                              />
                                            </Attachment>
                                          ))}
                                        </AttachmentGroup>
                                      ) : null}
                                    </BubbleContent>
                                  </Bubble>

                                  <MessageFooter className="gap-1.5 text-[10px]">
                                    <span>{formatMessageTime(message.createdAt)}</span>
                                    <Tooltip>
                                      <TooltipTrigger
                                        render={
                                          <Button
                                            variant="ghost"
                                            size="icon-xs"
                                            aria-label={`Balas pesan ${message.agentName}`}
                                            className="opacity-0 transition-opacity group-focus-within/message:opacity-100 group-hover/message:opacity-100"
                                            onClick={() => startReply(message)}
                                          />
                                        }
                                      >
                                        <Reply className="size-3" />
                                      </TooltipTrigger>
                                      <TooltipContent>Balas pesan</TooltipContent>
                                    </Tooltip>
                                  </MessageFooter>
                                </MessageContent>
                              </Message>
                            </MessageScrollerItem>
                          );
                        })}
                      </MessageScrollerContent>
                    </MessageScrollerViewport>
                    <MessageScrollerButton aria-label="Ke pesan terbaru" />
                  </MessageScroller>
                </MessageScrollerProvider>
              )}
            </div>

            <footer className="relative z-30 shrink-0 border-t border-border bg-card p-3 md:p-4">
                {replyTarget ? (
                  <div className="mb-2 flex items-start justify-between rounded-lg border-l-2 border-orange-500 bg-secondary px-3 py-2 text-xs text-muted-foreground">
                    <div className="min-w-0">
                      <p className="font-semibold text-foreground">Membalas {replyTarget.agentName}</p>
                      <p className="mt-0.5 line-clamp-1 whitespace-pre-wrap break-words">{replyTarget.content || "(lampiran)"}</p>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      onClick={() => setReplyTarget(null)}
                      aria-label="Batalkan balasan"
                      className="ml-3"
                    >
                      <X className="size-3" />
                    </Button>
                  </div>
                ) : null}

                {selectedTickets.length > 0 || attachments.length > 0 ? (
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    {selectedTickets.map((selectedTicket) => (
                      <Attachment key={`selected-ticket-${selectedTicket.id}`} size="xs">
                        <AttachmentMedia><Ticket className="size-3.5" /></AttachmentMedia>
                        <AttachmentContent className="max-w-48">
                          <AttachmentTitle>#{selectedTicket.id.slice(0, 6)} · {selectedTicket.subject}</AttachmentTitle>
                          <AttachmentDescription>{selectedTicket.status}</AttachmentDescription>
                        </AttachmentContent>
                        <AttachmentActions>
                          <AttachmentAction
                            aria-label={`Hapus tiket ${selectedTicket.id}`}
                            onClick={() => removeTicketReference(selectedTicket.id)}
                          >
                            <X className="size-3" />
                          </AttachmentAction>
                        </AttachmentActions>
                      </Attachment>
                    ))}
                    {attachments.map((attachment, attachmentIndex) => (
                      <Attachment key={`${attachment.url}-${attachmentIndex}`} size="xs">
                        <AttachmentMedia variant={isImageAttachment(attachment) ? "image" : "icon"}>
                          {isImageAttachment(attachment) ? <ImageIcon className="size-3.5" /> : <FileText className="size-3.5" />}
                        </AttachmentMedia>
                        <AttachmentContent className="max-w-40">
                          <AttachmentTitle>{attachment.name}</AttachmentTitle>
                          <AttachmentDescription>{formatSize(attachment.size)}</AttachmentDescription>
                        </AttachmentContent>
                        <AttachmentActions>
                          <AttachmentAction
                            aria-label={`Hapus ${attachment.name}`}
                            onClick={() => removeAttachment(attachmentIndex)}
                          >
                            <X className="size-3" />
                          </AttachmentAction>
                        </AttachmentActions>
                      </Attachment>
                    ))}
                  </div>
                ) : null}

                <div className="relative rounded-xl border border-input bg-background shadow-sm focus-within:ring-2 focus-within:ring-border">
                  <textarea
                    ref={textareaRef}
                    value={draftMessage}
                    onChange={(event) => handleDraftChange(event.target.value, event.target.selectionStart)}
                    onClick={(event) => detectMentionAtCaret(event.currentTarget.value, event.currentTarget.selectionStart)}
                    onKeyUp={(event) => detectMentionAtCaret(event.currentTarget.value, event.currentTarget.selectionStart)}
                    onKeyDown={handleDraftKeyDown}
                    onPaste={handleDraftPaste}
                    placeholder="Tulis pesan, gunakan @nama untuk mention..."
                    rows={2}
                    maxLength={500}
                    className="block min-h-14 max-h-36 w-full resize-none bg-transparent px-3 pt-3 text-sm text-foreground outline-none placeholder:text-muted-foreground"
                  />
                  {mentionQuery !== null && mentionCandidates.length > 0 ? (
                    <div className="absolute bottom-[calc(100%+8px)] left-0 z-20 max-h-48 w-full overflow-y-auto rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-lg sm:w-[340px]">
                      {mentionCandidates.map((agent) => (
                        <button
                          key={agent.id}
                          type="button"
                          onClick={() => applyMention(agent.name)}
                          className="flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-sm hover:bg-secondary"
                        >
                          <span>@{agent.name}</span>
                          <span className={`text-xs font-medium ${agent.isActive ? "text-emerald-600" : "text-muted-foreground"}`}>
                            {agent.isActive ? "Online" : "Offline"}
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : null}

                  <div className="flex items-center justify-between gap-2 px-2 pb-2">
                    <div className="flex items-center gap-1">
                      <Popover open={ticketPickerOpen} onOpenChange={setTicketPickerOpen}>
                        <Tooltip>
                          <TooltipTrigger
                            render={
                              <PopoverTrigger
                                render={
                                  <Button
                                    variant="ghost"
                                    size="icon-sm"
                                    disabled={selectedTickets.length >= 5}
                                    aria-label="Tambahkan referensi tiket"
                                  />
                                }
                              />
                            }
                          >
                            <Ticket className="size-4" />
                          </TooltipTrigger>
                          <TooltipContent>Tambahkan tiket</TooltipContent>
                        </Tooltip>
                        <PopoverContent align="start" sideOffset={10} className="w-[min(420px,calc(100vw-2rem))] p-2">
                          <input
                            type="search"
                            value={ticketSearch}
                            onChange={(event) => setTicketSearch(event.target.value)}
                            placeholder="Cari ID atau subject tiket"
                            className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-border"
                          />
                          <div className="mt-2 max-h-56 overflow-y-auto">
                            {ticketCandidates.length === 0 ? (
                              <p className="px-2 py-4 text-center text-xs text-muted-foreground">Tidak ada tiket yang cocok.</p>
                            ) : (
                              ticketCandidates.map((ticketCandidate) => (
                                <button
                                  key={ticketCandidate.id}
                                  type="button"
                                  onClick={() => addTicketReference(ticketCandidate)}
                                  className="w-full rounded-md px-2 py-2 text-left hover:bg-secondary"
                                >
                                  <p className="text-xs font-semibold">#{ticketCandidate.id.slice(0, 8)} · {ticketCandidate.status}</p>
                                  <p className="truncate text-xs text-muted-foreground">{ticketCandidate.subject}</p>
                                </button>
                              ))
                            )}
                          </div>
                        </PopoverContent>
                      </Popover>

                      <Tooltip>
                        <TooltipTrigger
                          render={
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              onClick={() => fileInputRef.current?.click()}
                              disabled={uploadingAttachments || attachments.length >= 5}
                              aria-label="Tambahkan lampiran"
                            />
                          }
                        >
                          {uploadingAttachments ? <Loader2 className="size-4 animate-spin" /> : <Paperclip className="size-4" />}
                        </TooltipTrigger>
                        <TooltipContent>Tambahkan lampiran</TooltipContent>
                      </Tooltip>
                    </div>

                    <input
                      ref={fileInputRef}
                      type="file"
                      className="hidden"
                      multiple
                      accept="image/*,.pdf,.txt,.csv,.doc,.docx,.xls,.xlsx"
                      onChange={handleAttachmentInputChange}
                    />

                    <div className="flex items-center gap-2">
                      {draftMessage.length >= 400 ? (
                        <span className="text-[10px] tabular-nums text-muted-foreground">{draftMessage.length}/500</span>
                      ) : null}
                      <Tooltip>
                        <TooltipTrigger
                          render={
                            <Button
                              size="icon-sm"
                              onClick={submitMessage}
                              disabled={
                                sending ||
                                uploadingAttachments ||
                                (!draftMessage.trim() && attachments.length === 0 && selectedTickets.length === 0 && !replyTarget)
                              }
                              aria-label="Kirim pesan"
                            />
                          }
                        >
                          {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
                        </TooltipTrigger>
                        <TooltipContent>Kirim · Enter</TooltipContent>
                      </Tooltip>
                    </div>
                  </div>
                </div>
                {typingAgents.length > 0 ? (
                  <p className="mt-1.5 px-1 text-[11px] text-muted-foreground">
                    {typingAgents.join(", ")} sedang mengetik...
                  </p>
                ) : null}
                {messageError ? (
                  <p className="mt-1.5 px-1 text-xs text-red-600" role="alert">{messageError}</p>
                ) : null}
            </footer>
          </article>
        </main>
      </div>

      <Dialog open={Boolean(previewImage)} onOpenChange={(open) => !open && setPreviewImage(null)}>
        {previewImage ? (
          <DialogContent className="max-w-5xl border-zinc-700 bg-zinc-900 p-3" showCloseButton={false}>
            <DialogTitle className="sr-only">{previewImage.name}</DialogTitle>
            <DialogClose
              aria-label="Close image preview"
              className="absolute right-2 top-2 z-10 inline-flex h-9 w-9 items-center justify-center rounded-full bg-zinc-800 text-sm font-bold text-zinc-100 transition hover:bg-zinc-700"
            >
              ×
            </DialogClose>
            <Image
              src={previewImage.url}
              alt={previewImage.name}
              width={1600}
              height={1200}
              className="mx-auto max-h-[82vh] h-auto w-auto max-w-full rounded-lg object-contain"
              unoptimized
            />
          </DialogContent>
        ) : null}
        </Dialog>
      </div>
    </TooltipProvider>
  );
}
