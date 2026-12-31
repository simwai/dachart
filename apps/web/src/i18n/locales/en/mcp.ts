// en messages for the mcp area. Keys are camelCase; the parity test
// (tests/i18n.test.ts) requires both locales to carry identical keys.
export default {
  ariaLabel: "MCP access",
  title: "MCP access",
  subtitle: "Setup guide and API tokens for the DaChart MCP server",
  closeTooltip: "Close MCP access",
  guide: {
    intro: {
      ariaLabel: "What the MCP connection is",
      title: "Connect an AI assistant to DaChart",
      body: "MCP is a standard way to connect an AI assistant -- for example Claude -- to apps like DaChart. Once it is set up, you can ask the assistant in plain words to work in your DaChart workspace: open a chart, build a layout, add one of your indicators, or look up results you stored. The assistant only acts when you ask it to, in your AI app.",
    },
    needs: {
      ariaLabel: "What you need for the connection",
      title: "What you need",
      account:
        "A free DaChart account and a token. The token is created on this page and works like a key for your workspace.",
      program:
        "The DaChart MCP program on your computer. It is a small program of its own, separate from the DaChart app, and runs on Node.js, a free tool.",
      client: "An AI app that supports MCP, for example Claude Desktop, Claude Code or Cursor.",
    },
    setup: {
      ariaLabel: "Setup steps",
      title: "Set it up, step by step",
      step1Title: "1. Create your token",
      step1Body:
        "In the token box below, enter a name (for example “My laptop”) and create the token. Copy it right away: it is shown only once.",
      step2Title: "2. Install Node.js",
      step2Body:
        "If Node.js 18 or newer is not on your computer yet, install it for free from nodejs.org. The MCP program needs it to run.",
      step3Title: "3. Get the MCP program",
      step3Body:
        "The program is its own part of the DaChart project, separate from the app: its source is the folder named mcp in the project repository, next to the app code. Download the project from github.com/simwai/dachart (or use the copy you already have), open a terminal in its mcp folder, and run these commands once:",
      step3After:
        "After the build, the program is the file dist/index.js inside that folder -- the next step points to it.",
      step4Title: "4. Paste the connection block into your AI app",
      step4Body:
        "Copy the block below. Replace PASTE-YOUR-TOKEN-HERE with your token from step 1, and /path/to/dachart with the project folder from step 3.",
      claudeDesktop:
        "Claude Desktop: open Settings, then Developer, then Edit Config. Paste the block into the file that opens, save it, and restart Claude Desktop.",
      claudeCode: "Claude Code: save the block in a file named .mcp.json in your project folder.",
      cursor:
        "Cursor: open Settings, then MCP, then “Add new global MCP server”, and paste the block.",
      other:
        "Other AI apps: look for “MCP servers” in the settings -- most of them use this same block.",
      webBaseNote:
        "The two screenshot tools need one more entry among the env values: DACHART_WEB_BASE, set to the address where you open DaChart in the browser (local install: http://localhost:5173).",
      copyFailed: "Copying failed -- select the block text and copy it manually.",
      step5Title: "5. Restart the AI app and try it",
      step5Body:
        "Restart the AI app so it loads the connection, then ask one of the examples below. If the assistant says it has no DaChart tools, the block usually sits in the wrong file, or the token is missing.",
    },
    examples: {
      ariaLabel: "Example requests for the assistant",
      title: "Things you can ask",
      intro: "Type requests like these into your AI app:",
      openChart: "“Open the BTCUSDT chart on the 4-hour timeframe.”",
      createLayout: "“Create a layout with BTCUSDT and ETHUSDT side by side.”",
      watchlist: "“Add SOLUSDT to my watchlist.”",
      results: "“Show me the backtest results I have stored in DaChart.”",
    },
    scope: {
      ariaLabel: "What the connection can and cannot do",
      title: "What the connection can and cannot do",
      canTitle: "In your workspace, it can:",
      canLayouts: "Open charts and create or change layouts, including their indicators",
      canScripts: "Save scripts to your library, and delete them again",
      canDrawings: "Add drawings and watchlist entries",
      canResults: "Store and read backtest and forward results, and save chart screenshots",
      cannotTitle: "It cannot:",
      cannotDelete: "Delete layouts or results -- deleting stays in the app, with you",
      cannotTrade: "Trade or place orders -- DaChart has no trading tools",
      cannotAccounts:
        "Reach other accounts, or create and revoke tokens -- tokens are managed only on this page",
      tokenNote:
        "Treat your token like a password: anyone who has it can work in your workspace. If that ever worries you, revoke it in the token box and create a new one. DaChart stores only a hash of each token, never the token itself.",
    },
  },
  guest: {
    ariaLabel: "MCP access needs an account",
    title: "API tokens need a free account",
    body: "A token acts on an account's workspace from outside the browser, so there has to be an account for it to belong to. Your charts, layouts and scripts keep working here without one.",
    createAccount: "Create free account",
    logIn: "Log in",
  },
  tokens: {
    ariaLabel: "MCP access tokens",
    title: "API tokens",
    description:
      "A token gives an MCP client full access to DaChart through the MCP server: pushing results and plots, saving scripts, managing layouts and indicators, adding drawings and watchlist entries, and opening charts. The token is shown once, at creation; only its hash is stored.",
    copyNow: "Copy this token now -- it is not stored:",
    copy: "Copy",
    copied: "Copied",
    dismiss: "Dismiss",
    copyFailed: "Copying failed -- select the token text above and copy it manually.",
    nameLabel: "Token name",
    namePlaceholder: "e.g. Research VM",
    create: "Create token",
    created: "created {date}",
    lastUsed: "last used {date}",
    revoked: "revoked",
    revokeTooltip: "Revoke token",
  },
}
