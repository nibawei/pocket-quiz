import { Fragment, useMemo } from "react";
import katex from "katex";
import { splitMath } from "../lib/math";

interface MathTextProps {
  text: string;
}

export function MathText({ text }: MathTextProps) {
  const segments = useMemo(() => splitMath(text), [text]);

  return (
    <span className="math-text">
      {segments.map((segment, index) => {
        if (segment.kind === "text") {
          return <Fragment key={index}>{segment.value}</Fragment>;
        }

        let html = "";
        try {
          html = katex.renderToString(segment.value, {
            displayMode: segment.display,
            throwOnError: false,
            output: "htmlAndMathml",
            strict: "ignore",
            trust: false
          });
        } catch {
          html = "";
        }
        if (!html) return <Fragment key={index}>{segment.value}</Fragment>;

        return (
          <span
            key={index}
            className={segment.display ? "math-block" : "math-inline"}
            dangerouslySetInnerHTML={{ __html: html }}
          />
        );
      })}
    </span>
  );
}
