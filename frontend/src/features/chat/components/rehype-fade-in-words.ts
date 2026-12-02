import type { Element, ElementContent, Root, RootContent, Text } from "hast";

/** Words animate on mount; React keeps already-rendered spans, so only new words fade in. */
const WORD_CLASS = "animate-stream-word";
const SKIPPED_TAGS = new Set(["code", "pre"]);

/**
 * Rehype plugin that wraps every word of the rendered Markdown in a span with
 * a fade-in animation. Whitespace stays plain text, and code is left as is.
 */
export function rehypeFadeInWords() {
  return (tree: Root) => {
    wrapWords(tree);
  };
}

function wrapWords(node: Root | Element): void {
  const children: RootContent[] = node.children;
  node.children = children.flatMap((child): RootContent[] => {
    if (child.type === "text") return splitIntoWords(child);
    if (child.type === "element" && !SKIPPED_TAGS.has(child.tagName)) wrapWords(child);
    return [child];
  }) as typeof node.children;
}

function splitIntoWords(text: Text): ElementContent[] {
  return text.value
    .split(/(\s+)/)
    .filter((piece) => piece.length > 0)
    .map((piece) =>
      /^\s+$/.test(piece)
        ? { type: "text", value: piece }
        : {
            type: "element",
            tagName: "span",
            properties: { className: [WORD_CLASS], dataStreamWord: "" },
            children: [{ type: "text", value: piece }],
          },
    );
}
