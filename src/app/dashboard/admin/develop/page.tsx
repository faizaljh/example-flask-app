"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Sidebar from "@/components/Sidebar";
import DashboardBreadcrumb from "@/components/DashboardBreadcrumb";

export default function AdminDevelopPage() {
  const router = useRouter();
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [authChecked, setAuthChecked] = useState(false);

  const [testId, setTestId] = useState("624448");
  const [testSubject, setTestSubject] = useState("Account suspended. Please help restore");
  const [testLink, setTestLink] = useState(
    "https://member.jagoanhosting.com/thrive/supporttickets.php?action=view&id=14xxxxx"
  );
  const [testResult, setTestResult] = useState<string | null>(null);
  const [testSending, setTestSending] = useState(false);
  const [clearingTickets, setClearingTickets] = useState(false);
  const [clearResult, setClearResult] = useState<string | null>(null);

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
      } catch {
        router.replace("/login");
      }
    };

    void initialize();
  }, [router]);

  const sendTestWebhook = async () => {
    setTestResult(null);
    setTestSending(true);

    try {
      const response = await fetch("/api/webhook/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: testId.trim(),
          subject: testSubject.trim(),
          link: testLink.trim(),
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        setTestResult(data?.error ?? "Failed to send.");
        return;
      }

      setTestResult("Test message sent to Discord.");
    } catch {
      setTestResult("Failed to send.");
    } finally {
      setTestSending(false);
    }
  };

  const handleClearTickets = async () => {
    if (!confirm("Are you sure you want to delete all tickets? This action cannot be undone.")) return;

    setClearingTickets(true);
    setClearResult(null);

    try {
      const response = await fetch("/api/admin/tickets", {
        method: "DELETE",
      });

      const data = await response.json();

      if (!response.ok) {
        setClearResult(`Error: ${data?.error ?? "Failed to clear tickets"}`);
        return;
      }

      setClearResult(`Successfully deleted ${data.deletedCount} ticket(s).`);
    } catch {
      setClearResult("Error: Failed to clear tickets");
    } finally {
      setClearingTickets(false);
    }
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
            <p className="text-xs uppercase tracking-[0.4em] text-zinc-500">Admin Develop</p>
            <h1 className="mt-2 text-3xl font-semibold">Testing Tools</h1>
            <p className="mt-2 text-sm text-zinc-600">Area khusus untuk kebutuhan development/testing.</p>
          </header>

          <section className="rounded-2xl border border-zinc-200 bg-white p-6">
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div>
                <p className="text-xs uppercase tracking-[0.3em] text-zinc-500">Webhook test</p>
                <h2 className="mt-2 text-xl font-semibold">Send sample ticket</h2>
              </div>
              <button
                onClick={sendTestWebhook}
                disabled={testSending}
                className="rounded-xl border border-zinc-200 bg-zinc-900 px-4 py-2 text-xs uppercase tracking-[0.25em] text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-70"
              >
                {testSending ? "Sending..." : "Send to Discord"}
              </button>
            </div>

            <div className="mt-4 grid gap-3 md:grid-cols-3">
              <input
                value={testId}
                onChange={(event) => setTestId(event.target.value)}
                placeholder="Ticket ID"
                className="w-full rounded-xl border border-zinc-200 bg-white px-4 py-3 text-sm text-zinc-900 placeholder:text-zinc-500 focus:border-zinc-400 focus:outline-none"
              />
              <input
                value={testSubject}
                onChange={(event) => setTestSubject(event.target.value)}
                placeholder="Subject"
                className="w-full rounded-xl border border-zinc-200 bg-white px-4 py-3 text-sm text-zinc-900 placeholder:text-zinc-500 focus:border-zinc-400 focus:outline-none"
              />
              <input
                value={testLink}
                onChange={(event) => setTestLink(event.target.value)}
                placeholder="Ticket link"
                className="w-full rounded-xl border border-zinc-200 bg-white px-4 py-3 text-sm text-zinc-900 placeholder:text-zinc-500 focus:border-zinc-400 focus:outline-none"
              />
            </div>

            {testResult ? <p className="mt-3 text-sm text-zinc-600">{testResult}</p> : null}
            <p className="mt-3 text-xs text-zinc-500">Format: :mailbox_with_mail: [#ID - Subject](Link)</p>
          </section>

          <section className="mt-6 rounded-2xl border border-zinc-200 bg-white p-6">
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div>
                <p className="text-xs uppercase tracking-[0.3em] text-zinc-500">System</p>
                <h2 className="mt-2 text-xl font-semibold">Clear all tickets</h2>
                <p className="mt-2 text-sm text-zinc-600">Delete all tickets from the system.</p>
              </div>
            </div>

            <div className="mt-4 flex gap-3">
              <button
                onClick={handleClearTickets}
                disabled={clearingTickets}
                className="rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-sm font-semibold text-red-600 transition hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {clearingTickets ? "Clearing..." : "Clear All Tickets"}
              </button>
            </div>

            {clearResult && (
              <p className={`mt-3 text-sm ${clearResult.startsWith("Error") ? "text-red-600" : "text-emerald-600"}`}>
                {clearResult}
              </p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
