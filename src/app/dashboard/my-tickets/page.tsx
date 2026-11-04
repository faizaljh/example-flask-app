"use client";

import { useCallback, useEffect, useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { io, type Socket } from "socket.io-client";
import { toast } from "react-toastify";
import Sidebar from "@/components/Sidebar";
import DashboardBreadcrumb from "@/components/DashboardBreadcrumb";
import TimeShiftBadge from "@/components/TimeShiftBadge";
import { getDefaultShiftCountdownText, useWibClock } from "@/lib/use-wib-clock";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type InprogReminderPayload = {
  ticketId: string;
  subject: string;
  link: string;
  agentId: string;
  agentName: string;
  occurredAt: string;
};

type Agent = {
  id: string;
  name: string;
  isActive: boolean;
};

type Ticket = {
  id: string;
  subject: string;
  link: string;
  status: "NEW" | "ASSIGNED" | "INPROG" | "CHECKING" | "ANSWERED";
  createdAt: string;
  assignedAt?: string | null;
  answeredAt?: string | null;
  transferredAt?: string | null;
  transferDepartment?: string | null;
  transferNote?: string | null;
  resolutionNote?: string | null;
  assignedAgentId?: string | null;
  assignedAgent?: {
    id: string;
    name: string;
  } | null;
};

const statusConfig: Record<
  Ticket["status"],
  { label: string; color: string; bgColor: string }
> = {
  NEW: { label: "Unassigned", color: "text-orange-700", bgColor: "bg-orange-100" },
  ASSIGNED: { label: "Assigned", color: "text-blue-700", bgColor: "bg-blue-100" },
  CHECKING: { label: "Checking", color: "text-cyan-700", bgColor: "bg-cyan-100" },
  INPROG: { label: "In Progress", color: "text-purple-700", bgColor: "bg-purple-100" },
  ANSWERED: { label: "Answered", color: "text-emerald-700", bgColor: "bg-emerald-100" },
};

const columns: Ticket["status"][] = ["NEW", "ASSIGNED", "CHECKING", "INPROG", "ANSWERED"];

export default function MyTicketsPage() {
  const router = useRouter();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(true);
  const [agentName, setAgentName] = useState<string | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [currentAgentId, setCurrentAgentId] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState<boolean | null>(null);
  const [statusUpdating, setStatusUpdating] = useState(false);
  const [draggedTicket, setDraggedTicket] = useState<string | null>(null);
  const [now, setNow] = useState<number>(Date.now());
  const [agents, setAgents] = useState<Agent[]>([]);
  const { currentTime, shiftText } = useWibClock({
    resolveShiftText: getDefaultShiftCountdownText,
  });
  const [departmentOptions, setDepartmentOptions] = useState<string[]>([
    "Billing",
    "Key Account",
    "Sales",
  ]);
  const [transferTicket, setTransferTicket] = useState<Ticket | null>(null);
  const [transferDepartment, setTransferDepartment] = useState<string>("Billing");
  const [transferNote, setTransferNote] = useState<string>("");
  const [transfering, setTransfering] = useState(false);
  const [transferError, setTransferError] = useState<string | null>(null);
  const [answerNoteModalOpen, setAnswerNoteModalOpen] = useState(false);
  const [pendingAnswerTicket, setPendingAnswerTicket] = useState<Ticket | null>(null);
  const [resolutionNoteDraft, setResolutionNoteDraft] = useState("");
  const [answeredNoteModalEnabled, setAnsweredNoteModalEnabled] = useState(true);
  const previousTicketsRef = useRef<Ticket[]>([]);
  const assignmentSnapshotReadyRef = useRef<boolean>(false);
  const istirahatPlayedRef = useRef<boolean>(false);
  const lastTicketTimeRef = useRef<number>(Date.now());

  const fetchTickets = useCallback(async (options?: { agentId?: string | null; agentName?: string | null }) => {
    const currentAgentName = options?.agentName ?? localStorage.getItem("agentName");
    const currentAgentIdValue = options?.agentId ?? currentAgentId;
    setLoading(true);
    const response = await fetch("/api/tickets");
    const data = await response.json();
    const allTickets = (data.tickets ?? []) as Ticket[];
    previousTicketsRef.current = allTickets;
    assignmentSnapshotReadyRef.current = true;
    const myTickets = (data.tickets ?? []).filter(
      (ticket: Ticket) => {
        const isAssignedToCurrentAgent = currentAgentIdValue
          ? ticket.assignedAgentId === currentAgentIdValue || ticket.assignedAgent?.id === currentAgentIdValue
          : ticket.assignedAgent?.name === currentAgentName;

        return ticket.status === "NEW" || isAssignedToCurrentAgent;
      }
    );
    setTickets(myTickets);
    setLoading(false);
  }, [currentAgentId]);

  const fetchDepartmentOptions = useCallback(async () => {
    try {
      const response = await fetch("/api/admin/settings");
      if (!response.ok) {
        return;
      }

      const data = await response.json();
      const raw =
        data?.settings?.department_channels?.value ??
        data?.settings?.department_webhooks?.value;
      if (typeof raw !== "string") {
        return;
      }

      const parsed = JSON.parse(raw) as Record<string, string>;
      const departments = Object.keys(parsed)
        .map((name) => name.trim())
        .filter(Boolean);

      if (departments.length > 0) {
        setDepartmentOptions(departments);
        setTransferDepartment(departments[0]);
      }
    } catch {
      // keep default department options
    }
  }, []);

  const filteredTickets = useCallback((tickets: Ticket[]) => {
    const fiveMinutesInMs = 30 * 60 * 1000;
    return tickets.filter((ticket) => {
      // Hide answered tickets if they've been answered for more than 5 minutes
      if (ticket.status === "ANSWERED" && ticket.answeredAt) {
        const answeredTime = new Date(ticket.answeredAt).getTime();
        const timePassed = now - answeredTime;
        if (timePassed > fiveMinutesInMs) {
          return false;
        }
      }
      return true;
    });
  }, [now]);

  useEffect(() => {
    const initialize = async () => {
      const storedName = localStorage.getItem("agentName");
      if (!storedName) {
        router.replace("/login");
        return;
      }

      setAgentName(storedName);
      let authenticatedAgentId: string | null = null;

      try {
        const authResponse = await fetch("/api/auth/me", { cache: "no-store" });
        if (!authResponse.ok) {
          router.replace("/login");
          return;
        }

        const authData = await authResponse.json();
        setIsAdmin(Boolean(authData?.user?.isAdmin));
        authenticatedAgentId =
          typeof authData?.user?.agent?.id === "string" ? authData.user.agent.id : null;
        setCurrentAgentId(authenticatedAgentId);
      } catch {
        setIsAdmin(false);
        setCurrentAgentId(null);
      }

      setAuthChecked(true);
      await fetchTickets({
        agentId: authenticatedAgentId,
        agentName: storedName,
      });
      await fetchDepartmentOptions();
      setAnsweredNoteModalEnabled(localStorage.getItem("answeredNoteModalEnabled") !== "false");

      fetch("/api/agents")
        .then((response) => response.json())
        .then((data) => setAgents(data.agents ?? []))
        .catch(() => undefined);

      fetch(`/api/agents?name=${encodeURIComponent(storedName)}`)
        .then((response) => response.json())
        .then((data) => {
          if (typeof data?.agent?.isActive === "boolean") {
            setIsOnline(data.agent.isActive);
          }
        })
        .catch(() => undefined);
    };

    void initialize();
  }, [router, fetchTickets, fetchDepartmentOptions]);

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
      }
    } finally {
      setStatusUpdating(false);
    }
  };

  useEffect(() => {
    const interval = setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    const activeTickets = filteredTickets(tickets);
    const allActiveTickets = activeTickets.filter(
      (ticket) => ticket.status !== "ANSWERED"
    );

    // Update last ticket time if there are active tickets
    if (allActiveTickets.length > 0) {
      lastTicketTimeRef.current = Date.now();
      istirahatPlayedRef.current = false;
    }

    // Check if 2 minutes have passed since last ticket
    const timeSinceLastTicket = Date.now() - lastTicketTimeRef.current;
    const twoMinutes = 2 * 60 * 1000;

    if (timeSinceLastTicket >= twoMinutes && !istirahatPlayedRef.current) {
      console.log("2 minutes passed since last ticket, playing istirahat sound...");
      const soundEnabled = localStorage.getItem("soundEnabled");
      const breakReminderSoundEnabled = localStorage.getItem("breakReminderSoundEnabled");
      if (soundEnabled !== "false" && breakReminderSoundEnabled !== "false") {
        const volume = parseInt(localStorage.getItem("soundVolume") ?? "50");
        const audio = new Audio("/istirahat.mp3");
        audio.volume = volume / 100;
        audio.play().catch((err) => console.log("Failed to play istirahat sound:", err));
      }
      istirahatPlayedRef.current = true;
    }
  }, [tickets, filteredTickets]);

  useEffect(() => {
    if (!authChecked) return;

    const socket: Socket = io({
      path: "/socket.io",
    });

    socket.on("tickets:updated", async () => {
      const response = await fetch("/api/tickets");
      const data = await response.json();
      const currentTickets = (data.tickets ?? []) as Ticket[];

      if (!assignmentSnapshotReadyRef.current) {
        previousTicketsRef.current = currentTickets;
        assignmentSnapshotReadyRef.current = true;
        await fetchTickets();
        return;
      }
      
      // Check if any ticket was just assigned to current agent
      const newlyAssigned = currentTickets.find((t: Ticket) => 
        t.assignedAgent?.name === agentName &&
        t.status === "ASSIGNED" &&
        !previousTicketsRef.current.some(pt => pt.id === t.id && pt.status === "ASSIGNED")
      );
      
      if (newlyAssigned) {
        // Play sound if enabled
        const soundEnabled = localStorage.getItem("soundEnabled");
        const assignmentSoundEnabled = localStorage.getItem("assignmentSoundEnabled");
        if (soundEnabled !== "false" && assignmentSoundEnabled !== "false") {
          const volume = parseInt(localStorage.getItem("soundVolume") ?? "50");
          const customNotificationSound = localStorage.getItem("customNotificationSound");
          const audio = new Audio(customNotificationSound || "/notification.mp3");
          audio.volume = volume / 100;
          audio.play().catch(() => console.log("Failed to play notification sound"));
        }
      }
      
      // Update ref dengan current tickets
      previousTicketsRef.current = currentTickets;
      
      // Update UI
      await fetchTickets();
    });

    socket.on("ticket:inprog-reminder", (payload: InprogReminderPayload) => {
      if (!currentAgentId || payload.agentId !== currentAgentId) {
        return;
      }

      toast.info(
        `Reminder: Ticket #${payload.ticketId} appeared again.`,
        {
          toastId: `inprog-reminder-${payload.ticketId}-${payload.occurredAt}`,
          autoClose: 7000,
        }
      );
    });

    return () => {
      socket.disconnect();
    };
  }, [authChecked, agentName, currentAgentId, fetchTickets]);

  const updateTicketStatus = async (ticketId: string, newStatus: string, resolutionNote?: string) => {
    try {
      // If dropping to NEW column, unassign the agent
      const body: Record<string, string | null> = { status: newStatus };
      if (newStatus === "NEW") {
        body.assignedAgentId = null;
      }
      if (resolutionNote !== undefined) {
        body.resolutionNote = resolutionNote;
      }

      const response = await fetch(`/api/tickets/${ticketId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (response.ok) {
        await fetchTickets();
      }
    } catch (error) {
      console.error("Failed to update ticket status:", error);
    }
  };

  const takeTicket = async (ticketId: string) => {
    const currentAgent = agents.find((a) => a.name === agentName);
    if (!currentAgent) return;
    try {
      const response = await fetch(`/api/tickets/${ticketId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assignedAgentId: currentAgent.id }),
      });

      if (response.ok) {
        await fetchTickets();
      }
    } catch (error) {
      console.error("Failed to take ticket:", error);
    }
  };

  const openTransferModal = (ticket: Ticket) => {
    setTransferTicket(ticket);
    setTransferNote("");
    setTransferError(null);
    setTransferDepartment((current) => {
      if (departmentOptions.includes(current)) {
        return current;
      }
      return departmentOptions[0] ?? "Billing";
    });
  };

  const closeTransferModal = () => {
    if (transfering) {
      return;
    }
    setTransferTicket(null);
    setTransferNote("");
    setTransferError(null);
  };

  const transferToDepartment = async () => {
    if (!transferTicket) {
      return;
    }

    if (!transferDepartment.trim()) {
      setTransferError("Department wajib dipilih.");
      return;
    }

    setTransfering(true);
    setTransferError(null);

    try {
      const response = await fetch(`/api/tickets/${transferTicket.id}/transfer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          department: transferDepartment,
          note: transferNote,
        }),
      });

      const data = await response.json().catch(() => null);
      if (!response.ok) {
        setTransferError(data?.error ?? "Gagal transfer ticket.");
        return;
      }

      setTransferTicket(null);
      setTransferNote("");
      await fetchTickets();
    } catch {
      setTransferError("Gagal transfer ticket.");
    } finally {
      setTransfering(false);
    }
  };

  const handleDragStart = (ticketId: string) => {
    setDraggedTicket(ticketId);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleDrop = (status: Ticket["status"]) => {
    if (draggedTicket) {
      if (status === "ANSWERED" && answeredNoteModalEnabled) {
        const ticket = tickets.find((item) => item.id === draggedTicket) ?? null;
        setPendingAnswerTicket(ticket);
        setResolutionNoteDraft(ticket?.resolutionNote ?? "");
        setAnswerNoteModalOpen(true);
      } else {
        updateTicketStatus(draggedTicket, status);
      }
      setDraggedTicket(null);
    }
  };

  const closeAnswerNoteModal = () => {
    setAnswerNoteModalOpen(false);
    setPendingAnswerTicket(null);
    setResolutionNoteDraft("");
  };

  const submitAnsweredWithNote = async (note: string) => {
    if (!pendingAnswerTicket) return;
    await updateTicketStatus(pendingAnswerTicket.id, "ANSWERED", note);
    closeAnswerNoteModal();
  };

  if (!authChecked) {
    return null;
  }

  return (
    <div className="min-h-screen bg-zinc-50 text-[15px] text-zinc-900">
      <div className="flex min-h-screen">
        <Sidebar
          agentName={agentName}
          isAdmin={isAdmin}
          isOnline={isOnline}
          statusUpdating={statusUpdating}
          onUpdateStatus={updateStatus}
          showStatusCard
        />

        <div className="min-w-0 flex-1 px-6 py-10 md:px-10">
          <DashboardBreadcrumb />
          <header className="mb-8 flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
            <div>
              <p className="text-xs uppercase tracking-[0.4em] text-zinc-500">My Tickets</p>
              <h1 className="mt-2 text-3xl font-semibold">Kanban Board</h1>
              <p className="mt-2 text-sm text-zinc-600">Drag and drop to change ticket status.</p>
            </div>
            <div className="flex gap-3 items-center">
              <TimeShiftBadge time={currentTime} shiftText={shiftText ?? undefined} />
            </div>
          </header>

          {loading ? (
            <div className="text-center text-zinc-500">Loading tickets...</div>
          ) : (
            <div className="grid gap-4 overflow-x-auto md:grid-cols-5">
              {columns.map((status) => {
                const allStatusTickets = tickets.filter((t) => t.status === status);
                const displayTickets = filteredTickets(allStatusTickets);
                const config = statusConfig[status];

                return (
                  <div
                    key={status}
                    className="min-w-full flex-1 rounded-2xl border border-zinc-200 bg-white p-4 md:min-w-0"
                  >
                    <div className="mb-4">
                      <h2 className={`text-xs uppercase font-semibold tracking-[0.3em] ${config.color}`}>
                        {config.label}
                      </h2>
                      <p className="mt-1 text-2xl font-bold text-zinc-900">{displayTickets.length}</p>
                    </div>

                    <div
                      onDragOver={handleDragOver}
                      onDrop={() => handleDrop(status)}
                      className="space-y-2 rounded-xl bg-zinc-50 p-3 min-h-96"
                    >
                      {displayTickets.length === 0 ? (
                        <p className="text-xs text-zinc-400 text-center py-8">No tickets</p>
                      ) : (
                        displayTickets.map((ticket) => (
                          <div
                            key={ticket.id}
                            draggable
                            onDragStart={() => handleDragStart(ticket.id)}
                            className={`rounded-lg p-3 cursor-move transition hover:shadow-md ${config.bgColor}`}
                          >
                            <p className="text-sm font-semibold text-zinc-900 line-clamp-2">
                              {ticket.subject}
                            </p>
                            <div className="mt-2 flex items-center justify-between text-xs text-zinc-600">
                              <span className="font-medium">{statusConfig[ticket.status].label}</span>
                              <a
                                href={ticket.link}
                                target="_blank"
                                rel="noreferrer"
                                className="text-blue-600 hover:text-blue-800"
                              >
                                Link
                              </a>
                            </div>
                            {ticket.status === "ANSWERED" && ticket.transferDepartment ? (
                              <div className="mt-2 rounded-md border border-amber-300 bg-amber-100 px-2 py-1">
                                <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-amber-800">
                                  Transferred to {ticket.transferDepartment}
                                </p>
                                {ticket.transferredAt ? (
                                  <p className="mt-1 text-[11px] text-amber-700">
                                    {new Date(ticket.transferredAt).toLocaleString("id-ID")}
                                  </p>
                                ) : null}
                                {ticket.transferNote ? (
                                  <p className="mt-1 text-[11px] text-amber-700 line-clamp-2">
                                    Note: {ticket.transferNote}
                                  </p>
                                ) : null}
                              </div>
                            ) : null}
                            {ticket.status === "NEW" && !ticket.assignedAgent && (
                              <button
                                onClick={() => takeTicket(ticket.id)}
                                className="mt-2 w-full rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-zinc-700"
                              >
                                Take
                              </button>
                            )}
                            {ticket.status !== "ANSWERED" && (
                              <button
                                onClick={() => openTransferModal(ticket)}
                                className="mt-2 w-full rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 transition hover:border-zinc-400 hover:text-zinc-900"
                              >
                                Transfer Department
                              </button>
                            )}
                            {ticket.assignedAgent && (
                              <p className="mt-1 text-xs text-zinc-500">
                                Agent: {ticket.assignedAgent.name}
                              </p>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <Dialog open={Boolean(transferTicket)} onOpenChange={(open) => !open && closeTransferModal()}>
        {transferTicket ? (
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <p className="text-xs font-medium uppercase tracking-[0.18em] text-muted-foreground">Transfer ticket</p>
              <DialogTitle className="line-clamp-2">{transferTicket.subject}</DialogTitle>
              <DialogDescription>Move this ticket to another department with an optional note.</DialogDescription>
            </DialogHeader>

            <div className="mt-5">
              <label className="block text-xs uppercase tracking-[0.25em] text-zinc-500">Department</label>
              <select
                value={transferDepartment}
                onChange={(event) => setTransferDepartment(event.target.value)}
                className="mt-2 w-full rounded-xl border border-zinc-200 bg-white px-4 py-3 text-sm text-zinc-900 focus:border-zinc-400 focus:outline-none"
              >
                {departmentOptions.map((department) => (
                  <option key={department} value={department}>
                    {department}
                  </option>
                ))}
              </select>
            </div>

            <div className="mt-4">
              <label className="block text-xs uppercase tracking-[0.25em] text-zinc-500">Note</label>
              <textarea
                value={transferNote}
                onChange={(event) => setTransferNote(event.target.value)}
                placeholder="Alasan transfer / konteks tambahan"
                rows={3}
                className="mt-2 w-full rounded-xl border border-zinc-200 bg-white px-4 py-3 text-sm text-zinc-900 placeholder:text-zinc-500 focus:border-zinc-400 focus:outline-none"
              />
            </div>

            {transferError && (
              <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {transferError}
              </div>
            )}

            <DialogFooter>
              <Button
                onClick={closeTransferModal}
                disabled={transfering}
                variant="outline"
              >
                Cancel
              </Button>
              <Button
                onClick={transferToDepartment}
                disabled={transfering}
              >
                {transfering ? "Transferring..." : "Transfer"}
              </Button>
            </DialogFooter>
          </DialogContent>
        ) : null}
      </Dialog>

      <Dialog
        open={answerNoteModalOpen && Boolean(pendingAnswerTicket)}
        onOpenChange={(open) => !open && closeAnswerNoteModal()}
      >
        {pendingAnswerTicket ? (
          <DialogContent className="max-w-xl">
            <DialogHeader>
              <p className="text-xs font-medium uppercase tracking-[0.18em] text-muted-foreground">Daily report note</p>
              <DialogTitle className="line-clamp-2">{pendingAnswerTicket.subject}</DialogTitle>
              <DialogDescription>Add an optional note before moving this ticket to Answered.</DialogDescription>
            </DialogHeader>

            <textarea
              value={resolutionNoteDraft}
              onChange={(event) => setResolutionNoteDraft(event.target.value)}
              placeholder="Write what was completed for this case (optional)."
              rows={4}
              className="mt-4 w-full rounded-xl border border-zinc-200 bg-white px-4 py-3 text-sm text-zinc-900 focus:border-zinc-400 focus:outline-none"
            />

            <DialogFooter>
              <Button
                onClick={closeAnswerNoteModal}
                variant="outline"
              >
                Cancel
              </Button>
              <Button
                onClick={() => void submitAnsweredWithNote("")}
                variant="outline"
              >
                Skip Note
              </Button>
              <Button
                onClick={() => void submitAnsweredWithNote(resolutionNoteDraft)}
              >
                Save & Answer
              </Button>
            </DialogFooter>
          </DialogContent>
        ) : null}
      </Dialog>
    </div>
  );
}
