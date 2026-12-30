/// <reference types="vite/client" />

// Vite resolves an imported asset to its served URL at build time;
// this declaration covers the asset kinds the web app imports.
declare module "*.svg" {
  const url: string
  export default url
}

// Raw text imports carry the documentation sources (docs/*.md) into
// the bundle so the in-app page renders the repository files verbatim.
declare module "*?raw" {
  const content: string
  export default content
}
