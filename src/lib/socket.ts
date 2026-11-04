import type { Server as SocketIOServer } from "socket.io";

const globalForSocket = globalThis as unknown as {
  io?: SocketIOServer;
};

export const setSocketServer = (io: SocketIOServer) => {
  globalForSocket.io = io;
};

export const getSocketServer = () => {
  return globalForSocket.io;
};
