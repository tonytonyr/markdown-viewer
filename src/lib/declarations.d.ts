// Ambient declarations for packages that ship no TypeScript types.
declare module "markdown-it-task-lists" {
  import type MarkdownIt from "markdown-it";
  const plugin: MarkdownIt.PluginSimple;
  export default plugin;
}

declare module "markdown-it-texmath" {
  import type MarkdownIt from "markdown-it";
  interface TexmathOptions {
    engine?: unknown;
    delimiters?: string;
    katexOptions?: Record<string, unknown>;
  }
  const plugin: MarkdownIt.PluginSimple & {
    (md: MarkdownIt, options?: TexmathOptions): void;
  };
  export default plugin;
}