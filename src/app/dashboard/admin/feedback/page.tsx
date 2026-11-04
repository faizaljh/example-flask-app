"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Sidebar from "@/components/Sidebar";
import DashboardBreadcrumb from "@/components/DashboardBreadcrumb";

type FeedbackStatus = "PENDING" | "IN_REVIEW" | "IN_PROGRESS" | "DONE" | "REJECTED";

type StatusHistoryItem = {
  id: string;
  previousStatus: FeedbackStatus;
  newStatus: FeedbackStatus;
  changedAt: string;
  changedBy: {
    username: string;
    agent: {
      name: string;
    };
  } | null;
};

type FeedbackItem = {
  id: string;
  title: string;
  message: string;
  status: FeedbackStatus;
  adminNote: string | null;
  createdAt: string;
  author: {
    id: string;
    username: string;
    agent: {
      name: string;
    };
  };
  handledBy?: {
    id: string;
    username: string;
  } | null;
  statusHistory?: StatusHistoryItem[];
};

const statusOptions: Array<{ value: FeedbackStatus; label: string }> = [
  { value: "PENDING", label: "Pending" },
  { value: "IN_REVIEW", label: "In Review" },
  { value: "IN_PROGRESS", label: "In Progress" },
  { value: "DONE", label: "Done" },
  { value: "REJECTED", label: "Rejected" },
];

export default function AdminFeedbackPage() {
  const router = useRouter();
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [loading, setLoading] = useState(true);
  const [feedbacks, setFeedbacks] = useState<FeedbackItem[]>([]);
  const [savingId, setSavingId] = useState<string | null>(null);

  const fetchFeedbacks = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/admin/feedback", { cache: "no-store" });
      if (!response.ok) {
        if (response.status === 401) {
          router.replace("/dashboard");
        }
        return;
      }

      const data = await response.json();
      setFeedbacks(data.feedbacks ?? []);
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    const initialize = async () => {
      const agentName = localStorage.getItem("agentName");
      if (!agentName) {
        router.replace("/login");
        return;
      }

      try {
        const response = await fetch("/api/auth/me", { cache: "no-store" });
        if (!response.ok) {
          router.replace("/login");
          return;
        }

        const data = await response.json();
        if (!data?.user?.isAdmin) {
          router.replace("/dashboard");
          return;
        }

        setIsAdmin(true);
        setAuthChecked(true);
        await fetchFeedbacks();
      } catch {
        router.replace("/login");
      }
    };

    void initialize();
  }, [router, fetchFeedbacks]);

  const updateFeedback = async (id: string, status: FeedbackStatus, adminNote: string | null) => {
    setSavingId(id);
    try {
      const response = await fetch("/api/admin/feedback", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status, adminNote: adminNote ?? "" }),
      });

      if (response.ok) {
        await fetchFeedbacks();
      }
    } finally {
      setSavingId(null);
    }
  };

  const handleStatusChange = (id: string, nextStatus: FeedbackStatus) => {
    const current = feedbacks.find((feedback) => feedback.id === id);
    void updateFeedback(id, nextStatus, current?.adminNote ?? "");
  };

  const handleSaveNote = (id: string) => {
    const current = feedbacks.find((feedback) => feedback.id === id);
    if (!current) return;
    void updateFeedback(id, current.status, current.adminNote);
  };

  if (!authChecked) {
    return null;
  }

  return (
    <div className="min-h-screen bg-zinc-50 text-[15px] text-zinc-900">
      <div className="flex min-h-screen">
        <Sidebar agentName={null} isAdmin={isAdmin} />

        <div className="min-w-0 flex-1 px-6 py-10 md:px-10">
          <DashboardBreadcrumb />
          <header className="mb-8">
            <p className="text-xs uppercase tracking-[0.4em] text-zinc-500">Admin</p>
            <h1 className="mt-2 text-3xl font-semibold">Feedback Review</h1>
            <p className="mt-2 text-sm text-zinc-600">
              Review agent feedback and update status (Pending, In Review, In Progress, Done, or Rejected).
            </p>
          </header>

          <section className="rounded-2xl border border-zinc-200 bg-white p-6">
            <p className="text-xs uppercase tracking-[0.3em] text-zinc-500">Feedback List</p>

            {loading ? (
              <p className="mt-4 text-sm text-zinc-500">Loading feedback...</p>
            ) : feedbacks.length === 0 ? (
              <p className="mt-4 text-sm text-zinc-500">Belum ada feedback dari agent.</p>
            ) : (
              <div className="mt-5 space-y-4">
                {feedbacks.map((item) => (
                  <article key={item.id} className="rounded-xl border border-zinc-200 bg-zinc-50 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h2 className="text-base font-semibold text-zinc-900">{item.title}</h2>
                        <p className="mt-1 text-xs text-zinc-500">
                          {item.author.agent?.name || item.author.username} • {new Date(item.createdAt).toLocaleString("id-ID")}
                        </p>
                      </div>

                      <select
                        value={item.status}
                        onChange={(event) =>
                          handleStatusChange(item.id, event.target.value as FeedbackStatus)
                        }
                        disabled={savingId === item.id}
                        className="rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-semibold text-zinc-700 focus:border-zinc-400 focus:outline-none"
                      >
                        {statusOptions.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <p className="mt-3 text-sm text-zinc-700">{item.message}</p>

                    <div className="mt-4 grid gap-2 md:grid-cols-[1fr_auto]">
                      <input
                        value={item.adminNote ?? ""}
                        onChange={(event) => {
                          const nextNote = event.target.value;
                          setFeedbacks((current) =>
                            current.map((feedback) =>
                              feedback.id === item.id
                                ? {
                                    ...feedback,
                                    adminNote: nextNote,
                                  }
                                : feedback
                            )
                          );
                        }}
                        placeholder="Admin note"
                        className="rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-700 focus:border-zinc-400 focus:outline-none"
                      />
                      <button
                        onClick={() => handleSaveNote(item.id)}
                        disabled={savingId === item.id}
                        className="rounded-xl border border-zinc-200 bg-white px-4 py-2 text-xs font-semibold text-zinc-700 transition hover:bg-zinc-100 disabled:opacity-60"
                      >
                        {savingId === item.id ? "Saving..." : "Save"}
                      </button>
                    </div>

                    {item.handledBy?.username ? (
                      <p className="mt-2 text-xs text-zinc-500">Last handled by: {item.handledBy.username}</p>
                    ) : null}

                    {item.statusHistory && item.statusHistory.length > 0 ? (
                      <div className="mt-4 rounded-lg bg-white p-3">
                        <p className="mb-2 text-xs font-semibold uppercase tracking-[0.2em] text-zinc-600">Status History</p>
                        <div className="space-y-2">
                          {item.statusHistory.map((history) => (
                            <div key={history.id} className="flex items-center justify-between border-l-2 border-zinc-300 px-3 py-1 text-xs">
                              <div>
                                <span className="font-mono text-zinc-500">{history.previousStatus}</span>
                                <span className="mx-1 text-zinc-400">→</span>
                                <span className="font-mono font-semibold text-zinc-700">{history.newStatus}</span>
                              </div>
                              <div className="text-right">
                                {history.changedBy ? (
                                  <p className="text-zinc-600">{history.changedBy.agent?.name || history.changedBy.username}</p>
                                ) : null}
                                <p className="text-zinc-500">{new Date(history.changedAt).toLocaleString("id-ID")}</p>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
