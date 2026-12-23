// Pine syntax highlighting: a single-pass scanner that splits source into
// token segments for the editor's highlight layer. Pure and lossless --
// concatenating the segment texts reproduces the input exactly (the
// overlay editor depends on that: the highlighted layer and the textarea
// must stay glyph-aligned). Classification is deliberately conservative:
// an identifier the scanner does not know is a variable, never a guess.

import type { TokenKind } from "./editor-themes";

export interface TokenSegment {
  readonly text: string;
  readonly kind: TokenKind;
}

const KEYWORDS: ReadonlySet<string> = new Set([
  "and",
  "or",
  "not",
  "if",
  "else",
  "for",
  "while",
  "switch",
  "break",
  "continue",
  "var",
  "varip",
  "import",
  "export",
  "as",
  "method",
  "type",
  "enum",
  "strategy",
  "indicator",
  "study",
  "library",
]);

const TYPES: ReadonlySet<string> = new Set([
  "int",
  "float",
  "bool",
  "string",
  "color",
  "line",
  "label",
  "box",
  "table",
  "polyline",
  "linefill",
  "array",
  "matrix",
  "map",
  "series",
  "simple",
  "const",
]);

const CONSTANTS: ReadonlySet<string> = new Set(["true", "false", "na"]);

/** Namespaces whose members are engine builtins (ta.ema, math.abs, ...). */
const NAMESPACES: ReadonlySet<string> = new Set([
  "ta",
  "math",
  "str",
  "array",
  "matrix",
  "map",
  "strategy",
  "request",
  "input",
  "color",
  "dayofweek",
  "dayofmonth",
  "barstate",
  "syminfo",
  "timeframe",
  "chart",
  "extend",
  "xloc",
  "yloc",
  "size",
  "text",
  "font",
  "shape",
  "location",
  "display",
  "format",
  "order",
  "currency",
  "adjustment",
  "backadjustment",
  "settlement_as_close",
  "dividends",
  "splits",
  "earnings",
]);

const OPERATORS: readonly string[] = [
  "==",
  "!=",
  "<=",
  ">=",
  "=>",
  "+=",
  "-=",
  "*=",
  "/=",
  "%=",
  "+",
  "-",
  "*",
  "/",
  "%",
  "=",
  "<",
  ">",
  "?",
  ":",
];

function isWordChar(ch: string): boolean {
  return /[A-Za-z0-9_]/.test(ch);
}

function isDigit(ch: string): boolean {
  return /[0-9]/.test(ch);
}

/** Split Pine source into token segments; adjacent same-kind runs merge. */
export function tokenizePine(source: string): TokenSegment[] {
  const segments: TokenSegment[] = [];
  const push = (text: string, kind: TokenKind): void => {
    if (text.length === 0) {
      return;
    }
    const last = segments[segments.length - 1];
    if (last && last.kind === kind) {
      segments[segments.length - 1] = { text: last.text + text, kind };
      return;
    }
    segments.push({ text, kind });
  };

  let i = 0;
  const n = source.length;
  while (i < n) {
    const ch = source[i] ?? "";
    const next = source[i + 1] ?? "";

    // Comments: line and block.
    if (ch === "/" && next === "/") {
      let j = i;
      while (j < n && source[j] !== "\n") {
        j += 1;
      }
      push(source.slice(i, j), "comment");
      i = j;
      continue;
    }
    if (ch === "/" && next === "*") {
      const end = source.indexOf("*/", i + 2);
      const j = end === -1 ? n : end + 2;
      push(source.slice(i, j), "comment");
      i = j;
      continue;
    }

    // Strings: double-quoted, backslash escapes.
    if (ch === '"') {
      let j = i + 1;
      while (j < n) {
        const c = source[j] ?? "";
        if (c === "\\") {
          j += 2;
          continue;
        }
        if (c === '"' || c === "\n") {
          j += c === '"' ? 1 : 0;
          break;
        }
        j += 1;
      }
      push(source.slice(i, j), "string");
      i = j;
      continue;
    }

    // Colour literals: #RGB, #RRGGBB, #RRGGBBAA.
    if (ch === "#" && /[0-9A-Fa-f]/.test(next)) {
      let j = i + 1;
      while (j < n && /[0-9A-Fa-f]/.test(source[j] ?? "")) {
        j += 1;
      }
      push(source.slice(i, j), "constant");
      i = j;
      continue;
    }

    // Numbers: digits with optional fraction, exponent and separators.
    if (isDigit(ch)) {
      let j = i;
      while (j < n && /[0-9_]/.test(source[j] ?? "")) {
        j += 1;
      }
      if (source[j] === "." && isDigit(source[j + 1] ?? "")) {
        j += 1;
        while (j < n && /[0-9_]/.test(source[j] ?? "")) {
          j += 1;
        }
      }
      if (source[j] === "e" || source[j] === "E") {
        let k = j + 1;
        if (source[k] === "+" || source[k] === "-") {
          k += 1;
        }
        if (isDigit(source[k] ?? "")) {
          while (k < n && /[0-9_]/.test(source[k] ?? "")) {
            k += 1;
          }
          j = k;
        }
      }
      push(source.slice(i, j), "number");
      i = j;
      continue;
    }

    // Identifiers, keywords, and member access (ns.member).
    if (/[A-Za-z_]/.test(ch)) {
      let j = i;
      while (j < n && isWordChar(source[j] ?? "")) {
        j += 1;
      }
      const word = source.slice(i, j);
      if (KEYWORDS.has(word)) {
        push(word, "keyword");
        i = j;
        continue;
      }
      if (CONSTANTS.has(word)) {
        push(word, "constant");
        i = j;
        continue;
      }
      // Member access: word.member -- namespace in builtin colour, the
      // member as a call when followed by "(", else a builtin constant.
      if (source[j] === "." && /[A-Za-z_]/.test(source[j + 1] ?? "")) {
        let k = j + 1;
        while (k < n && isWordChar(source[k] ?? "")) {
          k += 1;
        }
        const member = source.slice(j + 1, k);
        const isNamespace = NAMESPACES.has(word) || TYPES.has(word);
        push(word, isNamespace ? "builtin" : "variable");
        push(".", "punctuation");
        if (source[k] === "(") {
          push(member, "function");
        } else if (word === "color") {
          push(member, "constant");
        } else {
          push(member, "builtin");
        }
        i = k;
        continue;
      }
      if (TYPES.has(word)) {
        push(word, "type");
        i = j;
        continue;
      }
      if (source[j] === "(") {
        push(word, "function");
        i = j;
        continue;
      }
      push(word, "variable");
      i = j;
      continue;
    }

    // Operators (longest first via the table order).
    const operator = OPERATORS.find((op) => source.startsWith(op, i));
    if (operator) {
      push(operator, "operator");
      i += operator.length;
      continue;
    }

    // Punctuation.
    if ("()[],;.".includes(ch)) {
      push(ch, "punctuation");
      i += 1;
      continue;
    }

    // Everything else (whitespace, newlines) is plain.
    push(ch, "plain");
    i += 1;
  }
  return segments;
}
