import { systemPath } from '@/lib/links';

export function redirectSystemPath({ path }: { path: string; initial: boolean }): string | null {
  return systemPath(path);
}
