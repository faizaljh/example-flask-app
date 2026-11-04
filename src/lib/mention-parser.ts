export type MentionNode = {
  type: "text" | "mention";
  content: string;
};

export const parseMentions = (text: string): MentionNode[] => {
  const mentionRegex = /(@[a-zA-Z0-9_-]+)/g;
  const parts = text.split(mentionRegex);

  return parts
    .filter((part) => part.length > 0)
    .map((part) => ({
      type: part.startsWith("@") ? "mention" : "text",
      content: part,
    }));
};

export const extractMentionedNames = (text: string): string[] => {
  const mentionRegex = /@([a-zA-Z0-9_-]+)/g;
  const matches = text.match(mentionRegex) ?? [];
  return [...new Set(matches.map((m) => m.slice(1)))];
};
