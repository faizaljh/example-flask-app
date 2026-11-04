import { TicketStatus } from "@prisma/client";
import { prisma } from "./prisma";

export type AssignAlgorithm = "least_loaded" | "round_robin" | "random" | "manual";

const getAlgorithmSetting = async (): Promise<AssignAlgorithm> => {
  const setting = await prisma.settings.findUnique({
    where: { key: "assign_algorithm" },
  });
  const value = setting?.value ?? "least_loaded";
  const valid: AssignAlgorithm[] = ["least_loaded", "round_robin", "random", "manual"];
  return valid.includes(value as AssignAlgorithm) ? (value as AssignAlgorithm) : "least_loaded";
};


const pickLeastLoaded = async (agents: { id: string }[]) => {
  const grouped = await prisma.ticket.groupBy({
    by: ["assignedAgentId"],
    where: {
      assignedAgentId: { not: null },
      status: {
        in: [
          TicketStatus.NEW,
          TicketStatus.ASSIGNED,
          TicketStatus.INPROG,
          TicketStatus.CHECKING,
        ],
      },
    },
    _count: { _all: true },
  });

  const countByAgent = new Map<string, number>();
  for (const row of grouped) {
    if (row.assignedAgentId) {
      countByAgent.set(row.assignedAgentId, row._count._all);
    }
  }

  let picked = agents[0];
  let minCount = countByAgent.get(picked.id) ?? 0;

  for (const agent of agents.slice(1)) {
    const agentCount = countByAgent.get(agent.id) ?? 0;
    if (agentCount < minCount) {
      picked = agent;
      minCount = agentCount;
    }
  }

  return picked;
};

/**
 * Round Robin: pick the next agent after the last one who was assigned
 */
const pickRoundRobin = async (agents: { id: string }[]) => {
  const lastAssignment = await prisma.assignment.findFirst({
    where: {
      NOT: {
        ticket: {
          status: TicketStatus.ANSWERED,
          assignedAgentId: null,
        },
      },
    },
    orderBy: { assignedAt: "desc" },
  });

  if (!lastAssignment) {
    return agents[0];
  }

  const lastIndex = agents.findIndex((a) => a.id === lastAssignment.agentId);
  const nextIndex = (lastIndex + 1) % agents.length;
  return agents[nextIndex];
};

/**
 * Random: pick a random active agent
 */
const pickRandom = (agents: { id: string }[]) => {
  const index = Math.floor(Math.random() * agents.length);
  return agents[index];
};

export const autoAssignTicket = async (ticketId: string) => {
  const algorithm = await getAlgorithmSetting();

  if (algorithm === "manual") {
    return null;
  }

  const agents = await prisma.agent.findMany({
    where: { isActive: true },
    orderBy: { createdAt: "asc" },
  });

  if (agents.length === 0) {
    return null;
  }

  let picked: { id: string };

  switch (algorithm) {
    case "round_robin":
      picked = await pickRoundRobin(agents);
      break;
    case "random":
      picked = pickRandom(agents);
      break;
    case "least_loaded":
    default:
      picked = await pickLeastLoaded(agents);
      break;
  }

  const updated = await prisma.ticket.update({
    where: { id: ticketId },
    data: {
      status: TicketStatus.ASSIGNED,
      assignedAgentId: picked.id,
      assignedAt: new Date(),
      assignments: {
        create: { agentId: picked.id },
      },
    },
    include: { assignedAgent: true },
  });

  return updated;
};
