"use client";

import { useCallback, useEffect, useState, useMemo, useRef } from "react";
import { useRouter } from "next/navigation";
import { io, type Socket } from "socket.io-client";
import { toast } from "react-toastify";
import Sidebar from "@/components/Sidebar";
import DashboardBreadcrumb from "@/components/DashboardBreadcrumb";
import TimeShiftBadge from "@/components/TimeShiftBadge";
import WhatsNewModal from "@/components/WhatsNewModal";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { DASHBOARD_RELEASE_NOTES } from "@/lib/release-notes";
import { useWibClock, type WibClockSnapshot } from "@/lib/use-wib-clock";

type InprogReminderPayload = {
  ticketId: string;
  subject: string;
  link: string;
  agentId: string;
  agentName: string;
  occurredAt: string;
};

type Ticket = {
  id: string;
  subject: string;
  link: string;
  status: "NEW" | "ASSIGNED" | "INPROG" | "CHECKING" | "ANSWERED";
  createdAt: string;
  answeredAt?: string | null;
  assignedAgent?: {
    name: string;
  } | null;
};

type Agent = {
  id: string;
  name: string;
  isActive: boolean;
};

type AgentLoadDto = {
  id: unknown;
  name: unknown;
  isActive: unknown;
};

type ShiftApi = {
  mode: string;
  timezone: string;
  tanggal: number;
  jam: string;
  shift_aktif: string[];
  total: number;
  data: Array<{ nama: string; shift: string }>;
};

type AnimatedNumberProps = {
  value: number;
  className?: string;
};

function AnimatedNumber({ value, className }: AnimatedNumberProps) {
  const [displayValue, setDisplayValue] = useState(value);
  const rafIdRef = useRef<number | null>(null);
  const valueRef = useRef(value);

  useEffect(() => {
    if (rafIdRef.current) {
      cancelAnimationFrame(rafIdRef.current);
    }

    const from = valueRef.current;
    const to = value;

    if (from === to) return;

    const duration = 420;
    const startTime = performance.now();

    const animate = (currentTime: number) => {
      const elapsed = currentTime - startTime;
      const progress = Math.min(elapsed / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      const nextValue = Math.round(from + (to - from) * eased);

      valueRef.current = nextValue;
      setDisplayValue(nextValue);

      if (progress < 1) {
        rafIdRef.current = requestAnimationFrame(animate);
      } else {
        valueRef.current = to;
        rafIdRef.current = null;
      }
    };

    rafIdRef.current = requestAnimationFrame(animate);

    return () => {
      if (rafIdRef.current) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
    };
  }, [value]);

  return <span className={className}>{displayValue}</span>;
}

export default function DashboardPage() {
  const router = useRouter();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [agentName, setAgentName] = useState<string | null>(null);
  const [authChecked, setAuthChecked] = useState(true);
  const [isOnline, setIsOnline] = useState<boolean | null>(null);
  const [statusUpdating, setStatusUpdating] = useState(false);
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [currentAgentId, setCurrentAgentId] = useState<string | null>(null);
  const [shiftApi, setShiftApi] = useState<ShiftApi | null>(null);
  const [releaseNotes, setReleaseNotes] = useState(DASHBOARD_RELEASE_NOTES);
  const istirahatPlayedRef = useRef<boolean>(false);
  const ticketsRef = useRef<Ticket[]>([]);

  // Totals come from server-side aggregated stats when available
  const [serverTotals, setServerTotals] = useState<{
    totalTickets: number;
    answeredTickets: number;
    assignedTickets: number;
    inprogTickets: number;
  } | null>(null);

  const totalTickets = useMemo(() => {
    if (serverTotals) return serverTotals.totalTickets;
    // Fallback: compute from tickets array if serverTotals not available
    const now = new Date();
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();

    return tickets.filter((ticket) => {
      const ticketDate = new Date(ticket.createdAt);
      return ticketDate.getMonth() === currentMonth && ticketDate.getFullYear() === currentYear;
    }).length;
  }, [tickets, serverTotals]);

  const assignedTickets = useMemo(
    () => (serverTotals ? serverTotals.assignedTickets : tickets.filter((ticket) => ticket.status === "ASSIGNED").length),
    [tickets, serverTotals]
  );

  const inprogTickets = useMemo(
    () => (serverTotals ? serverTotals.inprogTickets : tickets.filter((ticket) => ticket.status === "INPROG").length),
    [tickets, serverTotals]
  );

  const answeredTickets = useMemo(() => {
    if (serverTotals) return serverTotals.answeredTickets;
    const now = new Date();
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();

    return tickets.filter((ticket) => {
      if (ticket.status !== "ANSWERED" || !ticket.answeredAt) {
        return false;
      }
      const answeredDate = new Date(ticket.answeredAt);
      return answeredDate.getMonth() === currentMonth && answeredDate.getFullYear() === currentYear;
    }).length;
  }, [tickets, serverTotals]);

  const onlineAgents = useMemo(() => agents.filter((agent) => agent.isActive), [agents]);
  const offlineAgents = useMemo(() => agents.filter((agent) => !agent.isActive), [agents]);

  const [serverRecentTrend, setServerRecentTrend] = useState<Array<{ label: string; created: number; resolved: number }>|null>(null);

  const recentTrend = useMemo(() => {
    const formatter = new Intl.DateTimeFormat("en-GB", {
      day: "2-digit",
      month: "short",
      timeZone: "Asia/Jakarta",
    });

    const toJakartaDateKey = (dateInput: string) =>
      new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Jakarta",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date(dateInput));

    // Build maps for efficient lookup
    const createdByDay = new Map<string, number>();
    const resolvedByDay = new Map<string, number>();

    // If server-provided trend is available, use it directly
    if (serverRecentTrend) return serverRecentTrend;

    tickets.forEach((ticket) => {
      const createdKey = toJakartaDateKey(ticket.createdAt);
      createdByDay.set(createdKey, (createdByDay.get(createdKey) ?? 0) + 1);

      if (ticket.answeredAt) {
        const resolvedKey = toJakartaDateKey(ticket.answeredAt);
        resolvedByDay.set(resolvedKey, (resolvedByDay.get(resolvedKey) ?? 0) + 1);
      }
    });

    const days: string[] = [];
    for (let index = 6; index >= 0; index -= 1) {
      const day = new Date();
      day.setDate(day.getDate() - index);
      const key = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Jakarta",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(day);
      days.push(key);
    }

    return days.map((dayKey) => ({
      label: formatter.format(new Date(`${dayKey}T00:00:00+07:00`)),
      created: createdByDay.get(dayKey) ?? 0,
      resolved: resolvedByDay.get(dayKey) ?? 0,
    }));
  }, [tickets, serverRecentTrend]);

  const agentLoadIndicators = useMemo(() => {
    // If server provided agent loads, use those values
    // server provides agentLoads with id, name, isActive, ticketLoad
    // Map by agent id for quick lookup
    // Fallback to computing from tickets if server data not present
    return (function build() {
      const agentLoadsMap = new Map<string, number>();

      tickets.forEach((ticket) => {
        const isTrackedLoadStatus = ticket.status === "ASSIGNED" || ticket.status === "INPROG" || ticket.status === "CHECKING";

        if (!isTrackedLoadStatus || !ticket.assignedAgent?.name) {
          return;
        }

        const agentTicketLoad = agentLoadsMap.get(ticket.assignedAgent.name) ?? 0;
        agentLoadsMap.set(ticket.assignedAgent.name, agentTicketLoad + 1);
      });

      const merged = agents
        .map((agent) => {
          const ticketLoad = agentLoadsMap.get(agent.name) ?? 0;
          return {
            id: agent.id,
            name: agent.name,
            isActive: agent.isActive,
            ticketLoad,
            needsAttention: ticketLoad > 4,
          };
        })
        .sort((first, second) => second.ticketLoad - first.ticketLoad || first.name.localeCompare(second.name));

      return merged;
    })();
  }, [agents, tickets]);

  const highLoadAgentCount = useMemo(() => {
    return agentLoadIndicators.filter((agent) => agent.needsAttention).length;
  }, [agentLoadIndicators]);

  const totalActiveLoad = useMemo(() => {
    return agentLoadIndicators.reduce((total, agent) => total + agent.ticketLoad, 0);
  }, [agentLoadIndicators]);

  const averageLoadPerAgent = useMemo(() => {
    if (agentLoadIndicators.length === 0) {
      return 0;
    }

    return totalActiveLoad / agentLoadIndicators.length;
  }, [agentLoadIndicators, totalActiveLoad]);

  const peakLoad = useMemo(() => {
    if (agentLoadIndicators.length === 0) {
      return 0;
    }

    return Math.max(...agentLoadIndicators.map((agent) => agent.ticketLoad));
  }, [agentLoadIndicators]);

  const overallLoadStatus = useMemo(() => {
    if (highLoadAgentCount > 0) {
      return "High / Need Attention";
    }

    if (averageLoadPerAgent >= 3) {
      return "Medium";
    }

    return "Normal";
  }, [averageLoadPerAgent, highLoadAgentCount]);

  const loadBandCounts = useMemo(() => {
    return agentLoadIndicators.reduce(
      (accumulator, agent) => {
        if (agent.ticketLoad >= 5) {
          accumulator.high += 1;
        } else if (agent.ticketLoad >= 3) {
          accumulator.medium += 1;
        } else {
          accumulator.normal += 1;
        }

        return accumulator;
      },
      { normal: 0, medium: 0, high: 0 }
    );
  }, [agentLoadIndicators]);

  const monitoredAgentCount = Math.max(1, agentLoadIndicators.length);

  const mapAgentLoadToAgent = (entry: AgentLoadDto): Agent => ({
    id: String(entry.id),
    name: String(entry.name),
    isActive: Boolean(entry.isActive),
  });

  const fetchAgents = async () => {
    const response = await fetch("/api/agents");
    const data = await response.json();
    setAgents(data.agents ?? []);
  };

  const shouldPlayNotification = (prevTickets: Ticket[], nextTickets: Ticket[]) => {
    if (prevTickets.length === 0) {
      return false;
    }

    const previousById = new Map(prevTickets.map((ticket) => [ticket.id, ticket]));

    return nextTickets.some((ticket) => {
      const previous = previousById.get(ticket.id);

      if (!previous) {
        return true;
      }

      const becameAssigned =
        ticket.status === "ASSIGNED" &&
        (previous.status !== "ASSIGNED" ||
          previous.assignedAgent?.name !== ticket.assignedAgent?.name);

      return becameAssigned;
    });
  };

  const fetchShiftApi = async () => {
    try {
      const response = await fetch("/api/shift");
      if (!response.ok) {
        throw new Error("Failed to fetch shift data");
      }

      const data = (await response.json()) as ShiftApi;
      setShiftApi(data);
    } catch {
      // Shift info is optional for overview cards.
    }
  };

  const resolveShiftText = useCallback(({ wibTime, hours }: WibClockSnapshot) => {
    // Determine shift from API data based on logged-in agent
    let shift = "";
    let startHours = 0;
    let endHours = 0;

    if (shiftApi && agentName) {
      // Cari shift user dari API
      const userShiftData = shiftApi.data.find(
        (item) => item.nama.toLowerCase() === agentName.toLowerCase()
      );

      if (userShiftData) {
        shift = userShiftData.shift;
        // Map shift ke start time dan end time
        switch (shift) {
          case "P1":
            startHours = 6;
            endHours = 14;
            break;
          case "P":
            startHours = 8;
            endHours = 16;
            break;
          case "S":
            startHours = 14;
            endHours = 22;
            break;
          case "M":
            startHours = 22;
            endHours = 6;
            break;
          default:
            shift = "";
        }
      }
    }

    // Fallback: kalau tidak ada data dari API, hitung berdasarkan jam sekarang
    if (!shift) {
      if (hours >= 6 && hours < 14) {
        shift = "P1";
        startHours = 6;
        endHours = 14;
      } else if (hours >= 8 && hours < 16) {
        shift = "P";
        startHours = 8;
        endHours = 16;
      } else if (hours >= 14 && hours < 22) {
        shift = "S";
        startHours = 14;
        endHours = 22;
      } else {
        shift = "M";
        startHours = 22;
        endHours = 6;
      }
    }

    // Calculate countdown: check if shift started or not
    let countdownTime = "";
    let isShiftActive = false;

    if (shift === "M") {
      // Shift malam: 22:00 - 06:00
      isShiftActive = hours >= 22 || hours < 6;
    } else {
      // Shift lainnya
      isShiftActive = hours >= startHours && hours < endHours;
    }

    if (isShiftActive) {
      // Shift sudah mulai, hitung mundur sampai selesai
      const endTime = new Date(wibTime);
      if (shift === "M" && hours < 6) {
        // Shift M berakhir pagi ini jam 6
        endTime.setHours(endHours, 0, 0, 0);
      } else if (shift === "M" && hours >= 22) {
        // Shift M berakhir besok pagi jam 6
        endTime.setDate(endTime.getDate() + 1);
        endTime.setHours(endHours, 0, 0, 0);
      } else {
        // Shift normal hari ini
        endTime.setHours(endHours, 0, 0, 0);
      }

      const diffMs = endTime.getTime() - wibTime.getTime();
      const diffHours = Math.floor(diffMs / 3600000);
      const diffMinutes = Math.floor((diffMs % 3600000) / 60000);
      countdownTime = `Ends in ${diffHours}h ${diffMinutes}m`;
    } else {
      // Shift belum mulai, hitung mundur sampai mulai
      const startTime = new Date(wibTime);
      if (shift === "M" && hours < 22) {
        // Shift M mulai malam ini jam 22
        startTime.setHours(startHours, 0, 0, 0);
      } else if (hours >= endHours) {
        // Shift sudah lewat hari ini, mulai besok
        startTime.setDate(startTime.getDate() + 1);
        startTime.setHours(startHours, 0, 0, 0);
      } else {
        // Shift hari ini tapi belum mulai
        startTime.setHours(startHours, 0, 0, 0);
      }

      const diffMs = startTime.getTime() - wibTime.getTime();
      const diffHours = Math.floor(diffMs / 3600000);
      const diffMinutes = Math.floor((diffMs % 3600000) / 60000);
      countdownTime = `Starts in ${diffHours}h ${diffMinutes}m`;
    }

    return `Shift ${shift} • ${countdownTime}`;
  }, [agentName, shiftApi]);

  const { currentTime, shiftText } = useWibClock({
    resolveShiftText,
  });

  // Check for istirahat sound based on database timestamp
  useEffect(() => {
    if (tickets.length === 0) return;

    const lastSeenKey = "lastTicketSeenAt";

    const getLatestTicketTime = () => {
      const latestTicket = tickets.reduce((latest, current) => {
        const latestTime = new Date(latest.createdAt).getTime();
        const currentTime = new Date(current.createdAt).getTime();
        return currentTime > latestTime ? current : latest;
      }, tickets[0]);
      return new Date(latestTicket.createdAt).getTime();
    };

    const latestTicketTime = getLatestTicketTime();
    const storedLastSeen = parseInt(localStorage.getItem(lastSeenKey) ?? "0", 10);

    // On first load, set last seen and skip playing
    if (!storedLastSeen) {
      localStorage.setItem(lastSeenKey, String(latestTicketTime));
      return;
    }

    // If there is a newer ticket, reset play flag and update last seen
    if (latestTicketTime > storedLastSeen) {
      istirahatPlayedRef.current = false;
      localStorage.setItem(lastSeenKey, String(latestTicketTime));
    }

    const checkIstirahat = () => {
      // Hitung selisih waktu dari ticket terakhir
      const timeSinceLastTicket = Date.now() - latestTicketTime;
      const oneMinute = 45 * 60 * 1000;

      // Play istirahat sound jika:
      // 1. Sudah 1 menit sejak tiket terakhir (berdasarkan DB)
      // 2. Belum pernah play sejak tiket terakhir
      if (timeSinceLastTicket >= oneMinute && !istirahatPlayedRef.current) {
        console.log("1 minute passed since last ticket (DB check), playing istirahat sound...");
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
    };

    // Check immediately
    checkIstirahat();

    // Check every 5 seconds
    const interval = setInterval(checkIstirahat, 5000);
    return () => clearInterval(interval);
  }, [tickets]);

  useEffect(() => {
    fetchShiftApi();
    const interval = setInterval(fetchShiftApi, 60000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    const initialize = async () => {
      const storedName = localStorage.getItem("agentName");
      if (!storedName) {
        router.replace("/login");
        return;
      }

      setAgentName(storedName);

      try {
        const [authResponse, ticketsResponse, agentResponse] = await Promise.all([
          fetch("/api/auth/me", { cache: "no-store" }),
          fetch("/api/tickets/stats"),
          fetch(`/api/agents?name=${encodeURIComponent(storedName)}`),
        ]);

        if (!authResponse.ok) {
          router.replace("/login");
          return;
        }

        const authData = await authResponse.json();
        setIsAdmin(Boolean(authData?.user?.isAdmin));
        setCurrentAgentId(
          typeof authData?.user?.agent?.id === "string" ? authData.user.agent.id : null
        );

        if (ticketsResponse.ok) {
          const ticketData = await ticketsResponse.json();
          if (ticketData.totals) {
            setServerTotals(ticketData.totals);
          }
          if (Array.isArray(ticketData.recentTrend)) {
            setServerRecentTrend(ticketData.recentTrend);
          }

          if (Array.isArray(ticketData.agentLoads)) {
            const nextAgents: Agent[] = ticketData.agentLoads.map((entry: AgentLoadDto) =>
              mapAgentLoadToAgent(entry)
            );
            setAgents((prev) => {
              const byId = new Map(prev.map((p) => [p.id, p]));
              nextAgents.forEach((na: Agent) => byId.set(na.id, { ...(byId.get(na.id) ?? {}), ...na }));
              return Array.from(byId.values());
            });
          }

          // Keep tickets minimal on client
          setTickets([]);
          ticketsRef.current = [];
        }

        if (agentResponse.ok) {
          const agentData = await agentResponse.json();
          if (typeof agentData?.agent?.isActive === "boolean") {
            setIsOnline(agentData.agent.isActive);
          }
        }
      } catch {
        setIsAdmin(false);
        setCurrentAgentId(null);
      }

      setAuthChecked(true);
    };

    void initialize();
  }, [router]);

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
    if (!authChecked) return;
    fetchAgents();
    
    const socket: Socket = io({
      path: "/socket.io",
    });

    socket.on("tickets:updated", async () => {
      const response = await fetch("/api/tickets/stats");
      const data = await response.json();
      const nextTickets = data.tickets ?? [];
      const shouldNotify = shouldPlayNotification(ticketsRef.current, nextTickets);

      ticketsRef.current = nextTickets;
      setTickets(nextTickets);

      if (shouldNotify) {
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

      fetchAgents();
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
  }, [authChecked, agentName, currentAgentId]);

  useEffect(() => {
    const loadPublicSettings = async () => {
      try {
        const response = await fetch("/api/settings/public");
        const data = await response.json();

        if (!response.ok) {
          return;
        }

        const nextVersion =
          typeof data?.version === "string" && data.version.trim()
            ? data.version.trim()
            : DASHBOARD_RELEASE_NOTES.version;
        const nextTitle =
          typeof data?.whatsNew?.title === "string" && data.whatsNew.title.trim()
            ? data.whatsNew.title.trim()
            : DASHBOARD_RELEASE_NOTES.title;
        const nextReleaseDate =
          typeof data?.whatsNew?.releaseDate === "string" && data.whatsNew.releaseDate.trim()
            ? data.whatsNew.releaseDate.trim()
            : DASHBOARD_RELEASE_NOTES.releaseDate;
        const nextChanges = Array.isArray(data?.whatsNew?.changes)
          ? data.whatsNew.changes.map((item: unknown) => String(item).trim()).filter(Boolean)
          : DASHBOARD_RELEASE_NOTES.changes;

        setReleaseNotes({
          version: nextVersion,
          title: nextTitle,
          releaseDate: nextReleaseDate,
          changes: nextChanges.length > 0 ? nextChanges : DASHBOARD_RELEASE_NOTES.changes,
        });
      } catch {
        // keep fallback release notes
      }
    };

    void loadPublicSettings();
  }, []);

  // authChecked default true to avoid blocking full page render on refresh;
  // initialize() will still perform auth check and may redirect if needed.

  return (
    <div className="min-h-screen bg-zinc-50 text-[15px] text-zinc-900">
      <WhatsNewModal
        version={releaseNotes.version}
        title={releaseNotes.title}
        releaseDate={releaseNotes.releaseDate}
        changes={releaseNotes.changes}
      />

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
              <p className="text-xs uppercase tracking-[0.4em] text-zinc-500">Overview</p>
              <h1 className="mt-2 text-3xl font-semibold">Ticket Operations Dashboard</h1>
              {/* <p className="mt-2 text-sm text-zinc-600">
                Live queue status and assignment stream from Discord.
              </p> */}
            </div>
            <div className="flex flex-wrap gap-3 items-center">
              <TimeShiftBadge time={currentTime} shiftText={shiftText ?? undefined} />
              {/* <div className="rounded-xl border border-zinc-200 bg-white px-4 py-2 text-xs uppercase tracking-[0.25em] text-zinc-700 font-semibold">
                Shift API: {shiftApi?.shift_aktif?.join(", ") ?? shiftApiError ?? "Loading..."}
              </div> */}
              <button className="rounded-xl border border-zinc-200 bg-white px-4 py-2 text-xs uppercase tracking-[0.25em] text-zinc-500">
                Today
              </button>
            </div>
          </header>

          <section className="grid gap-4 md:grid-cols-4">
            <div className="rounded-2xl border border-zinc-200 bg-white p-4">
              <p className="text-xs uppercase tracking-[0.3em] text-zinc-500">Total tickets</p>
              <p className="mt-2 text-2xl font-semibold tabular-nums"><AnimatedNumber value={totalTickets} /></p>
              <p className="mt-1 text-xs text-zinc-600">Tickets created from the 1st of this month.</p>
            </div>
            <div className="rounded-2xl border border-zinc-200 bg-white p-4">
              <p className="text-xs uppercase tracking-[0.3em] text-zinc-500">Assigned</p>
              <p className="mt-2 text-2xl font-semibold"><AnimatedNumber value={assignedTickets} /></p>
              <p className="mt-1 text-xs text-zinc-600">Tickets assigned to agents.</p>
            </div>
            <div className="rounded-2xl border border-zinc-200 bg-white p-4">
              <p className="text-xs uppercase tracking-[0.3em] text-zinc-500">In Progress</p>
              <p className="mt-2 text-2xl font-semibold"><AnimatedNumber value={inprogTickets} /></p>
              <p className="mt-1 text-xs text-zinc-600">Tickets being actively worked on.</p>
            </div>
            <div className="rounded-2xl border border-zinc-200 bg-white p-4">
              <p className="text-xs uppercase tracking-[0.3em] text-zinc-500">Answered</p>
              <p className="mt-2 text-2xl font-semibold"><AnimatedNumber value={answeredTickets} /></p>
              <p className="mt-1 text-xs text-zinc-600">Answered tickets this month.</p>
            </div>
          </section>

          <section className="mt-5 grid gap-3 xl:grid-cols-3">
            <div className="xl:col-span-2 rounded-2xl border border-zinc-200 bg-white p-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs uppercase tracking-[0.25em] text-zinc-500">Analytics</p>
                  <h2 className="mt-1 text-base font-semibold">Ticket flow (7 days)</h2>
                </div>
              </div>

              <div className="mt-3 h-44">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={recentTrend} margin={{ top: 4, right: 8, left: -14, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" />
                    <XAxis dataKey="label" tick={{ fontSize: 10, fill: "#71717a" }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: "#71717a" }} />
                    <Tooltip contentStyle={{ borderRadius: 10, border: "1px solid #e4e4e7" }} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Line type="monotone" dataKey="created" name="Created" stroke="#0284c7" strokeWidth={2} dot={false} isAnimationActive={false} />
                    <Line type="monotone" dataKey="resolved" name="Resolved" stroke="#16a34a" strokeWidth={2} dot={false} isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-2xl border border-zinc-200 bg-white p-3">
              <p className="text-xs uppercase tracking-[0.3em] text-zinc-500">Ticket Load Indicator</p>
              <h2 className="mt-1 text-base font-semibold">Agent workload watch</h2>

              <div className="mt-3 flex items-center gap-2">
                <span
                  className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                    highLoadAgentCount > 0
                      ? "bg-amber-100 text-amber-800"
                      : "bg-emerald-100 text-emerald-700"
                  }`}
                >
                  Overall: {overallLoadStatus}
                </span>
              </div>

              <div className="mt-3 overflow-hidden rounded-lg border border-zinc-200 bg-zinc-100">
                <div className="flex h-2.5 w-full">
                  <div
                    className="h-full bg-emerald-500"
                    style={{ width: `${(loadBandCounts.normal / monitoredAgentCount) * 100}%` }}
                  />
                  <div
                    className="h-full bg-sky-500"
                    style={{ width: `${(loadBandCounts.medium / monitoredAgentCount) * 100}%` }}
                  />
                  <div
                    className="h-full bg-amber-500"
                    style={{ width: `${(loadBandCounts.high / monitoredAgentCount) * 100}%` }}
                  />
                </div>
              </div>

              <div className="mt-2 grid grid-cols-3 gap-1 text-[10px]">
                <div className="rounded-md bg-emerald-50 px-2 py-1 text-emerald-700">
                  Normal: {loadBandCounts.normal}
                </div>
                <div className="rounded-md bg-sky-50 px-2 py-1 text-sky-700">
                  Medium: {loadBandCounts.medium}
                </div>
                <div className="rounded-md bg-amber-50 px-2 py-1 text-amber-800">
                  High: {loadBandCounts.high}
                </div>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2">
                <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-2">
                  <p className="text-[10px] uppercase tracking-[0.12em] text-zinc-500">Monitored agents</p>
                  <p className="mt-1 text-base font-semibold text-zinc-900">{agentLoadIndicators.length}</p>
                </div>
                <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-2">
                  <p className="text-[10px] uppercase tracking-[0.12em] text-zinc-500">Total active load</p>
                  <p className="mt-1 text-base font-semibold text-zinc-900">{totalActiveLoad}</p>
                </div>
                <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-2">
                  <p className="text-[10px] uppercase tracking-[0.12em] text-zinc-500">Average load / agent</p>
                  <p className="mt-1 text-base font-semibold text-zinc-900">{averageLoadPerAgent.toFixed(1)}</p>
                </div>
                <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-2">
                  <p className="text-[10px] uppercase tracking-[0.12em] text-zinc-500">High-load agents</p>
                  <p className="mt-1 text-base font-semibold text-zinc-900">{highLoadAgentCount} (peak {peakLoad})</p>
                </div>
              </div>
            </div>
          </section>

          <section className="mt-6">
            <div className="rounded-2xl border border-zinc-200 bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs uppercase tracking-[0.3em] text-zinc-500">Team Roster</p>
                  <h2 className="mt-1 text-lg font-semibold">All Agents</h2>
                </div>
                <div className="flex gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                    {onlineAgents.length} Online
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-zinc-100 px-3 py-1.5 text-xs font-semibold text-zinc-600">
                    <span className="h-1.5 w-1.5 rounded-full bg-zinc-400" />
                    {offlineAgents.length} Offline
                  </span>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5">
                {[...onlineAgents, ...offlineAgents].map((agent) => {
                  const shiftInfo = shiftApi?.data.find(
                    (s) => s.nama.toLowerCase() === agent.name.toLowerCase()
                  );
                  return (
                    <div
                      key={agent.id}
                      className={`flex items-center gap-2.5 rounded-xl border p-3 transition ${
                        agent.isActive
                          ? "border-emerald-200 bg-emerald-50"
                          : "border-zinc-200 bg-zinc-50"
                      }`}
                    >
                      <span
                        className={`h-2 w-2 flex-shrink-0 rounded-full ${
                          agent.isActive ? "bg-emerald-500" : "bg-zinc-400"
                        }`}
                      />
                      <div className="min-w-0 flex-1">
                        <p
                          className={`truncate text-sm font-semibold leading-tight ${
                            agent.isActive ? "text-emerald-900" : "text-zinc-600"
                          }`}
                        >
                          {agent.name}
                        </p>
                        {shiftInfo ? (
                          <p className="mt-0.5 text-xs text-zinc-500">Shift {shiftInfo.shift}</p>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
                {agents.length === 0 && (
                  <p className="col-span-full text-sm text-zinc-500">No agents found.</p>
                )}
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
