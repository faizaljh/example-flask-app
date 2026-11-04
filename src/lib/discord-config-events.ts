type DiscordConfigChangedHandler = () => void | Promise<void>;

const discordConfigChangedHandlers = new Set<DiscordConfigChangedHandler>();

export const onDiscordConfigChanged = (handler: DiscordConfigChangedHandler) => {
  discordConfigChangedHandlers.add(handler);

  return () => {
    discordConfigChangedHandlers.delete(handler);
  };
};

export const emitDiscordConfigChanged = async () => {
  const handlers = Array.from(discordConfigChangedHandlers);
  const errors: string[] = [];

  await Promise.all(
    handlers.map(async (handler) => {
      try {
        await handler();
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unknown Discord reload error";
        errors.push(message);
        console.error("Error in Discord config changed handler:", error);
      }
    })
  );

  if (errors.length > 0) {
    throw new Error(errors.join("; "));
  }
};
