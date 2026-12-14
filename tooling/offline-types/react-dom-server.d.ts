declare module 'react-dom/server' {
  export function renderToString(node: unknown): string;
  export function renderToStaticMarkup(node: unknown): string;
}
