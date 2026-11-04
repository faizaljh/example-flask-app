"use client";

import { useCallback, useEffect, useMemo, useState, useRef } from "react";
import { io, type Socket } from "socket.io-client";
import { useRouter } from "next/navigation";
import { ExternalLink, Pencil, Search, SlidersHorizontal } from "lucide-react";
import Sidebar from "@/components/Sidebar";
import DashboardBreadcrumb from "@/components/DashboardBreadcrumb";
import TimeShiftBadge from "@/components/TimeShiftBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import { useWibClock } from "@/lib/use-wib-clock";

type Agent = {
  id: string;
  name: string;
  isActive: boolean;
};

const getTodayInputValue = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());

type Ticket = {
  id: string;
  subject: string;
  link: string;
  status: "NEW" | "ASSIGNED" | "INPROG" | "CHECKING" | "ANSWERED" | "CLOSED";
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

export default function TicketsPage() {
  const router = useRouter();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(true);
  const [agentName, setAgentName] = useState<string | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean | null>(null);
  const [statusUpdating, setStatusUpdating] = useState(false);
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [keyword, setKeyword] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | Ticket["status"]>("ALL");
  const [assignedFilter, setAssignedFilter] = useState("ALL");
  const [createdFrom, setCreatedFrom] = useState(getTodayInputValue());
  const [createdTo, setCreatedTo] = useState(getTodayInputValue());
  const [sortBy, setSortBy] = useState<"newest" | "oldest">("newest");
  const [isFilterModalOpen, setIsFilterModalOpen] = useState(false);
  const [updatingTicketId, setUpdatingTicketId] = useState<string | null>(null);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [reassigningTicketId, setReassigningTicketId] = useState<string | null>(null);
  const [answerNoteModalOpen, setAnswerNoteModalOpen] = useState(false);
  const [pendingAnswerTicketId, setPendingAnswerTicketId] = useState<string | null>(null);
  const [resolutionNoteDraft, setResolutionNoteDraft] = useState("");
  const [noteModalMode, setNoteModalMode] = useState<"answer" | "edit">("answer");
  const [answeredNoteModalEnabled, setAnsweredNoteModalEnabled] = useState(true);
  const [now, setNow] = useState<number>(Date.now());
  const [currentPage, setCurrentPage] = useState(1);
  const [pageLimit, setPageLimit] = useState(5);
  const { currentTime } = useWibClock();
  const istirahatPlayedRef = useRef<boolean>(false);
  const lastTicketTimeRef = useRef<number>(Date.now());

  const totalTickets = tickets.length;
  const openTickets = useMemo(
    () => tickets.filter((ticket) => ticket.status !== "CLOSED").length,
    [tickets]
  );

  const filteredBaseTickets = useMemo(() => {
    let result = [...tickets];
    const normalizedKeyword = keyword.trim().toLowerCase();
    if (normalizedKeyword) {
      result = result.filter(
        (ticket) =>
          ticket.subject.toLowerCase().includes(normalizedKeyword) ||
          ticket.id.toLowerCase().includes(normalizedKeyword) ||
          ticket.link.toLowerCase().includes(normalizedKeyword)
      );
    }

    if (statusFilter !== "ALL") {
      result = result.filter((ticket) => ticket.status === statusFilter);
    }

    if (assignedFilter === "ME") {
      result = result.filter((ticket) => ticket.assignedAgent?.name === agentName);
    } else if (assignedFilter === "UNASSIGNED") {
      result = result.filter((ticket) => !ticket.assignedAgent?.id);
    } else if (assignedFilter !== "ALL") {
      result = result.filter((ticket) => ticket.assignedAgent?.id === assignedFilter);
    }

    if (createdFrom) {
      const fromDate = new Date(createdFrom);
      fromDate.setHours(0, 0, 0, 0);
      result = result.filter((ticket) => new Date(ticket.createdAt) >= fromDate);
    }

    if (createdTo) {
      const toDate = new Date(createdTo);
      toDate.setHours(23, 59, 59, 999);
      result = result.filter((ticket) => new Date(ticket.createdAt) <= toDate);
    }

    result.sort((a, b) => {
      const first = new Date(a.createdAt).getTime();
      const second = new Date(b.createdAt).getTime();
      return sortBy === "newest" ? second - first : first - second;
    });

    return result;
  }, [
    tickets,
    keyword,
    statusFilter,
    assignedFilter,
    createdFrom,
    createdTo,
    sortBy,
    agentName,
  ]);

  const filteredTickets = useMemo(() => {
    let result = filteredBaseTickets;

    // Apply pagination
    const offset = (currentPage - 1) * pageLimit;
    result = result.slice(offset, offset + pageLimit);

    return result;
  }, [filteredBaseTickets, currentPage, pageLimit]);

  const totalFilteredTickets = useMemo(() => {
    return filteredBaseTickets.length;
  }, [filteredBaseTickets]);

  const totalPages = Math.max(1, Math.ceil(totalFilteredTickets / pageLimit));

  const fetchTickets = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams();

    if (createdFrom) {
      params.set("createdFrom", createdFrom);
    }

    if (createdTo) {
      params.set("createdTo", createdTo);
    }

    const queryString = params.toString();
    const response = await fetch(`/api/tickets${queryString ? `?${queryString}` : ""}`);
    const data = await response.json();
    setTickets(data.tickets ?? []);
    setLoading(false);
  }, [createdFrom, createdTo]);

  const fetchAgents = async () => {
    const response = await fetch("/api/agents");
    const data = await response.json();
    setAgents(data.agents ?? []);
  };

  const reassignTicket = async (ticketId: string, agentId: string | null) => {
    setReassigningTicketId(ticketId);
    try {
      const response = await fetch(`/api/tickets/${ticketId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assignedAgentId: agentId }),
      });

      if (response.ok) {
        await fetchTickets();
      }
    } finally {
      setReassigningTicketId(null);
    }
  };

  const takeTicket = async (ticketId: string) => {
    // Find current agent's ID from agents list
    const currentAgent = agents.find((a) => a.name === agentName);
    if (!currentAgent) return;
    await reassignTicket(ticketId, currentAgent.id);
  };

  useEffect(() => {
    const activeTickets = tickets.filter(
      (ticket) => ticket.status !== "ANSWERED"
    );

    // Update last ticket time if there are active tickets
    if (activeTickets.length > 0) {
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
  }, [tickets]);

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

      setAuthChecked(true);
      await fetchAgents();
      setAnsweredNoteModalEnabled(localStorage.getItem("answeredNoteModalEnabled") !== "false");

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
  }, [router]);

  useEffect(() => {
    if (!authChecked) return;

    void fetchTickets();
  }, [authChecked, fetchTickets]);

  useEffect(() => {
    if (!authChecked) return;

    const socket: Socket = io({
      path: "/socket.io",
    });

    socket.on("tickets:updated", () => {
      void fetchTickets();
    });

    return () => {
      socket.disconnect();
    };
  }, [authChecked, fetchTickets]);

  useEffect(() => {
    const interval = setInterval(() => {
      setNow(Date.now());
    }, 1000);

    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    setCurrentPage(1);
  }, [
    keyword,
    statusFilter,
    assignedFilter,
    createdFrom,
    createdTo,
    sortBy,
    pageLimit,
  ]);

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const resetFilters = () => {
    setKeyword("");
    setStatusFilter("ALL");
    setAssignedFilter("ALL");
    setCreatedFrom(getTodayInputValue());
    setCreatedTo(getTodayInputValue());
    setSortBy("newest");
  };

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

  const updateTicketStatus = async (ticketId: string, newStatus: string, resolutionNote?: string) => {
    setUpdatingTicketId(ticketId);
    try {
      const response = await fetch(`/api/tickets/${ticketId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus, resolutionNote }),
      });

      if (response.ok) {
        await fetchTickets();
      }
    } finally {
      setUpdatingTicketId(null);
    }
  };

  const closeAnswerNoteModal = () => {
    if (updatingTicketId) return;
    setAnswerNoteModalOpen(false);
    setPendingAnswerTicketId(null);
    setResolutionNoteDraft("");
    setNoteModalMode("answer");
  };

  const submitAnsweredWithNote = async (note: string) => {
    if (!pendingAnswerTicketId) return;
    const currentTicket = tickets.find((ticket) => ticket.id === pendingAnswerTicketId);
    const nextStatus = noteModalMode === "edit" ? (currentTicket?.status ?? "ANSWERED") : "ANSWERED";
    await updateTicketStatus(pendingAnswerTicketId, nextStatus, note);
    closeAnswerNoteModal();
  };

  const handleStatusSelect = async (ticketId: string, nextStatus: string) => {
    if (nextStatus === "ANSWERED" && answeredNoteModalEnabled) {
      const currentTicket = tickets.find((ticket) => ticket.id === ticketId);
      setPendingAnswerTicketId(ticketId);
      setResolutionNoteDraft(currentTicket?.resolutionNote ?? "");
      setNoteModalMode("answer");
      setAnswerNoteModalOpen(true);
      return;
    }

    await updateTicketStatus(ticketId, nextStatus);
  };

  const getElapsedTime = (assignedAt: string | null | undefined) => {
    if (!assignedAt) return "-";
    
    const assigned = new Date(assignedAt).getTime();
    const diff = now - assigned;
    
    const hours = Math.floor(diff / 3600000);
    const minutes = Math.floor((diff % 3600000) / 60000);
    const seconds = Math.floor((diff % 60000) / 1000);
    
    if (hours > 0) {
      return `${hours}h ${minutes}m`;
    } else if (minutes > 0) {
      return `${minutes}m ${seconds}s`;
    } else {
      return `${seconds}s`;
    }
  };

  const formatTicketDate = (dateString: string) => {
    const date = new Date(dateString);
    return date.toLocaleString("id-ID", {
      timeZone: "Asia/Jakarta",
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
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

        <div className="min-w-0 flex-1 px-5 py-7 md:px-8 md:py-8">
          <DashboardBreadcrumb />
          <header className="mb-6 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div>
              <p className="text-xs uppercase tracking-[0.4em] text-zinc-500">Tickets</p>
              <h1 className="mt-1.5 text-2xl font-semibold">Ticket Queue</h1>
              <p className="mt-1 text-sm text-zinc-600">
                All incoming support tickets and assignments.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <TimeShiftBadge time={currentTime} />
              <Badge variant="outline">Total {totalTickets}</Badge>
              <Badge variant="success">Open {openTickets}</Badge>
            </div>
          </header>

          <Dialog open={isFilterModalOpen} onOpenChange={setIsFilterModalOpen}>
          <Card>
            <CardHeader className="border-b border-zinc-200 px-4 py-3.5 md:flex-row md:items-center md:justify-between">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-400">Ticket list</p>
                <CardTitle className="mt-1 text-base">Latest assignments</CardTitle>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
                <div className="relative min-w-0 sm:w-72">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
                  <Input
                    value={keyword}
                    onChange={(event) => setKeyword(event.target.value)}
                    placeholder="Search subject, ID, or link"
                    className="pl-9"
                  />
                </div>
                <select
                  value={pageLimit}
                  onChange={(e) => setPageLimit(parseInt(e.target.value, 10))}
                  aria-label="Rows per page"
                  className="h-9 rounded-md border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-700 shadow-sm outline-none focus:border-zinc-400 focus:ring-2 focus:ring-zinc-200"
                >
                  <option value={5}>5 / page</option>
                  <option value={10}>10 / page</option>
                  <option value={20}>20 / page</option>
                  <option value={50}>50 / page</option>
                </select>
                <DialogTrigger
                  render={<Button variant="outline" className="w-full sm:w-auto" />}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  Filters
                </DialogTrigger>
              </div>
            </CardHeader>

            <CardContent className="p-0">
              <Table className="min-w-[980px] table-fixed">
                <TableHeader className="bg-zinc-50">
                  <TableRow className="hover:bg-zinc-50">
                    <TableHead className="w-[30%]">Subject</TableHead>
                    <TableHead className="w-[15%]">Date</TableHead>
                    <TableHead className="w-[15%]">Agent</TableHead>
                    <TableHead className="w-[14%]">Status</TableHead>
                    <TableHead className="w-[10%]">Elapsed</TableHead>
                    <TableHead className="w-[16%] text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={6} className="h-24 text-center text-zinc-500">Loading tickets...</TableCell>
                  </TableRow>
                ) : filteredTickets.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="h-24 text-center text-zinc-500">No tickets match current filters.</TableCell>
                  </TableRow>
                ) : (
                  filteredTickets.map((ticket) => (
                    // A transferred ticket is persisted as ANSWERED + unassigned.
                    // We show it as TRANSFERRED for clearer operational visibility.
                    (() => {
                      const isTransferred = ticket.status === "ANSWERED" && !ticket.assignedAgentId;
                      return (
                    <TableRow key={ticket.id}>
                      <TableCell>
                        <p className="truncate font-medium text-zinc-900" title={ticket.subject}>{ticket.subject}</p>
                        <p className="mt-0.5 truncate font-mono text-[10px] text-zinc-400">{ticket.id}</p>
                      </TableCell>
                      <TableCell className="text-xs leading-5 text-zinc-500">{formatTicketDate(ticket.createdAt)}</TableCell>
                      <TableCell className="text-zinc-500">
                        {ticket.status === "NEW" ? (
                          <Button
                            onClick={() => takeTicket(ticket.id)}
                            disabled={reassigningTicketId === ticket.id}
                            size="sm"
                          >
                            {reassigningTicketId === ticket.id ? "Taking..." : "Take"}
                          </Button>
                        ) : (
                          <select
                            value={ticket.assignedAgent?.id ?? ""}
                            onChange={(e) => {
                              const val = e.target.value;
                              reassignTicket(ticket.id, val === "" ? null : val);
                            }}
                            disabled={reassigningTicketId === ticket.id}
                            aria-label={`Assigned agent for ${ticket.subject}`}
                            className="h-8 w-full rounded-md border border-zinc-200 bg-white px-2 text-xs font-medium text-zinc-700 outline-none focus:border-zinc-400 focus:ring-2 focus:ring-zinc-200 disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            <option value="">Unassign</option>
                            {agents.map((agent) => (
                              <option key={agent.id} value={agent.id}>
                                {agent.name}
                              </option>
                            ))}
                          </select>
                        )}
                      </TableCell>
                      <TableCell>
                          <select
                            value={ticket.status}
                            onChange={(e) => void handleStatusSelect(ticket.id, e.target.value)}
                            disabled={updatingTicketId === ticket.id}
                            aria-label={`Status for ${ticket.subject}`}
                            className={`h-8 w-full rounded-md px-2 text-[11px] font-semibold outline-none ring-offset-1 focus:ring-2 focus:ring-zinc-300 ${
                              ticket.status === "NEW"
                                ? "bg-orange-500 text-white"
                                : ticket.status === "ASSIGNED"
                                ? "bg-blue-500 text-white"
                                : ticket.status === "INPROG"
                                ? "bg-purple-500 text-white"
                                : ticket.status === "CHECKING"
                                ? "bg-cyan-500 text-white"
                                : isTransferred
                                ? "bg-amber-500 text-white"
                                : ticket.status === "ANSWERED"
                                ? "bg-emerald-500 text-white"
                                : "bg-zinc-400 text-zinc-950"
                            } disabled:opacity-60 disabled:cursor-not-allowed`}
                          >
                            <option value="NEW">UNASSIGNED</option>
                            <option value="ASSIGNED">ASSIGNED</option>
                            <option value="INPROG">IN PROGRESS</option>
                            <option value="CHECKING">CHECKING</option>
                            <option value="ANSWERED">{isTransferred ? "TRANSFERRED" : "ANSWERED"}</option>
                          </select>
                      </TableCell>
                      <TableCell className="text-xs font-medium text-zinc-500">
                        {(ticket.status === "ASSIGNED" || ticket.status === "INPROG") ? getElapsedTime(ticket.assignedAt) : "-"}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center justify-end gap-1.5">
                        {ticket.status === "ANSWERED" ? (
                          <Button
                            onClick={() => {
                              setPendingAnswerTicketId(ticket.id);
                              setResolutionNoteDraft(ticket.resolutionNote ?? "");
                              setNoteModalMode("edit");
                              setAnswerNoteModalOpen(true);
                            }}
                            variant="outline"
                            size="sm"
                            title={ticket.resolutionNote?.trim() ? "Edit note" : "Add note"}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Note
                          </Button>
                        ) : null}
                        <Button
                          onClick={() => window.open(ticket.link, "_blank", "noreferrer")}
                          size="sm"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          Open
                        </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                      );
                    })()
                  ))
                )}
                </TableBody>
              </Table>

              <div className="flex flex-col gap-3 border-t border-zinc-200 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="text-xs text-zinc-500">
                Page {currentPage} of {totalPages} • Showing {filteredTickets.length} of {totalFilteredTickets}
              </div>
              <div className="flex gap-2">
                <Button
                  onClick={() => setCurrentPage(Math.max(1, currentPage - 1))}
                  disabled={currentPage === 1}
                  variant="outline"
                  size="sm"
                >
                  Previous
                </Button>
                <Button
                  onClick={() => setCurrentPage(currentPage + 1)}
                  disabled={currentPage >= totalPages}
                  variant="outline"
                  size="sm"
                >
                  Next
                </Button>
              </div>
              </div>
            </CardContent>
          </Card>

          <DialogContent className="max-w-xl">
            <DialogHeader>
              <DialogTitle>Ticket filters</DialogTitle>
              <DialogDescription>
                Narrow the queue by status, assigned agent, sorting, and creation date.
              </DialogDescription>
            </DialogHeader>

            <div className="grid gap-4 py-1">
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="grid gap-1.5 text-xs font-medium text-zinc-600">
                  Status
                  <select
                    value={statusFilter}
                    onChange={(event) =>
                      setStatusFilter(event.target.value as "ALL" | Ticket["status"])
                    }
                    className="h-9 rounded-md border border-zinc-200 bg-white px-3 text-sm text-zinc-700 outline-none focus:border-zinc-400 focus:ring-2 focus:ring-zinc-200"
                  >
                    <option value="ALL">All Statuses</option>
                    <option value="NEW">Unassigned</option>
                    <option value="ASSIGNED">Assigned</option>
                    <option value="INPROG">In Progress</option>
                    <option value="CHECKING">Checking</option>
                    <option value="ANSWERED">Answered</option>
                    <option value="CLOSED">Closed</option>
                  </select>
                </label>
                <label className="grid gap-1.5 text-xs font-medium text-zinc-600">
                  Agent
                  <select
                    value={assignedFilter}
                    onChange={(event) => setAssignedFilter(event.target.value)}
                    className="h-9 rounded-md border border-zinc-200 bg-white px-3 text-sm text-zinc-700 outline-none focus:border-zinc-400 focus:ring-2 focus:ring-zinc-200"
                  >
                    <option value="ALL">All Agents</option>
                    <option value="ME">My Agent</option>
                    <option value="UNASSIGNED">Unassigned</option>
                    {agents.map((agent) => (
                      <option key={agent.id} value={agent.id}>
                        {agent.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-1.5 text-xs font-medium text-zinc-600">
                  Sort
                  <select
                    value={sortBy}
                    onChange={(event) => setSortBy(event.target.value as "newest" | "oldest")}
                    className="h-9 rounded-md border border-zinc-200 bg-white px-3 text-sm text-zinc-700 outline-none focus:border-zinc-400 focus:ring-2 focus:ring-zinc-200"
                  >
                    <option value="newest">Newest</option>
                    <option value="oldest">Oldest</option>
                  </select>
                </label>
              </div>

              <label className="grid gap-1.5 text-xs font-medium text-zinc-600">
                Created date
                <DateRangePicker
                  from={createdFrom}
                  to={createdTo}
                  onChange={(range) => {
                    setCreatedFrom(range.from);
                    setCreatedTo(range.to);
                  }}
                />
              </label>
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={resetFilters}>Reset filters</Button>
              <DialogClose render={<Button />}>Done</DialogClose>
            </DialogFooter>
          </DialogContent>
          </Dialog>

          <Dialog
            open={answerNoteModalOpen && Boolean(pendingAnswerTicketId)}
            onOpenChange={(open) => !open && closeAnswerNoteModal()}
          >
            {pendingAnswerTicketId ? (
              <DialogContent className="max-w-xl">
                <DialogHeader>
                  <p className="text-xs font-medium uppercase tracking-[0.18em] text-muted-foreground">Daily report note</p>
                  <DialogTitle>
                  {noteModalMode === "edit" ? "Update Ticket Note" : "Mark Ticket as Answered"}
                  </DialogTitle>
                  <DialogDescription>
                  {noteModalMode === "edit"
                    ? "Update the note for this answered ticket."
                    : "Add an optional note for today&apos;s report."}
                  </DialogDescription>
                </DialogHeader>

                <textarea
                  value={resolutionNoteDraft}
                  onChange={(event) => setResolutionNoteDraft(event.target.value)}
                  rows={5}
                  placeholder="Write what was done for this case (optional)."
                  className="mt-4 w-full rounded-xl border border-zinc-200 bg-white px-4 py-3 text-sm text-zinc-900 focus:border-zinc-400 focus:outline-none"
                />

                <DialogFooter className="sm:flex-wrap">
                  <Button
                    onClick={closeAnswerNoteModal}
                    variant="outline"
                  >
                    Cancel
                  </Button>
                  <Button
                    onClick={() => void submitAnsweredWithNote("")}
                    disabled={Boolean(updatingTicketId)}
                    variant="outline"
                  >
                    {noteModalMode === "edit" ? "Clear Note" : "Skip Note"}
                  </Button>
                  <Button
                    onClick={() => void submitAnsweredWithNote(resolutionNoteDraft)}
                    disabled={Boolean(updatingTicketId)}
                  >
                    {noteModalMode === "edit" ? "Save Note" : "Save & Answer"}
                  </Button>
                </DialogFooter>
              </DialogContent>
            ) : null}
          </Dialog>

        </div>
      </div>
    </div>
  );
}
