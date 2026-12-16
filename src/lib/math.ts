export type MathTextSegment =
  | { kind: "text"; value: string }
  | { kind: "math"; value: string; display: boolean };

function isEscaped(text: string, index: number): boolean {
  let backslashes = 0;
  for (let i = index - 1; i >= 0 && text[i] === "\\"; i--) backslashes++;
  return backslashes % 2 === 1;
}

function findDelimitedClose(text: string, start: number, close: string): number {
  for (let i = start; i <= text.length - close.length; i++) {
    if (text.startsWith(close, i) && !isEscaped(text, i)) return i;
  }
  return -1;
}

function findInlineDollarClose(text: string, start: number): number {
  for (let i = start; i < text.length; i++) {
    if (text[i] === "\n") return -1;
    if (text[i] !== "$" || isEscaped(text, i)) continue;
    if (i === start) return -1;
    if (/\s/.test(text[i - 1])) return -1;
    if (i + 1 < text.length && /\d/.test(text[i + 1])) return -1;
    return i;
  }
  return -1;
}

/**
 * Split a string into literal text and LaTeX segments.
 *
 * Inline math uses `$...$` or `\(...\)`; display math uses `$$...$$` or `\[...\]`.
 * Single-dollar delimiters are deliberately conservative (no whitespace just inside
 * the delimiters, no line breaks, and no closing dollar followed by a digit) so
 * currency such as "$5 和 $10" stays ordinary text.
 */
export function splitMath(input: string): MathTextSegment[] {
  const segments: MathTextSegment[] = [];
  let textStart = 0;
  let cursor = 0;

  while (cursor < input.length) {
    const char = input[cursor];
    let opener: { contentStart: number; close: string; display: boolean; openLength: number; dollar: boolean } | null =
      null;

    if (char === "$" && !isEscaped(input, cursor)) {
      if (input[cursor + 1] === "$") {
        opener = { contentStart: cursor + 2, close: "$$", display: true, openLength: 2, dollar: false };
      } else {
        const next = input[cursor + 1];
        if (next && !/\s/.test(next)) {
          opener = { contentStart: cursor + 1, close: "$", display: false, openLength: 1, dollar: true };
        }
      }
    } else if (char === "\\" && !isEscaped(input, cursor)) {
      if (input[cursor + 1] === "(") {
        opener = { contentStart: cursor + 2, close: "\\)", display: false, openLength: 2, dollar: false };
      } else if (input[cursor + 1] === "[") {
        opener = { contentStart: cursor + 2, close: "\\]", display: true, openLength: 2, dollar: false };
      }
    }

    if (!opener) {
      cursor++;
      continue;
    }

    const closeIndex = opener.dollar
      ? findInlineDollarClose(input, opener.contentStart)
      : findDelimitedClose(input, opener.contentStart, opener.close);
    if (closeIndex < 0 || closeIndex === opener.contentStart) {
      cursor += opener.openLength;
      continue;
    }

    if (cursor > textStart) {
      segments.push({ kind: "text", value: input.slice(textStart, cursor) });
    }
    segments.push({
      kind: "math",
      value: input.slice(opener.contentStart, closeIndex),
      display: opener.display
    });
    cursor = closeIndex + opener.close.length;
    textStart = cursor;
  }

  if (textStart < input.length) {
    segments.push({ kind: "text", value: input.slice(textStart) });
  }
  return segments;
}
