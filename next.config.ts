import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  reactCompiler: true,
  serverExternalPackages: ["discord.js", "@discordjs/ws", "zlib-sync"],
};

export default nextConfig;
