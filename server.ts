import { createServer } from "http";
import next from "next";
import { Server as SocketIOServer } from "socket.io";
import { setSocketServer } from "./src/lib/socket";
import { reloadDiscordBot, startDiscordBot } from "./src/lib/discord";
import { onDiscordConfigChanged } from "./src/lib/discord-config-events";

const dev = process.env.NODE_ENV !== "production";
const port = Number(process.env.PORT || 3000);
const host = "0.0.0.0";

const app = next({ dev });
const handle = app.getRequestHandler();

app.prepare().then(() => {
  const server = createServer((req, res) => {
    handle(req, res);
  });

  const io = new SocketIOServer(server, {
    path: "/socket.io",
  });

  setSocketServer(io);

  io.on("connection", (socket) => {
    let typingAgentName: string | null = null;

    socket.on("discussion:typing", (payload: { agentName?: string; isTyping?: boolean }) => {
      const agentName = typeof payload?.agentName === "string" ? payload.agentName.trim() : "";
      const isTyping = Boolean(payload?.isTyping);

      if (!agentName) {
        return;
      }

      if (isTyping) {
        typingAgentName = agentName;
      } else if (typingAgentName === agentName) {
        typingAgentName = null;
      }

      socket.broadcast.emit("discussion:typing", {
        agentName,
        isTyping,
      });
    });

    socket.on("disconnect", () => {
      if (!typingAgentName) {
        return;
      }

      socket.broadcast.emit("discussion:typing", {
        agentName: typingAgentName,
        isTyping: false,
      });
    });

    socket.emit("tickets:updated");
  });

  onDiscordConfigChanged(async () => {
    const result = await reloadDiscordBot();
    if (!result.success) {
      throw new Error(result.error ?? result.message);
    }
  });
  startDiscordBot();

  server.listen(port, host, () => {
    console.log(`Server ready on http://localhost:${port}`);
  });
});
