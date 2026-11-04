import type { AssignAlgorithm } from "@/lib/assignment-algorithm";

export type AssignmentApproval = {
  id: string;
  previousAlgorithm: AssignAlgorithm;
  newAlgorithm: AssignAlgorithm;
  requestedBy: string;
  requestedAt: string;
  requiredAgents: string[];
  approvedAgents: string[];
  rejectedAgents: string[];
};

export type ApprovalDecision = {
  status: "pending" | "approved" | "rejected";
  reason?: "MAJORITY_DISAGREE" | "COMPLETED";
};

const globalForAssignmentApproval = globalThis as unknown as {
  pendingAssignmentApproval?: AssignmentApproval | null;
};

const uniqueNames = (names: string[]) => {
  return Array.from(
    new Set(
      names
        .map((name) => name.trim())
        .filter(Boolean)
    )
  );
};

export const getPendingAssignmentApproval = () => {
  return globalForAssignmentApproval.pendingAssignmentApproval ?? null;
};

export const clearPendingAssignmentApproval = () => {
  globalForAssignmentApproval.pendingAssignmentApproval = null;
};

export const createPendingAssignmentApproval = ({
  previousAlgorithm,
  newAlgorithm,
  requestedBy,
  requiredAgents,
}: {
  previousAlgorithm: AssignAlgorithm;
  newAlgorithm: AssignAlgorithm;
  requestedBy: string;
  requiredAgents: string[];
}) => {
  const pending = getPendingAssignmentApproval();
  if (pending) {
    return null;
  }

  const required = uniqueNames(requiredAgents);
  const approved = required.includes(requestedBy) ? [requestedBy] : [];

  const next: AssignmentApproval = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    previousAlgorithm,
    newAlgorithm,
    requestedBy,
    requestedAt: new Date().toISOString(),
    requiredAgents: required,
    approvedAgents: approved,
    rejectedAgents: [],
  };

  globalForAssignmentApproval.pendingAssignmentApproval = next;
  return next;
};

export const votePendingAssignment = ({
  approvalId,
  agentName,
  action,
}: {
  approvalId: string;
  agentName: string;
  action: "agree" | "disagree";
}) => {
  const pending = getPendingAssignmentApproval();
  if (!pending || pending.id !== approvalId) {
    return { pending: null, voted: false, reason: "NOT_FOUND" as const };
  }

  if (!pending.requiredAgents.includes(agentName)) {
    return { pending, voted: false, reason: "NOT_REQUIRED" as const };
  }

  if (pending.approvedAgents.includes(agentName) || pending.rejectedAgents.includes(agentName)) {
    return { pending, voted: false, reason: "ALREADY_VOTED" as const };
  }

  if (action === "agree") {
    pending.approvedAgents = [...pending.approvedAgents, agentName];
  } else {
    pending.rejectedAgents = [...pending.rejectedAgents, agentName];
  }

  globalForAssignmentApproval.pendingAssignmentApproval = pending;
  return { pending, voted: true, reason: null };
};

export const isAssignmentApprovalComplete = (approval: AssignmentApproval) => {
  const required = uniqueNames(approval.requiredAgents);
  const approved = uniqueNames(approval.approvedAgents);
  const rejected = uniqueNames(approval.rejectedAgents);
  return (
    required.length > 0 &&
    required.every((name) => approved.includes(name) || rejected.includes(name))
  );
};

export const evaluateAssignmentApproval = (approval: AssignmentApproval): ApprovalDecision => {
  const required = uniqueNames(approval.requiredAgents);
  const approvedCount = uniqueNames(approval.approvedAgents).length;
  const rejectedCount = uniqueNames(approval.rejectedAgents).length;

  if (required.length === 0) {
    return { status: "approved", reason: "COMPLETED" };
  }

  const majorityThreshold = Math.floor(required.length / 2) + 1;

  if (rejectedCount >= majorityThreshold) {
    return { status: "rejected", reason: "MAJORITY_DISAGREE" };
  }

  if (!isAssignmentApprovalComplete(approval)) {
    return { status: "pending" };
  }

  if (rejectedCount >= approvedCount) {
    return { status: "rejected", reason: "COMPLETED" };
  }

  return { status: "approved", reason: "COMPLETED" };
};
