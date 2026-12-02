const EMOTICONS: [string, string][] = [
  [":-)", "🙂"],
  [":)", "🙂"],
  [":-D", "😄"],
  [":D", "😄"],
  [";-)", "😉"],
  [";)", "😉"],
  [":-(", "🙁"],
  [":(", "🙁"],
  [":-P", "😛"],
  [":P", "😛"],
  [":-p", "😛"],
  [":p", "😛"],
  [":'(", "😢"],
  [":-/", "😕"],
  [":/", "😕"],
  [":-|", "😐"],
  [":|", "😐"],
  [":-o", "😮"],
  [":o", "😮"],
  [":-O", "😮"],
  [":O", "😮"],
  ["</3", "💔"],
  ["<3", "❤️"],
  [":-*", "😘"],
  [":*", "😘"],
  ["xD", "😆"],
  ["XD", "😆"],
  [":3", "😺"],
  ["B)", "😎"],
];

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const PATTERN = new RegExp(
  `(^|[\\s(])(${EMOTICONS.map(([token]) => escapeRegExp(token)).join("|")})(?=$|[\\s).,!?;:])`,
  "g",
);

const LOOKUP = new Map(EMOTICONS);

function replaceOutsideCode(input: string): string {
  return input.replace(PATTERN, (_match, prefix: string, token: string) => `${prefix}${LOOKUP.get(token) ?? token}`);
}

/** Replace text emoticons outside inline code and fenced code blocks. */
export function convertEmoticons(input: string): string {
  return input
    .split(/(```[\s\S]*?```|`[^`\n]+`)/g)
    .map((part, index) => (index % 2 === 1 ? part : replaceOutsideCode(part)))
    .join("");
}