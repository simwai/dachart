// Editor syntax themes (Simon's decisions, 2026-12-22).
// The default is REAL Catppuccin Mocha with its full token palette at
// proper contrast -- the washed-out pastel imitation in the first concept
// mockups was explicitly rejected. Four more themes ship in the set
// (Monokai, GitHub Dark, One Dark, Shades of Purple); each is the real
// published palette of its theme, mapped onto the tokenizer's token kinds.
// A theme restyles ONLY the editor, never the app chrome.

/** Token kinds the Pine tokenizer emits; every theme colours all of them. */
export type TokenKind =
  | "keyword"
  | "string"
  | "number"
  | "function"
  | "builtin"
  | "type"
  | "constant"
  | "comment"
  | "operator"
  | "punctuation"
  | "variable"
  | "plain";

export interface TokenStyle {
  readonly color: string;
  readonly italic?: boolean;
}

export interface EditorTheme {
  readonly id: string;
  readonly label: string;
  /** Editor surface the code sits on. */
  readonly background: string;
  /** Gutter (line numbers) surface. */
  readonly gutterBackground: string;
  /** Default text (identifiers not otherwise classified). */
  readonly foreground: string;
  readonly lineNumber: string;
  /** Current-line highlight, translucent. */
  readonly activeLine: string;
  readonly selection: string;
  readonly caret: string;
  readonly error: string;
  readonly tokens: Readonly<Record<TokenKind, TokenStyle>>;
}

export const CATPPUCCIN_MOCHA: EditorTheme = {
  id: "catppuccin-mocha",
  label: "Catppuccin Mocha",
  background: "#1e1e2e",
  gutterBackground: "#181825",
  foreground: "#cdd6f4",
  lineNumber: "#6c7086",
  activeLine: "#31324466",
  selection: "#585b70aa",
  caret: "#f5e0dc",
  error: "#f38ba8",
  tokens: {
    keyword: { color: "#cba6f7" },
    string: { color: "#a6e3a1" },
    number: { color: "#fab387" },
    function: { color: "#89b4fa" },
    builtin: { color: "#89b4fa" },
    type: { color: "#f9e2af" },
    constant: { color: "#fab387" },
    comment: { color: "#6c7086", italic: true },
    operator: { color: "#89dceb" },
    punctuation: { color: "#9399b2" },
    variable: { color: "#cdd6f4" },
    plain: { color: "#cdd6f4" },
  },
};

export const MONOKAI: EditorTheme = {
  id: "monokai",
  label: "Monokai",
  background: "#272822",
  gutterBackground: "#1e1f1a",
  foreground: "#f8f8f2",
  lineNumber: "#75715e",
  activeLine: "#3e3d3266",
  selection: "#49483eaa",
  caret: "#f8f8f0",
  error: "#f92672",
  tokens: {
    keyword: { color: "#f92672" },
    string: { color: "#e6db74" },
    number: { color: "#ae81ff" },
    function: { color: "#a6e22e" },
    builtin: { color: "#66d9ef" },
    type: { color: "#66d9ef" },
    constant: { color: "#ae81ff" },
    comment: { color: "#75715e", italic: true },
    operator: { color: "#f92672" },
    punctuation: { color: "#f8f8f2" },
    variable: { color: "#f8f8f2" },
    plain: { color: "#f8f8f2" },
  },
};

export const GITHUB_DARK: EditorTheme = {
  id: "github-dark",
  label: "GitHub Dark",
  background: "#0d1117",
  gutterBackground: "#010409",
  foreground: "#e6edf3",
  lineNumber: "#6e7681",
  activeLine: "#161b2266",
  selection: "#264f78aa",
  caret: "#e6edf3",
  error: "#f85149",
  tokens: {
    keyword: { color: "#ff7b72" },
    string: { color: "#a5d6ff" },
    number: { color: "#79c0ff" },
    function: { color: "#d2a8ff" },
    builtin: { color: "#79c0ff" },
    type: { color: "#ffa657" },
    constant: { color: "#79c0ff" },
    comment: { color: "#8b949e", italic: true },
    operator: { color: "#ff7b72" },
    punctuation: { color: "#e6edf3" },
    variable: { color: "#e6edf3" },
    plain: { color: "#e6edf3" },
  },
};

export const ONE_DARK: EditorTheme = {
  id: "one-dark",
  label: "One Dark",
  background: "#282c34",
  gutterBackground: "#21252b",
  foreground: "#abb2bf",
  lineNumber: "#636d83",
  activeLine: "#2c313a66",
  selection: "#3e4451aa",
  caret: "#528bff",
  error: "#e06c75",
  tokens: {
    keyword: { color: "#c678dd" },
    string: { color: "#98c379" },
    number: { color: "#d19a66" },
    function: { color: "#61afef" },
    builtin: { color: "#56b6c2" },
    type: { color: "#e5c07b" },
    constant: { color: "#d19a66" },
    comment: { color: "#5c6370", italic: true },
    operator: { color: "#56b6c2" },
    punctuation: { color: "#abb2bf" },
    variable: { color: "#abb2bf" },
    plain: { color: "#abb2bf" },
  },
};

export const SHADES_OF_PURPLE: EditorTheme = {
  id: "shades-of-purple",
  label: "Shades of Purple",
  background: "#2d2b55",
  gutterBackground: "#252347",
  foreground: "#ffffff",
  lineNumber: "#a599e9",
  activeLine: "#39367266",
  selection: "#744d97aa",
  caret: "#fad000",
  error: "#ff628c",
  tokens: {
    keyword: { color: "#ff9d00" },
    string: { color: "#a5ff90" },
    number: { color: "#fad000" },
    function: { color: "#71eaff" },
    builtin: { color: "#fad000" },
    type: { color: "#fad000" },
    constant: { color: "#ff628c" },
    comment: { color: "#b362ff", italic: true },
    operator: { color: "#ff9d00" },
    punctuation: { color: "#a599e9" },
    variable: { color: "#ffffff" },
    plain: { color: "#ffffff" },
  },
};

/** The theme set, in picker order; the first entry is the default. */
export const EDITOR_THEMES: readonly EditorTheme[] = [
  CATPPUCCIN_MOCHA,
  MONOKAI,
  GITHUB_DARK,
  ONE_DARK,
  SHADES_OF_PURPLE,
];

export const DEFAULT_EDITOR_THEME_ID = CATPPUCCIN_MOCHA.id;

export function editorThemeById(id: string): EditorTheme {
  return EDITOR_THEMES.find((theme) => theme.id === id) ?? CATPPUCCIN_MOCHA;
}
