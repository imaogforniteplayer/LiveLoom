declare module 'react' {
  export type ReactNode = any;
  export type CSSProperties = Record<string, string | number | undefined>;
  export interface SVGAttributes<T> {
    className?: string;
    [key: string]: any;
  }
  export function createElement(type: any, props?: any, ...children: any[]): any;
  export function useState<T>(initial: T | (() => T)): [T, (value: T | ((previous: T) => T)) => void];
  export function useEffect(effect: () => void | (() => void), deps?: unknown[]): void;
  export function useMemo<T>(factory: () => T, deps: unknown[]): T;
  export function useRef<T>(initial: T): { current: T };
  export function useSyncExternalStore<T>(
    subscribe: (listener: () => void) => () => void,
    snapshot: () => T,
  ): T;
}
declare module 'react/jsx-runtime' {
  export const jsx: any, jsxs: any, Fragment: any;
  export namespace JSX {
    type Element = any;
    interface ElementChildrenAttribute {
      children: {};
    }
    interface IntrinsicAttributes {
      key?: string | number | null;
    }
    interface Props {
      onClick?: (e: any) => void;
      onChange?: (e: any) => void;
      onSubmit?: (e: any) => void;
      onKeyDown?: (e: any) => void;
      onPointerDown?: (e: any) => void;
      onPointerMove?: (e: any) => void;
      onPointerUp?: (e: any) => void;
      onPointerCancel?: (e: any) => void;
      ref?: any;
      [key: string]: any;
    }
    interface IntrinsicElements {
      [name: string]: Props;
    }
  }
}
declare module 'react-dom/client' {
  export function createRoot(element: Element): { render(node: unknown): void };
}
