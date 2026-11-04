import { hash } from "bcryptjs";
import { prisma } from "../src/lib/prisma";

const ADMIN_USERNAME = process.env.ADMIN_USERNAME ?? "admin";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? "adminjagoan";
const ADMIN_AGENT_NAME = process.env.ADMIN_AGENT_NAME ?? "Administrator";

const seedAdmin = async () => {
  const passwordHash = await hash(ADMIN_PASSWORD, 10);

  const agent = await prisma.agent.upsert({
    where: { name: ADMIN_AGENT_NAME },
    update: {
      isActive: true,
      reactionEmoji: "✅",
    },
    create: {
      name: ADMIN_AGENT_NAME,
      isActive: true,
      reactionEmoji: "✅",
    },
  });

  await prisma.user.upsert({
    where: { username: ADMIN_USERNAME.toLowerCase() },
    update: {
      passwordHash,
      agentId: agent.id,
      isAdmin: true,
    },
    create: {
      username: ADMIN_USERNAME.toLowerCase(),
      passwordHash,
      agentId: agent.id,
      isAdmin: true,
    },
  });

  console.log(
    `Admin user ${ADMIN_USERNAME.toLowerCase()} siap. Password: ${ADMIN_PASSWORD}`,
  );
};

seedAdmin()
  .then(() => prisma.$disconnect())
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });