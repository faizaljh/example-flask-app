import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedUser } from "@/lib/auth";
import { getSocketServer } from "@/lib/socket";
import {
  ASSIGN_ALGORITHM_OPTIONS,
  type AssignAlgorithm,
  getAssignAlgorithmLogs,
  getCurrentAssignAlgorithm,
  isValidAssignAlgorithm,
  recordAssignAlgorithmChange,
} from "@/lib/assignment-algorithm";
import {
  evaluateAssignmentApproval,
  clearPendingAssignmentApproval,
  createPendingAssignmentApproval,
  getPendingAssignmentApproval,
  votePendingAssignment,
} from "@/lib/assignment-approval";

const ASSIGN_ALGORITHM_COOLDOWN_KEY = "assign_algorithm_cooldown_until";
const ASSIGN_ALGORITHM_COOLDOWN_MS = 0;

const getAssignAlgorithmCooldown = async () => {
  const setting = await prisma.settings.findUnique({
    where: { key: ASSIGN_ALGORITHM_COOLDOWN_KEY },
  });

  const expiresAt = setting?.value ? new Date(setting.value) : null;
  if (!expiresAt || Number.isNaN(expiresAt.getTime())) {
    return {
      isActive: false,
      expiresAt: null as string | null,
      remainingMs: 0,
    };
  }

  const remainingMs = expiresAt.getTime() - Date.now();
  if (remainingMs <= 0) {
    return {
      isActive: false,
      expiresAt: expiresAt.toISOString(),
      remainingMs: 0,
    };
  }

  return {
    isActive: true,
    expiresAt: expiresAt.toISOString(),
    remainingMs,
  };
};

const saveAssignmentAlgorithm = async ({
  previousAlgorithm,
  newAlgorithm,
  changedBy,
}: {
  previousAlgorithm: AssignAlgorithm;
  newAlgorithm: AssignAlgorithm;
  changedBy: string;
}) => {
  await prisma.settings.upsert({
    where: { key: "assign_algorithm" },
    update: {
      value: newAlgorithm,
      description:
        "Ticket assignment algorithm (least_loaded, round_robin, random, manual)",
    },
    create: {
      key: "assign_algorithm",
      value: newAlgorithm,
      description:
        "Ticket assignment algorithm (least_loaded, round_robin, random, manual)",
    },
  });

  const cooldownUntil = new Date(Date.now() + ASSIGN_ALGORITHM_COOLDOWN_MS).toISOString();
  await prisma.settings.upsert({
    where: { key: ASSIGN_ALGORITHM_COOLDOWN_KEY },
    update: {
      value: cooldownUntil,
      description: "Cooldown lock for assignment algorithm change requests",
    },
    create: {
      key: ASSIGN_ALGORITHM_COOLDOWN_KEY,
      value: cooldownUntil,
      description: "Cooldown lock for assignment algorithm change requests",
    },
  });

  return recordAssignAlgorithmChange({
    previousAlgorithm,
    newAlgorithm,
    changedBy,
  });
};

export const GET = async () => {
  try {
    const [algorithm, logs, cooldown] = await Promise.all([
      getCurrentAssignAlgorithm(),
      getAssignAlgorithmLogs(),
      getAssignAlgorithmCooldown(),
    ]);
    const pendingApproval = getPendingAssignmentApproval();

    return NextResponse.json({
      algorithm,
      options: ASSIGN_ALGORITHM_OPTIONS,
      logs,
      pendingApproval,
      cooldown,
    });
  } catch (error) {
    console.error("Error fetching assignment algorithm setting:", error);
    return NextResponse.json(
      { error: "Failed to fetch assignment algorithm" },
      { status: 500 }
    );
  }
};

export const PUT = async (request: Request) => {
  try {
    const authUser = await getAuthenticatedUser(request);
    if (!authUser) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const value = typeof body?.algorithm === "string" ? body.algorithm.trim() : "";
    const changedBy = authUser.agent?.name || authUser.username || "Unknown";

    if (!isValidAssignAlgorithm(value)) {
      return NextResponse.json(
        { error: `Invalid algorithm. Must be one of: ${ASSIGN_ALGORITHM_OPTIONS.join(", ")}` },
        { status: 400 }
      );
    }

    const previousAlgorithm = await getCurrentAssignAlgorithm();
    if (previousAlgorithm === value) {
      const cooldown = await getAssignAlgorithmCooldown();
      return NextResponse.json({
        success: true,
        changed: false,
        algorithm: value,
        logs: await getAssignAlgorithmLogs(),
        cooldown,
      });
    }

    const cooldown = await getAssignAlgorithmCooldown();
    if (cooldown.isActive) {
      return NextResponse.json(
        {
          error: "Algorithm switch is on cooldown. Please wait before switching again.",
          cooldown,
        },
        { status: 429 }
      );
    }

    if (authUser.isAdmin) {
      const pending = getPendingAssignmentApproval();
      if (pending) {
        clearPendingAssignmentApproval();
        const io = getSocketServer();
        io?.emit("assignment:approval-resolved", {
          status: "canceled",
          approvalId: pending.id,
          reason: "CANCELED_BY_ADMIN_OVERRIDE",
          canceledBy: changedBy,
        });
      }

      const logs = await saveAssignmentAlgorithm({
        previousAlgorithm,
        newAlgorithm: value,
        changedBy,
      });
      const nextCooldown = await getAssignAlgorithmCooldown();

      return NextResponse.json({
        success: true,
        changed: true,
        algorithm: value,
        logs,
        mode: "applied",
        cooldown: nextCooldown,
      });
    }

    const onlineAgents = await prisma.agent.findMany({
      where: { isActive: true },
      select: { name: true },
      orderBy: { name: "asc" },
    });

    const requiredAgents = onlineAgents
      .map((agent) => agent.name.trim())
      .filter(Boolean);

    if (requiredAgents.length === 0) {
      const logs = await saveAssignmentAlgorithm({
        previousAlgorithm,
        newAlgorithm: value,
        changedBy,
      });
      const nextCooldown = await getAssignAlgorithmCooldown();

      return NextResponse.json({
        success: true,
        changed: true,
        algorithm: value,
        logs,
        mode: "applied",
        cooldown: nextCooldown,
      });
    }

    const pending = createPendingAssignmentApproval({
      previousAlgorithm,
      newAlgorithm: value,
      requestedBy: changedBy,
      requiredAgents,
    });

    if (!pending) {
      const existing = getPendingAssignmentApproval();
      return NextResponse.json(
        {
          error: "There is already a pending algorithm change request.",
          pendingApproval: existing,
          cooldown,
        },
        { status: 409 }
      );
    }

    const io = getSocketServer();
    io?.emit("assignment:approval-requested", pending);

    const decision = evaluateAssignmentApproval(pending);
    if (decision.status === "approved") {
      const logs = await saveAssignmentAlgorithm({
        previousAlgorithm: pending.previousAlgorithm,
        newAlgorithm: pending.newAlgorithm,
        changedBy: changedBy,
      });
      clearPendingAssignmentApproval();
      io?.emit("assignment:approval-resolved", {
        status: "approved",
        approvalId: pending.id,
        reason: decision.reason,
      });

      return NextResponse.json({
        success: true,
        changed: true,
        algorithm: value,
        logs,
        mode: "applied",
      });
    }

    return NextResponse.json({
      success: true,
      changed: false,
      mode: "pending",
      pendingApproval: pending,
      cooldown,
    });
  } catch (error) {
    console.error("Error creating assignment algorithm approval request:", error);
    return NextResponse.json(
      { error: "Failed to create assignment algorithm approval request" },
      { status: 500 }
    );
  }
};

export const POST = async (request: Request) => {
  try {
    const authUser = await getAuthenticatedUser(request);
    if (!authUser) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const approvalId = typeof body?.approvalId === "string" ? body.approvalId : "";
    const action =
      body?.action === "cancel"
        ? "cancel"
        : body?.action === "disagree"
          ? "disagree"
          : "agree";
    if (!approvalId) {
      return NextResponse.json({ error: "approvalId is required" }, { status: 400 });
    }

    const agentName = authUser.agent?.name?.trim();
    if (!agentName) {
      return NextResponse.json({ error: "Agent profile not found" }, { status: 400 });
    }

    if (action === "cancel") {
      const pending = getPendingAssignmentApproval();
      if (!pending || pending.id !== approvalId) {
        return NextResponse.json({ error: "Approval request not found" }, { status: 404 });
      }

      const canCancel = pending.requestedBy === agentName || Boolean(authUser.isAdmin);
      if (!canCancel) {
        return NextResponse.json(
          { error: "Only requester or admin can cancel this request" },
          { status: 403 }
        );
      }

      clearPendingAssignmentApproval();
      const io = getSocketServer();
      io?.emit("assignment:approval-resolved", {
        status: "canceled",
        approvalId: pending.id,
        reason: "CANCELED_BY_REQUESTER",
        canceledBy: agentName,
      });

      return NextResponse.json({
        success: true,
        changed: false,
        mode: "canceled",
        pendingApproval: null,
      });
    }

    const result = votePendingAssignment({
      approvalId,
      agentName,
      action,
    });

    if (!result.pending) {
      return NextResponse.json({ error: "Approval request not found" }, { status: 404 });
    }

    if (result.reason === "NOT_REQUIRED") {
      return NextResponse.json({ error: "You are not required to approve this request" }, { status: 403 });
    }

    if (result.reason === "ALREADY_VOTED") {
      return NextResponse.json({ error: "You have already voted for this request" }, { status: 409 });
    }

    const io = getSocketServer();
    io?.emit("assignment:approval-progress", result.pending);

    const decision = evaluateAssignmentApproval(result.pending);

    if (decision.status === "approved") {
      const logs = await saveAssignmentAlgorithm({
        previousAlgorithm: result.pending.previousAlgorithm,
        newAlgorithm: result.pending.newAlgorithm,
        changedBy: result.pending.requestedBy,
      });
      const cooldown = await getAssignAlgorithmCooldown();
      clearPendingAssignmentApproval();
      io?.emit("assignment:approval-resolved", {
        status: "approved",
        approvalId: result.pending.id,
        reason: decision.reason,
      });

      return NextResponse.json({
        success: true,
        changed: true,
        algorithm: result.pending.newAlgorithm,
        logs,
        mode: "applied",
        cooldown,
      });
    }

    if (decision.status === "rejected") {
      clearPendingAssignmentApproval();
      io?.emit("assignment:approval-resolved", {
        status: "rejected",
        approvalId: result.pending.id,
        reason: decision.reason,
      });

      return NextResponse.json({
        success: true,
        changed: false,
        mode: "rejected",
        pendingApproval: null,
      });
    }

    return NextResponse.json({
      success: true,
      changed: false,
      mode: "pending",
      pendingApproval: result.pending,
    });
  } catch (error) {
    console.error("Error approving assignment algorithm setting:", error);
    return NextResponse.json(
      { error: "Failed to approve assignment algorithm" },
      { status: 500 }
    );
  }
};
