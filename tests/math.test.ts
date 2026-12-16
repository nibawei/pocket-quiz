import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MathText } from "../src/components/MathText";
import { splitMath } from "../src/lib/math";

describe("splitMath", () => {
  it("splits inline dollar math from surrounding text", () => {
    const text = String.raw`函数 $f(x)=\frac{1}{2}$ 的值`;
    expect(splitMath(text)).toEqual([
      { kind: "text", value: "函数 " },
      { kind: "math", value: String.raw`f(x)=\frac{1}{2}`, display: false },
      { kind: "text", value: " 的值" }
    ]);
  });

  it("supports display math, including multiline content", () => {
    expect(splitMath(String.raw`前 $$x^2$$ 后`)).toEqual([
      { kind: "text", value: "前 " },
      { kind: "math", value: "x^2", display: true },
      { kind: "text", value: " 后" }
    ]);
    expect(splitMath("$$\nx^2\n$$")).toEqual([
      { kind: "math", value: "\nx^2\n", display: true }
    ]);
  });

  it("supports backslash delimiters", () => {
    const text = String.raw`前 \(x+1\) 中 \[y=2\] 后`;
    expect(splitMath(text)).toEqual([
      { kind: "text", value: "前 " },
      { kind: "math", value: "x+1", display: false },
      { kind: "text", value: " 中 " },
      { kind: "math", value: "y=2", display: true },
      { kind: "text", value: " 后" }
    ]);
  });

  it("keeps currency-like dollar text and whitespace-padded dollars as text", () => {
    expect(splitMath("价格 $5 和 $10")).toEqual([
      { kind: "text", value: "价格 $5 和 $10" }
    ]);
    expect(splitMath("$x$2")).toEqual([{ kind: "text", value: "$x$2" }]);
    expect(splitMath("$ x $")).toEqual([{ kind: "text", value: "$ x $" }]);
    expect(splitMath("$x $")).toEqual([{ kind: "text", value: "$x $" }]);
  });

  it("keeps escaped and unmatched delimiters as text", () => {
    expect(splitMath(String.raw`价格 \$5 和 \$10`)).toEqual([
      { kind: "text", value: String.raw`价格 \$5 和 \$10` }
    ]);
    expect(splitMath("$x")).toEqual([{ kind: "text", value: "$x" }]);
    expect(splitMath("前 $x^2 后")).toEqual([{ kind: "text", value: "前 $x^2 后" }]);
  });

  it("handles empty input", () => {
    expect(splitMath("")).toEqual([]);
  });
});

describe("MathText", () => {
  it("renders inline formulas through KaTeX", () => {
    const html = renderToStaticMarkup(
      createElement(MathText, { text: String.raw`求 $x^2$ 的值` })
    );
    expect(html).toContain('class="math-text"');
    expect(html).toContain('class="katex"');
    expect(html).toContain('class="math-inline"');
    expect(html).toContain("求 ");
  });

  it("renders display formulas with the block wrapper", () => {
    const html = renderToStaticMarkup(createElement(MathText, { text: "$$x^2$$" }));
    expect(html).toContain('class="math-block"');
    expect(html).toContain("katex-display");
  });
});
