"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Sidebar from "@/components/Sidebar";
import DashboardBreadcrumb from "@/components/DashboardBreadcrumb";

type FeedbackItem = {
  id: string;
  title: string;
  message: string;
  status: "PENDING" | "IN_REVIEW" | "IN_PROGRESS" | "DONE" | "REJECTED";
  adminNote: string | null;
  createdAt: string;
  handledBy?: {
    id: string;
    username: string;
  } | null;
};

const statusLabel: Record<FeedbackItem["status"], string> = {
  PENDING: "Pending",
  IN_REVIEW: "In Review",
  IN_PROGRESS: "In Progress",
  DONE: "Done",
  REJECTED: "Rejected",
};

const statusClass: Record<FeedbackItem["status"], string> = {
  PENDING: "bg-amber-100 text-amber-700",
  IN_REVIEW: "bg-sky-100 text-sky-700",
  IN_PROGRESS: "bg-indigo-100 text-indigo-700",
  DONE: "bg-emerald-100 text-emerald-700",
  REJECTED: "bg-red-100 text-red-700",
};

type ApiErrorPayload = {
  error?: string;
};

const parseJsonSafely = async <T,>(response: Response): Promise<T | null> => {
  try {
    return (await response.json()) as T;
  } catch {
    return null;
  }
};

export default function FeedbackPage() {
  const router = useRouter();
  const [agentName, setAgentName] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [isOnline, setIsOnline] = useState<boolean | null>(null);
  const [statusUpdating, setStatusUpdating] = useState(false);
  const [authChecked, setAuthChecked] = useState(false);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [feedbacks, setFeedbacks] = useState<FeedbackItem[]>([]);
  const [formMessage, setFormMessage] = useState<string | null>(null);

  const fetchFeedbacks = async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/feedback", { cache: "no-store" });
      const data = await parseJsonSafely<{ feedbacks?: FeedbackItem[] } & ApiErrorPayload>(response);
      if (!response.ok) {
        setFormMessage(data?.error ?? "Failed to load feedback.");
        return;
      }
      setFeedbacks(data?.feedbacks ?? []);
    } catch {
      setFormMessage("Failed to load feedback.");
    } finally {
      setLoading(false);
    }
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
      await fetchFeedbacks();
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

  const submitFeedback = async () => {
    if (!title.trim() || !message.trim()) {
      setFormMessage("Title and message are required.");
      return;
    }

    setSubmitting(true);
    setFormMessage(null);
    try {
      const response = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: title.trim(), message: message.trim() }),
      });
      const data = await parseJsonSafely<ApiErrorPayload>(response);

      if (!response.ok) {
        setFormMessage(data?.error ?? "Failed to submit feedback.");
        return;
      }

      setTitle("");
      setMessage("");
        setFormMessage("Feedback submitted successfully.");
      await fetchFeedbacks();
    } catch {
      setFormMessage("Failed to submit feedback.");
    } finally {
      setSubmitting(false);
    }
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
          <header className="mb-8">
            <p className="text-xs uppercase tracking-[0.4em] text-zinc-500">Feedback</p>
            <h1 className="mt-2 text-3xl font-semibold">Web Application Feedback</h1>
            <p className="mt-2 text-sm text-zinc-600">
              Submit feature or bug feedback about the web application. Your feedback will be reviewed by our team to help us improve the product. We appreciate your input!
            </p>
          </header>

          <section className="rounded-2xl border border-zinc-200 bg-white p-6">
            <p className="text-xs uppercase tracking-[0.3em] text-zinc-500">New Feedback</p>
            <div className="mt-4 grid gap-3">
              <input
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="Feedback title"
                className="rounded-xl border border-zinc-200 bg-white px-4 py-3 text-sm text-zinc-900 focus:border-zinc-400 focus:outline-none"
              />
              <textarea
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                placeholder="Write your feedback..."
                rows={5}
                className="rounded-xl border border-zinc-200 bg-white px-4 py-3 text-sm text-zinc-900 focus:border-zinc-400 focus:outline-none"
              />
            </div>

            <div className="mt-4 flex items-center gap-3">
              <button
                onClick={submitFeedback}
                disabled={submitting}
                className="rounded-xl bg-zinc-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-zinc-800 disabled:opacity-60"
              >
                {submitting ? "Sending..." : "Send Feedback"}
              </button>
              {formMessage ? <p className="text-sm text-zinc-600">{formMessage}</p> : null}
            </div>
          </section>

          <section className="mt-6 rounded-2xl border border-zinc-200 bg-white p-6">
            <p className="text-xs uppercase tracking-[0.3em] text-zinc-500">My Feedback</p>
            {loading ? (
              <p className="mt-4 text-sm text-zinc-500">Loading feedback...</p>
            ) : feedbacks.length === 0 ? (
              <p className="mt-4 text-sm text-zinc-500">No feedback yet.</p>
            ) : (
              <div className="mt-4 space-y-3">
                {feedbacks.map((item) => (
                  <article key={item.id} className="rounded-xl border border-zinc-200 bg-zinc-50 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-base font-semibold text-zinc-900">{item.title}</h3>
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-semibold ${statusClass[item.status]}`}
                      >
                        {statusLabel[item.status]}
                      </span>
                    </div>
                    <p className="mt-2 text-sm text-zinc-700">{item.message}</p>
                    {item.adminNote ? (
                      <p className="mt-3 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-600">
                        Admin note: {item.adminNote}
                      </p>
                    ) : null}
                    <p className="mt-3 text-xs text-zinc-500">
                      {new Date(item.createdAt).toLocaleString("id-ID")} {item.handledBy?.username ? `• by ${item.handledBy.username}` : ""}
                    </p>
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
