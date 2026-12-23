// Theme-set evidence (Simon's decisions, 2026-12-22): Catppuccin Mocha is
// the default with its REAL palette, four more named themes ship, and
// every theme colours every token kind the tokenizer emits.

import { describe, expect, it } from "vitest";

import {
  CATPPUCCIN_MOCHA,
  DEFAULT_EDITOR_THEME_ID,
  EDITOR_THEMES,
  editorThemeById,
  type TokenKind,
} from "../src/web/pine/editor-themes.js";

const TOKEN_KINDS: TokenKind[] = [
  "keyword",
  "string",
  "number",
  "function",
  "builtin",
  "type",
  "constant",
  "comment",
  "operator",
  "punctuation",
  "variable",
  "plain",
];

describe("editor themes", () => {
  it("ships the decided set, Catppuccin Mocha first and default", () => {
    expect(EDITOR_THEMES.map((theme) => theme.id)).toEqual([
      "catppuccin-mocha",
      "monokai",
      "github-dark",
      "one-dark",
      "shades-of-purple",
    ]);
    expect(DEFAULT_EDITOR_THEME_ID).toBe("catppuccin-mocha");
    expect(editorThemeById("nonsense")).toBe(CATPPUCCIN_MOCHA);
  });

  it("Catppuccin Mocha carries the real published palette", () => {
    expect(CATPPUCCIN_MOCHA.background).toBe("#1e1e2e");
    expect(CATPPUCCIN_MOCHA.tokens.keyword.color).toBe("#cba6f7"); // mauve
    expect(CATPPUCCIN_MOCHA.tokens.string.color).toBe("#a6e3a1"); // green
    expect(CATPPUCCIN_MOCHA.tokens.number.color).toBe("#fab387"); // peach
    expect(CATPPUCCIN_MOCHA.tokens.function.color).toBe("#89b4fa"); // blue
    expect(CATPPUCCIN_MOCHA.tokens.comment.italic).toBe(true);
  });

  it("every theme colours every token kind with a hex colour", () => {
    for (const theme of EDITOR_THEMES) {
      for (const kind of TOKEN_KINDS) {
        expect(theme.tokens[kind].color, `${theme.id}/${kind}`).toMatch(/^#[0-9a-fA-F]{6}$/);
      }
      expect(theme.background).toMatch(/^#[0-9a-fA-F]{6}$/);
    }
  });
});
