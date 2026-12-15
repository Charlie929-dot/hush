import type { CSSProperties } from 'react';

export function reveal(i: number, extra: CSSProperties = {}): CSSProperties {
  return { ...extra, ['--i' as string]: i } as CSSProperties;
}

export function cssVars(vars: Record<string, string | number>): CSSProperties {
  return vars as CSSProperties;
}
