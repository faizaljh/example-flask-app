import { hash } from "bcryptjs";
import { prisma } from "../src/lib/prisma";

const seed = async () => {
  const agents = [
    { name: "Rully", isAdmin: false },
    { name: "Geo", isAdmin: false },
    { name: "Yudha", isAdmin: false },
    { name: "Dipta", isAdmin: false },
    { name: "Candra", isAdmin: false },
    { name: "Reo", isAdmin: false },
    { name: "Aziz", isAdmin: true },
    { name: "Rizma", isAdmin: true },
  ];

  for (const data of agents) {
    const password = `${data.name}jagoan`;
    const passwordHash = await hash(password, 10);

    const agent = await prisma.agent.upsert({
      where: { name: data.name },
      update: {
        reactionEmoji: "✅",
      },
      create: {
        name: data.name,
        isActive: true,
        reactionEmoji: "✅",
      },
    });

    await prisma.user.upsert({
      where: { username: data.name.toLowerCase() },
      update: {
        passwordHash,
        agentId: agent.id,
        isAdmin: data.isAdmin,
      },
      create: {
        username: data.name.toLowerCase(),
        passwordHash,
        agentId: agent.id,
        isAdmin: data.isAdmin,
      },
    });

    console.log(`User ${data.name.toLowerCase()} dibuat dengan password: ${password}`);
  }
};

seed()
  .then(() => prisma.$disconnect())
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });