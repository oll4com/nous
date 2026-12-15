import { Fragment, useEffect } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';

import { findAgentFileNames } from '@/lib/agent-files';
import { DEMO } from '@/lib/session';
import { useT } from '@/lib/i18n';
import { colors, radius, space } from '@/lib/theme';
import { useAgentFiles } from '@/ui/agent-files';
import { OpenLinkContext, useLinkOpener, useOpenLink } from '@/ui/open-link';

const mono = Platform.select({ android: 'monospace', ios: 'Menlo', default: 'monospace' });

function Code({ source }: { source: string }) {
  const { index, open } = useAgentFiles();
  const hits = findAgentFileNames(source, index);
  const file = hits.length === 1 ? hits[0]!.artifact : null;
  return <Text style={[styles.code, file && styles.file]} onPress={file ? () => open(file) : undefined} accessibilityRole={file ? 'link' : undefined}>{source}</Text>;
}

/** Inline: **bold**, `code` and [text](https://…); everything else is plain text. */
function Inline({ source }: { source: string }) {
  const openLink = useLinkOpener();
  const parts = source.split(/(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^)\s]+\))/g);
  return (
    <>
      {parts.map((part, index) => {
        if (part.startsWith('**') && part.endsWith('**') && part.length > 4) return <Text key={index} style={styles.bold}>{part.slice(2, -2)}</Text>;
        if (part.startsWith('`') && part.endsWith('`') && part.length > 2) return <Code key={index} source={part.slice(1, -1)} />;
        const link = /^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/.exec(part);
        if (link) return <Text key={index} style={styles.link} accessibilityRole="link" onPress={() => openLink(link[2]!)}>{link[1]}</Text>;
        return <Fragment key={index}><FileNames source={part} /></Fragment>;
      })}
    </>
  );
}

/** Agent Files names in plain text open the file's preview (dotted underline, like the web dock). */
export function FileNames({ source }: { source: string }) {
  const t = useT();
  const { index, open } = useAgentFiles();
  const hits = findAgentFileNames(source, index);
  if (!hits.length) return <>{source}</>;
  const parts: React.ReactNode[] = [];
  let at = 0;
  for (const hit of hits) {
    if (hit.start < at) continue;
    if (hit.start > at) parts.push(source.slice(at, hit.start));
    parts.push(<Text key={hit.start} style={styles.file} accessibilityRole="link" accessibilityHint={t('Opens the Agent Files preview')} onPress={() => open(hit.artifact)}>{hit.name}</Text>);
    at = hit.end;
  }
  if (at < source.length) parts.push(source.slice(at));
  return <>{parts}</>;
}

/** A small Markdown subset for Nous's answers: headings, lists, code blocks, tables as monospace, paragraphs. */
// Preview only (demo build, `?state=link`): the first link's confirm opens by itself, so the capture shows it.
let demoLink = DEMO && /[?&]state=link\b/.test(globalThis.location?.search ?? '');

export function Markdown({ content }: { content: string }) {
  const link = useOpenLink();
  useEffect(() => {
    const first = demoLink ? /\]\((https?:\/\/[^)\s]+)\)/.exec(content)?.[1] : undefined;
    if (first) { demoLink = false; void link.open(first); }
  }, []);
  const blocks: React.ReactNode[] = [];
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  let paragraph: string[] = [];
  // An ordered list counts from its first number, as Markdown renders it ("1." on every line still reads 1, 2, 3); blank lines stay in it.
  let ordered: number | null = null;
  const flush = () => {
    if (paragraph.length) blocks.push(<Text key={blocks.length} style={styles.p}><Inline source={paragraph.join(' ')} /></Text>);
    paragraph = [];
  };
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!;
    if (line.trimStart().startsWith('```')) {
      flush();
      const code: string[] = [];
      ordered = null;
      while (++i < lines.length && !lines[i]!.trimStart().startsWith('```')) code.push(lines[i]!);
      blocks.push(<Text key={blocks.length} style={styles.pre} selectable>{code.join('\n')}</Text>);
      continue;
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    const item = /^\s*([-*+]|\d+[.)])\s+(.*)$/.exec(line);
    if (heading) { flush(); ordered = null; blocks.push(<Text key={blocks.length} style={styles.h}><Inline source={heading[2]!} /></Text>); }
    else if (item) {
      flush();
      const number = /^\d+/.exec(item[1]!)?.[0];
      ordered = number === undefined ? null : ordered === null ? Number(number) : ordered + 1;
      const bullet = ordered === null ? '•' : `${ordered}${item[1]!.slice(-1)}`;
      blocks.push(<View key={blocks.length} style={styles.li}><Text style={styles.p}>{bullet}</Text><Text style={[styles.p, styles.liText]}><Inline source={item[2]!} /></Text></View>);
    } else if (line.trimStart().startsWith('|')) { flush(); ordered = null; blocks.push(<Text key={blocks.length} style={styles.table}>{line.trim()}</Text>); }
    else if (!line.trim()) flush();
    else { ordered = null; paragraph.push(line.trim()); }
  }
  flush();
  return <OpenLinkContext.Provider value={(url) => void link.open(url)}><View style={styles.root}>{blocks}</View>{link.dialog}</OpenLinkContext.Provider>;
}

const styles = StyleSheet.create({
  root: { gap: space.sm },
  p: { color: colors.text, fontSize: 15, lineHeight: 21 },
  h: { color: colors.text, fontSize: 16, lineHeight: 22, fontWeight: '700' },
  bold: { fontWeight: '700' },
  code: { fontFamily: mono, fontSize: 13, color: colors.accent },
  link: { color: colors.accent, textDecorationLine: 'underline' },
  file: { color: colors.accent, textDecorationLine: 'underline', textDecorationStyle: 'dotted' },
  li: { flexDirection: 'row', gap: space.sm, paddingLeft: space.xs },
  liText: { flex: 1 },
  pre: { fontFamily: mono, fontSize: 12, lineHeight: 17, color: colors.text, backgroundColor: colors.bg, padding: space.md, borderRadius: radius.sm },
  table: { fontFamily: mono, fontSize: 12, color: colors.text },
});
