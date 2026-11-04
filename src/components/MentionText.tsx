import { parseMentions } from "@/lib/mention-parser";

export function MentionText({ content }: { content: string }) {
  const nodes = parseMentions(content);

  return (
    <>
      {nodes.map((node, idx) => {
        if (node.type === "mention") {
          return (
            <span key={idx} className="rounded bg-blue-200 px-1 font-semibold text-blue-900">
              {node.content}
            </span>
          );
        }
        return <span key={idx}>{node.content}</span>;
      })}
    </>
  );
}
