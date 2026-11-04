import { prisma } from "@/lib/prisma";
import { getSocketServer } from "@/lib/socket";

export const DEFAULT_ASSIGN_ALGORITHM = "least_loaded";
export const ASSIGN_ALGORITHM_OPTIONS = [
  "least_loaded",
  "round_robin",
  "random",
  "manual",
] as const;

export type AssignAlgorithm = (typeof ASSIGN_ALGORITHM_OPTIONS)[number];

export type AssignmentAlgorithmLogEntry = {
  id: string;
  previousAlgorithm: AssignAlgorithm;
  newAlgorithm: AssignAlgorithm;
  changedBy: string;
  changedAt: string;
};

const ASSIGN_ALGORITHM_KEY = "assign_algorithm";
const ASSIGN_ALGORITHM_LOG_KEY = "assign_algorithm_change_logs";

export const isValidAssignAlgorithm = (value: string): value is AssignAlgorithm => {
  return ASSIGN_ALGORITHM_OPTIONS.includes(value as AssignAlgorithm);
};

export const normalizeAssignAlgorithm = (value?: string | null): AssignAlgorithm => {
  if (!value) return DEFAULT_ASSIGN_ALGORITHM;
  return isValidAssignAlgorithm(value) ? value : DEFAULT_ASSIGN_ALGORITHM;
};

export const getCurrentAssignAlgorithm = async () => {
  const setting = await prisma.settings.findUnique({
    where: { key: ASSIGN_ALGORITHM_KEY },
  });

  return normalizeAssignAlgorithm(setting?.value);
};

export const getAssignAlgorithmLogs = async () => {
  const setting = await prisma.settings.findUnique({
    where: { key: ASSIGN_ALGORITHM_LOG_KEY },
  });

  if (!setting?.value) {
    return [] as AssignmentAlgorithmLogEntry[];
  }

  try {
    const parsed = JSON.parse(setting.value) as AssignmentAlgorithmLogEntry[];
    if (!Array.isArray(parsed)) return [];

    return parsed
      .filter(
        (item) =>
          item &&
          typeof item.id === "string" &&
          isValidAssignAlgorithm(item.previousAlgorithm) &&
          isValidAssignAlgorithm(item.newAlgorithm) &&
          typeof item.changedBy === "string" &&
          typeof item.changedAt === "string"
      )
      .slice(0, 100);
  } catch {
    return [] as AssignmentAlgorithmLogEntry[];
  }
};

export const recordAssignAlgorithmChange = async ({
  previousAlgorithm,
  newAlgorithm,
  changedBy,
}: {
  previousAlgorithm: AssignAlgorithm;
  newAlgorithm: AssignAlgorithm;
  changedBy?: string;
}) => {
  if (previousAlgorithm === newAlgorithm) {
    return getAssignAlgorithmLogs();
  }

  const nowIso = new Date().toISOString();
  const actor = changedBy?.trim() || "Unknown";

  const logs = await getAssignAlgorithmLogs();
  const nextLog: AssignmentAlgorithmLogEntry = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    previousAlgorithm,
    newAlgorithm,
    changedBy: actor,
    changedAt: nowIso,
  };

  const nextLogs = [nextLog, ...logs].slice(0, 100);

  await prisma.settings.upsert({
    where: { key: ASSIGN_ALGORITHM_LOG_KEY },
    update: {
      value: JSON.stringify(nextLogs),
      description: "History log for assignment algorithm changes",
    },
    create: {
      key: ASSIGN_ALGORITHM_LOG_KEY,
      value: JSON.stringify(nextLogs),
      description: "History log for assignment algorithm changes",
    },
  });

  const io = getSocketServer();
  io?.emit("settings:assign-algorithm-updated", {
    previousAlgorithm,
    newAlgorithm,
    changedBy: actor,
    changedAt: nowIso,
  });

  return nextLogs;
};
