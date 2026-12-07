import { createCn } from "cn/config";

/**
 * The project's type scale (`.text-display-*` ... `.text-data-*` in
 * app/globals.css). The merger has to be told these are font sizes: left to
 * guess, it reads any unknown `text-*` class as a color, so
 * `cn("text-data-lg text-ink-primary")` silently dropped the type class.
 */
const TYPE_SCALE_STEPS = [
  "display-xl",
  "display-lg",
  "display-md",
  "heading-lg",
  "heading-md",
  "heading-sm",
  "body-lg",
  "body-md",
  "body-sm",
  "label-md",
  "label-sm",
  "data-xl",
  "data-lg",
  "data-md",
  "data-sm",
];

/** Class-name merging for the whole app. Import it from here, never from "cn" directly. */
export const cn = createCn({
  extend: { classGroups: { "font-size": [{ text: TYPE_SCALE_STEPS }] } },
});
