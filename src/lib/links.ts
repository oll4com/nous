// A link in Nous's answers or a request may say one thing and point elsewhere (MASVS-PLATFORM-3): only http(s) opens, and only after
// the whole address and its real host were shown. Pure, so `node` checks it (links.check.ts).

/** The address and its host when `raw` may open (http or https with a host; the host is what follows any `user@`); else null. */
export function linkTarget(raw: string): { url: string; host: string } | null {
  const url = raw.trim();
  const match = /^https?:\/\/(?:[^/?#\s@]*@)?(\[[0-9a-f:.]+\]|[^/?#\s:@]+)(?::\d+)?(?:[/?#][^\s]*)?$/i.exec(url);
  return match ? { url, host: match[1]!.toLowerCase() } : null;
}

/** Where an opened app link goes. The sign-in redirect belongs to openAuthSessionAsync: null keeps the router where it is, so the
 * one-time code never becomes a route or its params. The old surfaces live in Inbox now, and their <Redirect> screens do not fire
 * again in a running app (nous_msg:9019890f), so their links go to /inbox. */
export function systemPath(path: string): string | null {
  return path.includes('oauth2redirect') ? null : path.replace(/^((?:[\w.+-]+:\/\/)?\/?)(needs|done|updates|requests|decisions)(?=[/?#]|$)/, '$1inbox');
}
