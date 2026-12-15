import type { Artifact } from './nous-types';

// The web's AgentFileLinks.tsx: a name ends in an extension; names are keyed by their last token so a name with spaces is found from its end.
const NAME_TOKEN = /[\p{L}\p{N}_.-]*[\p{L}\p{N}_-]\.[\p{L}\p{N}]{1,10}(?![\p{L}\p{N}_-])/gu;
const NAME_CHAR = /[\p{L}\p{N}_.-]/u;

export type AgentFileIndex = ReadonlyMap<string, ReadonlyArray<{ name: string; artifact: Artifact }>>;

export function agentFileName(artifact: Artifact): string | null {
  for (const key of ['originalFilename', 'storedFilename']) {
    const value = artifact.metadata[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return null;
}

/** The newest file wins a repeated name. */
export function indexAgentFiles(artifacts: readonly Artifact[]): AgentFileIndex {
  const index = new Map<string, Array<{ name: string; artifact: Artifact }>>();
  const seen = new Set<string>();
  for (const artifact of [...artifacts].sort((left, right) => right.createdAt.localeCompare(left.createdAt))) {
    const name = artifact.deletedAt ? null : agentFileName(artifact);
    if (!name || seen.has(name)) continue;
    const last = [...name.matchAll(NAME_TOKEN)].at(-1);
    if (!last || last.index + last[0].length !== name.length) continue;
    seen.add(name);
    const names = index.get(last[0]) ?? [];
    names.push({ name, artifact });
    names.sort((left, right) => right.name.length - left.name.length);
    index.set(last[0], names);
  }
  return index;
}

export function findAgentFileNames(text: string, index: AgentFileIndex) {
  const found: Array<{ start: number; end: number; name: string; artifact: Artifact }> = [];
  if (!index.size) return found;
  for (const token of text.matchAll(NAME_TOKEN)) {
    const end = token.index + token[0].length;
    const hit = index.get(token[0])?.find(({ name }) => {
      const start = end - name.length;
      return start >= 0 && text.startsWith(name, start) && !NAME_CHAR.test(text[start - 1] ?? '');
    });
    if (hit) found.push({ start: end - hit.name.length, end, ...hit });
  }
  return found;
}

/** The type a file is saved to Downloads with. The server calls any unknown text type text/plain; Android would then save
 *  "x.conf" as "x.conf.txt", while application/octet-stream keeps the name and Android takes the type from the extension. */
export const downloadsMime = (name: string, mime: string) => (mime === 'text/plain' && !/\.txt$/i.test(name) ? 'application/octet-stream' : mime);
