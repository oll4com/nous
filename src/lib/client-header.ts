// X-Space-Client (~/agent-workspace/active/20261031-nous-client-context/patch-notes.md), the pure part so client-header.check.ts runs it
// in Node: `app=<APP>; v=<version>; os=ANDROID; form=<PHONE|TABLET>; view=<screen>; vp=<W>x<H>; tz=<IANA zone>`, values [A-Za-z0-9._:/+-]{1,40}.
const clean = (value: string | undefined, keep: RegExp) => value?.replace(keep, '').slice(0, 40) || undefined;

export function formatClientHeader(input: { app: string; version: string; width: number; height: number; view?: string; timeZone?: string }): string {
  const pairs: Array<[string, string | undefined]> = [
    ['app', input.app], ['v', clean(input.version, /[^A-Za-z0-9._-]/g)], ['os', 'ANDROID'],
    ['form', Math.min(input.width, input.height) < 600 ? 'PHONE' : 'TABLET'], ['view', clean(input.view, /[^A-Za-z0-9._:/-]/g)],
    ['vp', `${Math.round(input.width)}x${Math.round(input.height)}`],
    // The phone's zone with each message, so Nous reads its local time (operator 1/12: «Καλησπέρα» at 00:00 Bangkok).
    ['tz', clean(input.timeZone, /[^A-Za-z0-9_+/-]/g)],
  ];
  return pairs.filter(([, value]) => value).map(([key, value]) => `${key}=${value}`).join('; ').slice(0, 300);
}
