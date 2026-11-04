"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Sidebar from "@/components/Sidebar";
import DashboardBreadcrumb from "@/components/DashboardBreadcrumb";

type User = {
  id: string;
  username: string;
  isAdmin: boolean;
  createdAt: string;
  agent: {
    name: string;
  };
};

export default function AdminUsersPage() {
  const router = useRouter();
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [loading, setLoading] = useState(true);
  const [users, setUsers] = useState<User[]>([]);

  const [newUsername, setNewUsername] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newAgentName, setNewAgentName] = useState("");
  const [creating, setCreating] = useState(false);
  const [formMessage, setFormMessage] = useState<string | null>(null);

  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [editUsername, setEditUsername] = useState("");
  const [editPassword, setEditPassword] = useState("");
  const [editAgentName, setEditAgentName] = useState("");
  const [editIsAdmin, setEditIsAdmin] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);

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
        await fetchUsers();
      } catch {
        router.replace("/login");
      }
    };

    void initialize();
  }, [router]);

  const fetchUsers = async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/admin/users");
      const data = await response.json();
      setUsers(data.users ?? []);
    } finally {
      setLoading(false);
    }
  };

  const createUser = async () => {
    if (!newUsername.trim() || !newPassword || !newAgentName.trim()) {
      setFormMessage("Username, password, and agent name are required.");
      return;
    }

    setCreating(true);
    setFormMessage(null);
    try {
      const response = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: newUsername.trim(),
          password: newPassword,
          agentName: newAgentName.trim(),
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        setFormMessage(data?.error ?? "Failed to create user.");
        return;
      }

      setFormMessage("User created successfully.");
      setNewUsername("");
      setNewPassword("");
      setNewAgentName("");
      await fetchUsers();
    } finally {
      setCreating(false);
    }
  };

  const startEdit = (user: User) => {
    setEditingUserId(user.id);
    setEditUsername(user.username);
    setEditPassword("");
    setEditAgentName(user.agent?.name ?? "");
    setEditIsAdmin(user.isAdmin);
    setFormMessage(null);
  };

  const cancelEdit = () => {
    setEditingUserId(null);
    setEditUsername("");
    setEditPassword("");
    setEditAgentName("");
    setEditIsAdmin(false);
  };

  const saveEdit = async () => {
    if (!editingUserId) return;
    if (!editUsername.trim() || !editAgentName.trim()) {
      setFormMessage("Username and agent name are required.");
      return;
    }

    setSavingEdit(true);
    setFormMessage(null);
    try {
      const response = await fetch("/api/admin/users/[id]", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingUserId,
          username: editUsername.trim(),
          password: editPassword || undefined,
          agentName: editAgentName.trim(),
          isAdmin: editIsAdmin,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        setFormMessage(data?.error ?? "Failed to update user.");
        return;
      }

      setFormMessage("User updated successfully.");
      cancelEdit();
      await fetchUsers();
    } finally {
      setSavingEdit(false);
    }
  };

  const deleteUser = async (id: string) => {
    if (!confirm("Delete this user?")) return;

    const response = await fetch(`/api/admin/users/[id]?id=${id}`, {
      method: "DELETE",
    });

    if (response.ok) {
      await fetchUsers();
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
            <p className="text-xs uppercase tracking-[0.4em] text-zinc-500">Admin</p>
            <h1 className="mt-2 text-3xl font-semibold">User Management</h1>
            <p className="mt-2 text-sm text-zinc-600">Create, edit, and delete dashboard users.</p>
          </header>

          <section className="rounded-2xl border border-zinc-200 bg-white p-6">
            <p className="text-xs uppercase tracking-[0.3em] text-zinc-500">Create user</p>
            <div className="mt-4 grid gap-3 md:grid-cols-3">
              <input
                value={newUsername}
                onChange={(event) => setNewUsername(event.target.value)}
                placeholder="Username"
                className="rounded-xl border border-zinc-200 bg-white px-4 py-3 text-sm focus:border-zinc-400 focus:outline-none"
              />
              <input
                type="password"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                placeholder="Password"
                className="rounded-xl border border-zinc-200 bg-white px-4 py-3 text-sm focus:border-zinc-400 focus:outline-none"
              />
              <input
                value={newAgentName}
                onChange={(event) => setNewAgentName(event.target.value)}
                placeholder="Agent Name"
                className="rounded-xl border border-zinc-200 bg-white px-4 py-3 text-sm focus:border-zinc-400 focus:outline-none"
              />
            </div>
            <button
              onClick={createUser}
              disabled={creating}
              className="mt-4 rounded-xl bg-zinc-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-zinc-800 disabled:opacity-60"
            >
              {creating ? "Creating..." : "Create User"}
            </button>
            {formMessage ? <p className="mt-3 text-sm text-zinc-600">{formMessage}</p> : null}
          </section>

          <section className="mt-6 rounded-2xl border border-zinc-200 bg-white p-6">
            <p className="text-xs uppercase tracking-[0.3em] text-zinc-500">Users</p>
            {loading ? (
              <p className="mt-4 text-sm text-zinc-500">Loading users...</p>
            ) : (
              <div className="mt-4 space-y-3">
                {users.map((user) => (
                  <div key={user.id} className="rounded-xl border border-zinc-200 bg-zinc-50 p-4">
                    {editingUserId === user.id ? (
                      <div className="grid gap-3 md:grid-cols-4">
                        <input
                          value={editUsername}
                          onChange={(event) => setEditUsername(event.target.value)}
                          placeholder="Username"
                          className="rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm focus:border-zinc-400 focus:outline-none"
                        />
                        <input
                          type="password"
                          value={editPassword}
                          onChange={(event) => setEditPassword(event.target.value)}
                          placeholder="New password (optional)"
                          className="rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm focus:border-zinc-400 focus:outline-none"
                        />
                        <input
                          value={editAgentName}
                          onChange={(event) => setEditAgentName(event.target.value)}
                          placeholder="Agent name"
                          className="rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm focus:border-zinc-400 focus:outline-none"
                        />
                        <label className="flex items-center gap-2 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-700">
                          <input
                            type="checkbox"
                            checked={editIsAdmin}
                            onChange={(event) => setEditIsAdmin(event.target.checked)}
                          />
                          Admin
                        </label>
                        <div className="md:col-span-4 flex gap-2">
                          <button
                            onClick={saveEdit}
                            disabled={savingEdit}
                            className="rounded-xl bg-zinc-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-zinc-800 disabled:opacity-60"
                          >
                            {savingEdit ? "Saving..." : "Save"}
                          </button>
                          <button
                            onClick={cancelEdit}
                            className="rounded-xl border border-zinc-200 bg-white px-4 py-2 text-xs font-semibold text-zinc-700 transition hover:bg-zinc-100"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                        <div>
                          <p className="text-sm font-semibold text-zinc-900">{user.username}</p>
                          <p className="text-xs text-zinc-500">Agent: {user.agent?.name ?? "-"}</p>
                          <p className="text-xs text-zinc-500">Role: {user.isAdmin ? "Admin" : "User"}</p>
                        </div>
                        <div className="flex gap-2">
                          <button
                            onClick={() => startEdit(user)}
                            className="rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-semibold text-zinc-700 transition hover:bg-zinc-100"
                          >
                            Edit
                          </button>
                          <button
                            onClick={() => deleteUser(user.id)}
                            className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 transition hover:bg-red-100"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
