import { createClient } from "redis";
import type { RedisClientType } from "redis";

let client: RedisClientType | undefined;

export async function getRedis() {
  if (client && client.isOpen) return client;

  const url = process.env.REDIS_URL ?? "redis://127.0.0.1:6379";
  client = createClient({ url });

  client.on("error", () => {
    // keep logging minimal on server
    // console.error("Redis error");
  });

  // Connect if needed
  if (!client.isOpen) await client.connect();

  return client;
}

export default getRedis;
