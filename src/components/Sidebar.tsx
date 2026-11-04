"use client";

import { useCallback, useState, useEffect, useRef, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Bell,
  ChevronDown,
  ChevronsLeft,
  ChevronsRight,
  Cog,
  FlaskConical,
  Home,
  LayoutDashboard,
  LogOut,
  MessageCircle,
  MessageSquare,
  Menu,
  Moon,
  Send,
  SlidersHorizontal,
  FileText,
  Ticket,
  User,
  Users,
  Wrench,
  Kanban,
  Tickets,
  Sun,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { io, type Socket } from "socket.io-client";
import { toast } from "react-toastify";
import { clearAuthToken } from "@/lib/client-auth";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface SidebarProps {
  agentName: string | null;
  isAdmin: boolean | null;
  isOnline?: boolean | null;
  statusUpdating?: boolean;
  onUpdateStatus?: (status: boolean) => void;
  showStatusCard?: boolean;
}

type PendingAssignmentApproval = {
  id: string;
  previousAlgorithm: string;
  newAlgorithm: string;
  requestedBy: string;
  requestedAt: string;
  requiredAgents: string[];
  approvedAgents: string[];
  rejectedAgents: string[];
};

const SIDEBAR_STATE_EVENT = "ticket-dashboard:sidebar-state-change";

const usePersistentSidebarState = (storageKey: string, defaultValue: boolean) => {
  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      const handleStorage = (event: StorageEvent) => {
        if (event.key === storageKey) onStoreChange();
      };
      const handleLocalChange = (event: Event) => {
        if ((event as CustomEvent<string>).detail === storageKey) onStoreChange();
      };

      window.addEventListener("storage", handleStorage);
      window.addEventListener(SIDEBAR_STATE_EVENT, handleLocalChange);
      return () => {
        window.removeEventListener("storage", handleStorage);
        window.removeEventListener(SIDEBAR_STATE_EVENT, handleLocalChange);
      };
    },
    [storageKey]
  );

  const getSnapshot = useCallback(() => localStorage.getItem(storageKey), [storageKey]);
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, () => null);
  const value = snapshot === null ? defaultValue : snapshot === "true";

  const setValue = useCallback(
    (nextValue: boolean | ((currentValue: boolean) => boolean)) => {
      const storedValue = localStorage.getItem(storageKey);
      const currentValue = storedValue === null ? defaultValue : storedValue === "true";
      const resolvedValue =
        typeof nextValue === "function" ? nextValue(currentValue) : nextValue;

      localStorage.setItem(storageKey, String(resolvedValue));
      window.dispatchEvent(new CustomEvent(SIDEBAR_STATE_EVENT, { detail: storageKey }));
    },
    [defaultValue, storageKey]
  );

  useEffect(() => {
    if (snapshot === null && defaultValue) {
      setValue(true);
    }
  }, [defaultValue, setValue, snapshot]);

  return [value, setValue] as const;
};

export default function Sidebar({
  agentName,
  isAdmin,
  isOnline = null,
  statusUpdating = false,
  onUpdateStatus,
  showStatusCard = false,
}: SidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const isTicketsRoute = pathname.startsWith("/dashboard/tickets") || pathname.startsWith("/dashboard/my-tickets");
  const isAdminRoute = pathname.startsWith("/dashboard/admin");
  const isPreferencesRoute = pathname.startsWith("/dashboard/preferences");
  const isFeedbackRoute = pathname.startsWith("/dashboard/feedback");
  const isDiscussionRoute = pathname.startsWith("/dashboard/discussion");
  const isReportRoute = pathname.startsWith("/dashboard/reports");

  const [ticketsMenuOpen, setTicketsMenuOpen] = usePersistentSidebarState(
    "sidebar:tickets-open:v2",
    isTicketsRoute
  );
  const [adminMenuOpen, setAdminMenuOpen] = usePersistentSidebarState(
    "sidebar:admin-open:v2",
    isAdminRoute
  );
  const [preferencesMenuOpen, setPreferencesMenuOpen] = usePersistentSidebarState(
    "sidebar:preferences-open:v2",
    isPreferencesRoute
  );
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isCollapsed, setIsCollapsed] = usePersistentSidebarState(
    "sidebar:collapsed:v2",
    false
  );
  const [webVersion, setWebVersion] = useState("1.0.2 beta");
  const [pendingApproval, setPendingApproval] = useState<PendingAssignmentApproval | null>(null);
  const [approvalSubmitting, setApprovalSubmitting] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [displayIsAdmin, setDisplayIsAdmin] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    const storedAgentName = agentName || localStorage.getItem("agentName");
    return storedAgentName
      ? localStorage.getItem(`agentAdminRole:${storedAgentName}`) === "true"
      : false;
  });
  const [displayIsOnline, setDisplayIsOnline] = useState<boolean | null>(() => {
    if (typeof window === "undefined") return null;
    const storedAgentName = agentName || localStorage.getItem("agentName");
    if (!storedAgentName) return null;
    const cachedStatus = localStorage.getItem(`agentOnlineStatus:${storedAgentName}`);
    return cachedStatus === "true" ? true : cachedStatus === "false" ? false : null;
  });
  const [currentAgentName, setCurrentAgentName] = useState<string | null>(agentName);
  const [discussionUnreadCount, setDiscussionUnreadCount] = useState(0);
  const [discussionMentionCount, setDiscussionMentionCount] = useState(0);
  const lastApprovalSoundIdRef = useRef<string | null>(null);
  const discussionNotificationAudioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const loadPublicSettings = async () => {
      try {
        const response = await fetch("/api/settings/public");
        const data = await response.json();
        if (typeof data?.version === "string" && data.version.trim()) {
          setWebVersion(data.version.trim());
        }
      } catch {
        // fallback to default version label
      }
    };

    void loadPublicSettings();
  }, []);

  useEffect(() => {
    const loadUnreadCount = async () => {
      try {
        const response = await fetch("/api/discussion/unread");
        const data = await response.json();
        if (typeof data?.unreadCount === "number") {
          setDiscussionUnreadCount(data.unreadCount);
        }
        if (typeof data?.mentionUnreadCount === "number") {
          setDiscussionMentionCount(data.mentionUnreadCount);
        }
      } catch {
        // ignore
      }
    };

    void loadUnreadCount();
  }, []);

  useEffect(() => {
    if (agentName) {
      setCurrentAgentName(agentName);
      return;
    }

    const fromStorage = localStorage.getItem("agentName");
    setCurrentAgentName(fromStorage);
  }, [agentName]);

  useEffect(() => {
    if (typeof isOnline !== "boolean") return;

    setDisplayIsOnline(isOnline);
    const statusAgentName = agentName || currentAgentName;
    if (statusAgentName) {
      localStorage.setItem(`agentOnlineStatus:${statusAgentName}`, String(isOnline));
    }
  }, [agentName, currentAgentName, isOnline]);

  useEffect(() => {
    if (typeof isAdmin !== "boolean") return;

    setDisplayIsAdmin(isAdmin);
    const roleAgentName = agentName || currentAgentName;
    if (roleAgentName) {
      localStorage.setItem(`agentAdminRole:${roleAgentName}`, String(isAdmin));
    }
  }, [agentName, currentAgentName, isAdmin]);

  useEffect(() => {
    discussionNotificationAudioRef.current = new Audio("/gta-v-notification.mp3");
    discussionNotificationAudioRef.current.preload = "auto";

    return () => {
      discussionNotificationAudioRef.current = null;
    };
  }, []);

  useEffect(() => {
    const loadPendingApproval = async () => {
      try {
        const response = await fetch("/api/settings/assignment", { cache: "no-store" });
        if (!response.ok) return;
        const data = await response.json();
        if (data?.pendingApproval?.id) {
          setPendingApproval(data.pendingApproval);
        }
      } catch {
        // ignore
      }
    };

    void loadPendingApproval();
  }, []);

  useEffect(() => {
    if (isDiscussionRoute) {
      setDiscussionUnreadCount(0);
      setDiscussionMentionCount(0);
    }
  }, [isDiscussionRoute]);

  useEffect(() => {
    const socket: Socket = io({
      path: "/socket.io",
    });

    socket.on(
      "settings:assign-algorithm-updated",
      (data: {
        previousAlgorithm?: string;
        newAlgorithm?: string;
        changedBy?: string;
        changedAt?: string;
      }) => {
        if (!data?.previousAlgorithm || !data?.newAlgorithm) {
          return;
        }

        const changedAt = data.changedAt || new Date().toISOString();
        const formattedTime = new Date(changedAt).toLocaleString("id-ID", {
          day: "2-digit",
          month: "short",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        });

        toast.info(
          `Assignment algorithm updated by ${data.changedBy || "Unknown"}: ${
            data.previousAlgorithm
          } → ${data.newAlgorithm} (${formattedTime})`,
          {
            toastId: `algo-${changedAt}-${data.changedBy || "unknown"}`,
          }
        );
      }
    );

    socket.on("assignment:approval-requested", (data: PendingAssignmentApproval) => {
      if (!data?.id) return;
      setPendingApproval(data);
      toast.info(
        `Algorithm change requested by ${data.requestedBy}: ${data.previousAlgorithm} → ${data.newAlgorithm}.`,
        { toastId: `approval-requested-${data.id}` }
      );
    });

    socket.on("assignment:approval-progress", (data: PendingAssignmentApproval) => {
      if (!data?.id) return;
      setPendingApproval(data);
    });

    socket.on(
      "assignment:approval-resolved",
      (data: { status?: string; approvalId?: string; canceledBy?: string }) => {
        if (!data?.approvalId) return;
        setPendingApproval((current) => {
          if (!current || current.id !== data.approvalId) return current;
          return null;
        });

        if (data.status === "approved") {
          toast.success("Algorithm change approved by all online agents.", {
            toastId: `approval-resolved-${data.approvalId}`,
          });
        } else if (data.status === "rejected") {
          toast.error("Algorithm change was rejected by majority vote.", {
            toastId: `approval-rejected-${data.approvalId}`,
          });
        } else if (data.status === "canceled") {
          toast.info(
            `Algorithm change request was canceled by ${data.canceledBy || "requester"}.`,
            {
              toastId: `approval-canceled-${data.approvalId}`,
            }
          );
        }
      }
    );

    socket.on("agent:status-changed", (data: { agentName?: string; isActive?: boolean }) => {
      if (!data?.agentName || typeof data?.isActive !== "boolean") {
        return;
      }

      if (data.agentName === currentAgentName) {
        setDisplayIsOnline(data.isActive);
        localStorage.setItem(`agentOnlineStatus:${data.agentName}`, String(data.isActive));
      }

      const statusText = data.isActive ? "online" : "offline";
      const toastFn = data.isActive ? toast.success : toast.error;

      toastFn(`${data.agentName} is now ${statusText}`, {
        toastId: `agent-status-${data.agentName}-${statusText}-${Date.now()}`,
      });
    });

    socket.on("discussion:new-message", (data: { agentName?: string }) => {
      setDiscussionUnreadCount((count) => count + 1);

      if (data?.agentName && data.agentName !== (currentAgentName || "")) {
        const notificationAudio = discussionNotificationAudioRef.current;
        if (notificationAudio) {
          notificationAudio.currentTime = 0;
          notificationAudio.play().catch(() => undefined);
        }
      }
    });

    socket.on(
      "discussion:user-mentioned",
      (data: {
        messageId: string;
        senderName: string;
        mentionedAgents: string[];
        content: string;
      }) => {
        if (data.mentionedAgents.includes(currentAgentName || "")) {
          setDiscussionMentionCount((count) => count + 1);
        }
      }
    );

    return () => {
      socket.disconnect();
    };
  }, [currentAgentName]);

  useEffect(() => {
    if (!pendingApproval?.id) {
      lastApprovalSoundIdRef.current = null;
      return;
    }

    if (lastApprovalSoundIdRef.current === pendingApproval.id) {
      return;
    }

    lastApprovalSoundIdRef.current = pendingApproval.id;
    const audio = new Audio("/suara-jarjit.mp3");
    audio.play().catch(() => undefined);
  }, [pendingApproval?.id]);

  const hasToApprove =
    Boolean(pendingApproval) &&
    Boolean(currentAgentName) &&
    Boolean(
      pendingApproval?.requiredAgents.includes(currentAgentName || "") &&
        !pendingApproval?.approvedAgents.includes(currentAgentName || "") &&
        !pendingApproval?.rejectedAgents.includes(currentAgentName || "")
    );

  const handleVote = async (action: "agree" | "disagree" | "cancel") => {
    if (!pendingApproval?.id) return;

    setApprovalSubmitting(true);
    try {
      const response = await fetch("/api/settings/assignment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ approvalId: pendingApproval.id, action }),
      });

      const data = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(data?.error || "Failed to submit approval.");
      }

      if (data?.pendingApproval?.id) {
        setPendingApproval(data.pendingApproval);
      } else if (data?.mode === "canceled") {
        setPendingApproval(null);
      }

      if (data?.mode === "rejected") {
        toast.error("Algorithm change request was rejected.");
      } else if (data?.mode !== "canceled") {
        toast.success(
          action === "agree"
            ? "Your approval has been recorded."
            : action === "disagree"
              ? "Your disagreement has been recorded."
              : "Algorithm change request canceled."
        );
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to submit vote.");
    } finally {
      setApprovalSubmitting(false);
    }
  };

  const handleLinkClick = () => {
    setMobileMenuOpen(false);
  };

  const isDarkTheme = resolvedTheme === "dark";
  const toggleTheme = () => setTheme(isDarkTheme ? "light" : "dark");

  const themeToggleButton = (
    <button
      type="button"
      onClick={toggleTheme}
      className="rounded-md border border-zinc-200 bg-white p-1 text-zinc-500 shadow-sm transition hover:bg-zinc-100 hover:text-zinc-900"
      aria-label={isDarkTheme ? "Switch to light mode" : "Switch to dark mode"}
      title={isDarkTheme ? "Light mode" : "Dark mode"}
    >
      {isDarkTheme ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
    </button>
  );

  const handleSignOut = async () => {
    if (isSigningOut) return;

    setIsSigningOut(true);
    try {
      await onUpdateStatus?.(false);
    } finally {
      clearAuthToken();
      if (currentAgentName) {
        localStorage.removeItem(`agentOnlineStatus:${currentAgentName}`);
        localStorage.removeItem(`agentAdminRole:${currentAgentName}`);
      }
      localStorage.removeItem("agentName");
      setMobileMenuOpen(false);
      router.replace("/login");
    }
  };

  const canCancelApproval =
    Boolean(pendingApproval) &&
    Boolean(currentAgentName) &&
    (pendingApproval?.requestedBy === currentAgentName || displayIsAdmin);

  type NavItem = {
    href: string;
    label: string;
    icon: LucideIcon;
    active: boolean;
    badge?: React.ReactNode;
  };

  const navItemClass = (active: boolean, compact = false) =>
    `group relative flex h-9 items-center rounded-md text-[13px] font-medium transition-colors ${
      compact ? "justify-center px-0" : "gap-3 px-3"
    } ${
      active
        ? "bg-zinc-100 text-zinc-900 before:absolute before:left-0 before:h-5 before:w-0.5 before:rounded-full before:bg-orange-500"
        : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
    }`;

  const renderNavItem = ({ href, label, icon: Icon, active, badge }: NavItem, compact = false) => (
    <Link
      key={href}
      href={href}
      onClick={handleLinkClick}
      title={compact ? label : undefined}
      aria-current={active ? "page" : undefined}
      className={navItemClass(active, compact)}
    >
      <Icon className={`h-4 w-4 shrink-0 ${active ? "text-orange-600" : "text-zinc-500 group-hover:text-zinc-700"}`} />
      {!compact ? <span className="min-w-0 flex-1 truncate">{label}</span> : null}
      {badge}
    </Link>
  );

  const ticketsItems: NavItem[] = [
    { href: "/dashboard/tickets", label: "All Tickets", icon: Tickets, active: pathname === "/dashboard/tickets" },
    { href: "/dashboard/my-tickets", label: "My Tickets", icon: Kanban, active: pathname === "/dashboard/my-tickets" },
  ];
  const adminItems: NavItem[] = [
    { href: "/dashboard/admin", label: "Dashboard", icon: LayoutDashboard, active: pathname === "/dashboard/admin" },
    { href: "/dashboard/admin/settings", label: "Discord Settings", icon: Cog, active: pathname === "/dashboard/admin/settings" },
    { href: "/dashboard/admin/release", label: "Web Release", icon: Send, active: pathname === "/dashboard/admin/release" },
    { href: "/dashboard/admin/users", label: "User Management", icon: Users, active: pathname === "/dashboard/admin/users" },
    { href: "/dashboard/admin/feedback", label: "Feedback Review", icon: MessageSquare, active: pathname === "/dashboard/admin/feedback" },
    { href: "/dashboard/admin/develop", label: "Develop", icon: FlaskConical, active: pathname === "/dashboard/admin/develop" },
  ];
  const preferenceItems: NavItem[] = [
    { href: "/dashboard/preferences", label: "Notifications", icon: Bell, active: pathname === "/dashboard/preferences" },
    { href: "/dashboard/preferences/profile", label: "Profile", icon: User, active: pathname === "/dashboard/preferences/profile" },
    { href: "/dashboard/preferences/algorithm", label: "Algorithm", icon: SlidersHorizontal, active: pathname === "/dashboard/preferences/algorithm" },
  ];
  const discussionBadge = (
    <span className="flex items-center gap-1">
      {discussionMentionCount > 0 ? (
        <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-400 px-1 text-[9px] font-bold text-zinc-950">@</span>
      ) : null}
      {discussionUnreadCount > 0 ? (
        <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[9px] font-bold text-white">
          {discussionUnreadCount > 99 ? "99+" : discussionUnreadCount}
        </span>
      ) : null}
    </span>
  );

  const collapsedNav = (
    <nav className="flex flex-col gap-1 px-2" aria-label="Primary navigation">
      {renderNavItem({ href: "/dashboard", label: "Overview", icon: Home, active: pathname === "/dashboard" }, true)}
      <div className="my-1 border-t border-zinc-200" />
      {ticketsItems.map((item) => renderNavItem(item, true))}
      {renderNavItem({ href: "/dashboard/feedback", label: "Feedback", icon: MessageSquare, active: isFeedbackRoute }, true)}
      {renderNavItem({ href: "/dashboard/discussion", label: "Discussion", icon: MessageCircle, active: isDiscussionRoute, badge: discussionUnreadCount > 0 || discussionMentionCount > 0 ? <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-red-500 ring-2 ring-white" /> : undefined }, true)}
      {renderNavItem({ href: "/dashboard/reports", label: "Reports", icon: FileText, active: isReportRoute }, true)}
      {displayIsAdmin ? <div className="my-1 border-t border-zinc-200" /> : null}
      {displayIsAdmin ? adminItems.map((item) => renderNavItem(item, true)) : null}
      <div className="my-1 border-t border-zinc-200" />
      {preferenceItems.map((item) => renderNavItem(item, true))}
    </nav>
  );

  const expandedNav = (
    <nav className="flex flex-col gap-4 px-3" aria-label="Primary navigation">
      <div className="space-y-1">
        {renderNavItem({ href: "/dashboard", label: "Overview", icon: Home, active: pathname === "/dashboard" })}
      </div>

      <div>
        <p className="mb-1 px-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-400">Workspace</p>
        <div className="space-y-1">
          <button
            type="button"
            onClick={() => setTicketsMenuOpen((open) => !open)}
            aria-expanded={ticketsMenuOpen}
            className={`${navItemClass(isTicketsRoute)} w-full`}
          >
            <Ticket className={`h-4 w-4 shrink-0 ${isTicketsRoute ? "text-orange-600" : "text-zinc-500"}`} />
            <span className="min-w-0 flex-1 truncate text-left">Tickets</span>
            <ChevronDown className={`h-3.5 w-3.5 text-zinc-400 transition-transform ${ticketsMenuOpen ? "rotate-180" : ""}`} />
          </button>
          {ticketsMenuOpen ? (
            <div className="ml-5 space-y-0.5 border-l border-zinc-200 pl-2">
              {ticketsItems.map((item) => renderNavItem(item))}
            </div>
          ) : null}
          {renderNavItem({ href: "/dashboard/feedback", label: "Feedback", icon: MessageSquare, active: isFeedbackRoute })}
          {renderNavItem({ href: "/dashboard/discussion", label: "Discussion", icon: MessageCircle, active: isDiscussionRoute, badge: discussionBadge })}
          {renderNavItem({ href: "/dashboard/reports", label: "Reports", icon: FileText, active: isReportRoute })}
        </div>
      </div>

      {displayIsAdmin ? (
        <div>
          <p className="mb-1 px-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-400">Administration</p>
          <button
            type="button"
            onClick={() => setAdminMenuOpen((open) => !open)}
            aria-expanded={adminMenuOpen}
            className={`${navItemClass(isAdminRoute)} w-full`}
          >
            <Wrench className={`h-4 w-4 shrink-0 ${isAdminRoute ? "text-orange-600" : "text-zinc-500"}`} />
            <span className="min-w-0 flex-1 truncate text-left">Admin</span>
            <ChevronDown className={`h-3.5 w-3.5 text-zinc-400 transition-transform ${adminMenuOpen ? "rotate-180" : ""}`} />
          </button>
          {adminMenuOpen ? (
            <div className="ml-5 mt-0.5 space-y-0.5 border-l border-zinc-200 pl-2">
              {adminItems.map((item) => renderNavItem(item))}
            </div>
          ) : null}
        </div>
      ) : null}

      <div>
        <p className="mb-1 px-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-400">Account</p>
        <button
          type="button"
          onClick={() => setPreferencesMenuOpen((open) => !open)}
          aria-expanded={preferencesMenuOpen}
          className={`${navItemClass(isPreferencesRoute)} w-full`}
        >
          <SlidersHorizontal className={`h-4 w-4 shrink-0 ${isPreferencesRoute ? "text-orange-600" : "text-zinc-500"}`} />
          <span className="min-w-0 flex-1 truncate text-left">Preferences</span>
          <ChevronDown className={`h-3.5 w-3.5 text-zinc-400 transition-transform ${preferencesMenuOpen ? "rotate-180" : ""}`} />
        </button>
        {preferencesMenuOpen ? (
          <div className="ml-5 mt-0.5 space-y-0.5 border-l border-zinc-200 pl-2">
            {preferenceItems.map((item) => renderNavItem(item))}
          </div>
        ) : null}
      </div>
    </nav>
  );

  const navMenu = isCollapsed ? collapsedNav : expandedNav;

  const statusCard = showStatusCard ? (
    <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-sm">
      <div className="flex items-center gap-2.5">
        <span className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-zinc-200 text-xs font-semibold text-zinc-700">
          {(agentName || "A").slice(0, 1).toUpperCase()}
          <span className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-zinc-50 ${displayIsOnline === true ? "bg-emerald-500" : "bg-zinc-400"}`} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-semibold text-zinc-900">{agentName || "Agent"}</p>
          <p className="mt-0.5 text-[11px] text-zinc-500">
            {displayIsOnline === null ? "Checking status..." : displayIsOnline ? "Online" : "Offline"}
          </p>
        </div>
      </div>
      {onUpdateStatus && (
        <button
          onClick={() => displayIsOnline !== null && onUpdateStatus(!displayIsOnline)}
          disabled={statusUpdating || displayIsOnline === null}
          className="mt-3 h-8 w-full rounded-md border border-zinc-200 bg-white px-3 text-[11px] font-semibold text-zinc-700 transition hover:border-zinc-300 hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {statusUpdating
            ? "Updating..."
            : displayIsOnline === null
              ? "Checking..."
              : displayIsOnline
                ? "Go Offline"
                : "Go Online"}
        </button>
      )}
    </div>
  ) : null;

  const signOutButton = (compact = false) => (
    <button
      type="button"
      onClick={() => void handleSignOut()}
      disabled={isSigningOut}
      title={compact ? "Sign out" : undefined}
      aria-label={compact ? "Sign out" : undefined}
      className={`flex h-9 w-full items-center rounded-md text-[13px] font-medium text-zinc-600 transition hover:bg-zinc-100 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-60 ${
        compact ? "justify-center px-0" : "gap-3 px-3"
      }`}
    >
      <LogOut className="h-4 w-4 shrink-0" />
      {!compact ? <span>{isSigningOut ? "Signing out..." : "Sign out"}</span> : null}
    </button>
  );

  return (
    <>
      <div className="sticky top-0 z-30 border-b border-zinc-200 bg-white px-4 py-2.5 md:hidden">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-orange-500 text-white shadow-sm">
              <Ticket className="h-4 w-4" />
            </span>
            <span className="text-sm font-semibold text-zinc-900">Ticket Ops</span>
          </div>
          <div className="flex items-center gap-1.5">
            {themeToggleButton}
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="rounded-md border border-zinc-200 bg-white p-1.5 text-zinc-600 transition hover:bg-zinc-100"
              aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
            >
              <Menu className="h-5 w-5" />
            </button>
          </div>
        </div>
      </div>

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 md:hidden">
          <button
            onClick={() => setMobileMenuOpen(false)}
            className="absolute inset-0 bg-black/25"
            aria-label="Close menu overlay"
          />
          <aside className="absolute left-0 top-0 flex h-full w-[82%] max-w-[240px] flex-col overflow-y-auto border-r border-zinc-200 bg-white">
            <div className="flex h-14 shrink-0 items-center gap-2.5 border-b border-zinc-200 px-4">
              <span className="flex h-7 w-7 items-center justify-center rounded-md bg-orange-500 text-white shadow-sm">
                <Ticket className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold leading-tight text-zinc-900">Ticket Ops</p>
                <p className="text-[10px] leading-tight text-zinc-500">Support Desk</p>
              </div>
            </div>
            <div className="flex-1 py-4">{expandedNav}</div>
            <div className="border-t border-zinc-200 p-3">
              {statusCard}
              <div className={statusCard ? "mt-2" : ""}>{signOutButton()}</div>
              <p className="mt-2 px-1 text-[10px] text-zinc-400">Version {webVersion}</p>
            </div>
          </aside>
        </div>
      )}

      <aside className={`sticky top-0 hidden h-screen shrink-0 flex-col overflow-y-auto border-r border-zinc-200 bg-white transition-[width] duration-200 md:flex ${isCollapsed ? "w-16" : "w-60"}`}>
        <div className={`shrink-0 border-b border-zinc-200 ${isCollapsed ? "flex h-20 flex-col items-center justify-center gap-2 px-1" : "flex h-14 items-center gap-2.5 px-3"}`}>
          {!isCollapsed ? (
            <>
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-orange-500 text-white shadow-sm">
                <Ticket className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold leading-tight text-zinc-900">Ticket Ops</p>
                <p className="truncate text-[10px] leading-tight text-zinc-500">Support Desk</p>
              </div>
            </>
          ) : (
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-orange-500 text-white shadow-sm">
              <Ticket className="h-4 w-4" />
            </span>
          )}
          <div className={`flex items-center ${isCollapsed ? "gap-1" : "gap-1.5"}`}>
            {themeToggleButton}
            <button
              onClick={() => setIsCollapsed((prev) => !prev)}
              className="rounded-md border border-zinc-200 bg-white p-1 text-zinc-500 shadow-sm transition hover:bg-zinc-100 hover:text-zinc-900"
              aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
              title={isCollapsed ? "Expand" : "Collapse"}
            >
              {isCollapsed ? <ChevronsRight className="h-3.5 w-3.5" /> : <ChevronsLeft className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>
        <div className="flex-1 py-4">{navMenu}</div>
        <div className="mt-auto border-t border-zinc-200 p-3">
          {!isCollapsed ? statusCard : null}
          <div className={!isCollapsed && statusCard ? "mt-2" : ""}>{signOutButton(isCollapsed)}</div>
          {!isCollapsed ? (
            <p className="mt-2 px-1 text-[10px] text-zinc-400">Version {webVersion}</p>
          ) : null}
        </div>
      </aside>

      <Dialog open={Boolean(pendingApproval)} onOpenChange={() => undefined}>
        {pendingApproval ? (
          <DialogContent className="max-w-lg" showCloseButton={false}>
            <DialogHeader>
              <p className="text-xs font-medium uppercase tracking-[0.2em] text-muted-foreground">Algorithm approval</p>
              <DialogTitle>Approval Required from Online Agents</DialogTitle>
              <DialogDescription>
              {pendingApproval.requestedBy} requested changing the assignment algorithm from
              <span className="font-semibold"> {pendingApproval.previousAlgorithm}</span> to
              <span className="font-semibold"> {pendingApproval.newAlgorithm}</span>.
              </DialogDescription>
            </DialogHeader>

            <p className="text-sm text-muted-foreground">
              Votes: Agree {pendingApproval.approvedAgents.length} • Disagree {pendingApproval.rejectedAgents.length}
            </p>

            <div className="mt-3 max-h-40 space-y-2 overflow-y-auto rounded-xl border border-zinc-200 bg-zinc-50 p-3">
              {pendingApproval.requiredAgents.map((requiredAgent) => {
                const approved = pendingApproval.approvedAgents.includes(requiredAgent);
                const rejected = pendingApproval.rejectedAgents.includes(requiredAgent);
                return (
                  <div key={requiredAgent} className="flex items-center justify-between text-sm">
                    <span className="text-zinc-700">{requiredAgent}</span>
                    <span
                      className={
                        approved
                          ? "text-emerald-600"
                          : rejected
                            ? "text-red-600"
                            : "text-zinc-500"
                      }
                    >
                      {approved ? "Agreed" : rejected ? "Disagreed" : "Waiting"}
                    </span>
                  </div>
                );
              })}
            </div>

            <DialogFooter className="sm:justify-start">
              {hasToApprove ? (
                <>
                  <Button
                    onClick={() => handleVote("agree")}
                    disabled={approvalSubmitting}
                    className="bg-emerald-600 text-white hover:bg-emerald-500"
                  >
                    {approvalSubmitting ? "Submitting..." : "Agree"}
                  </Button>
                  <Button
                    onClick={() => handleVote("disagree")}
                    disabled={approvalSubmitting}
                    variant="destructive"
                  >
                    {approvalSubmitting ? "Submitting..." : "Disagree"}
                  </Button>
                </>
              ) : (
                <Button
                  type="button"
                  disabled
                  variant="secondary"
                >
                  Waiting for required approvals
                </Button>
              )}

              {canCancelApproval ? (
                <Button
                  onClick={() => handleVote("cancel")}
                  disabled={approvalSubmitting}
                  variant="outline"
                >
                  {approvalSubmitting ? "Submitting..." : "Cancel Request"}
                </Button>
              ) : null}
            </DialogFooter>
          </DialogContent>
        ) : null}
      </Dialog>
    </>
  );
}
