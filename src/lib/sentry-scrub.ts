// Sentry's beforeSend / beforeBreadcrumb (plan clipboard:vK0t_Fa5yrBR step 6), an allowlist like Space's server policy
// (packages/contracts/src/sentry.ts): what crashed where, on which phone model and app version. Every free text (messages, prompts,
// mail, tokens, URLs), the user, the request, extras, tags and attachments go. modules/nous-sentry's Kotlin does the same for what
// Android's SDK captures itself. No React Native import, so sentry-scrub.check.ts runs it in Node.

type Fields = Record<string, unknown>;
const fields = (value: unknown): Fields => (value !== null && typeof value === 'object' ? value as Fields : {});
const text = (value: unknown, pattern: RegExp): string | undefined => (typeof value === 'string' && pattern.test(value) ? value : undefined);
const finite = (value: unknown): number | undefined => (typeof value === 'number' && Number.isFinite(value) ? value : undefined);
const flag = (value: unknown): boolean | undefined => (typeof value === 'boolean' ? value : undefined);
/** Leaves out the undefined keys, and the whole object when nothing is left. */
const only = (object: Fields): Fields | undefined => {
  const kept = Object.fromEntries(Object.entries(object).filter(([, value]) => value !== undefined));
  return Object.keys(kept).length ? kept : undefined;
};

/** A JS standard error or a Java/Kotlin class name. */
const className = /^[A-Za-z0-9_.$]+$/;
const bundleFile = /^app:\/\/\/[\w.-]+\.bundle$/;
const functionName = /^[\w.$<>?@:[\]-]{1,200}$/;
const id = /^[a-f0-9-]{32,40}$/i;

export const SENTRY_SERVICE = 'nous-android';

function frame(raw: unknown): Fields {
  const from = fields(raw);
  return only({
    filename: text(from.filename, bundleFile) ?? text(from.filename, className),
    module: text(from.module, className),
    function: text(from.function, functionName),
    lineno: finite(from.lineno),
    colno: finite(from.colno),
    in_app: flag(from.in_app),
    instruction_addr: text(from.instruction_addr, /^0x[0-9a-f]{1,16}$/i),
  }) ?? {};
}

function exception(raw: unknown): Fields {
  const from = fields(raw);
  const frames = fields(from.stacktrace).frames;
  const mechanism = fields(from.mechanism);
  return only({
    type: text(from.type, className) ?? 'Error',
    value: '[Filtered]',
    module: text(from.module, className),
    thread_id: finite(from.thread_id),
    mechanism: only({ type: text(mechanism.type, className), handled: flag(mechanism.handled) }),
    stacktrace: Array.isArray(frames) ? { frames: frames.map(frame) } : undefined,
  }) ?? {};
}

export function scrubSentryEvent<T extends object>(event: T): T {
  const from = fields(event);
  const contexts = fields(from.contexts);
  const os = fields(contexts.os);
  const device = fields(contexts.device);
  const app = fields(contexts.app);
  const sdk = fields(from.sdk);
  const values = fields(from.exception).values;
  const images = fields(from.debug_meta).images;
  return (only({
    event_id: text(from.event_id, /^[a-f0-9]{32}$/i),
    timestamp: finite(from.timestamp),
    level: text(from.level, /^(fatal|error|warning|info|debug)$/),
    platform: text(from.platform, /^[a-z]+$/),
    release: text(from.release, /^[\w.@+-]{1,200}$/),
    environment: text(from.environment, /^(dev|stable)$/),
    dist: text(from.dist, /^\d{1,9}$/),
    // infer_ip never: Sentry does not take the phone's IP from the connection.
    sdk: { ...only({ name: text(sdk.name, /^[\w.-]+$/), version: text(sdk.version, /^[\w.+-]+$/) }), settings: { infer_ip: 'never' } },
    tags: { service: SENTRY_SERVICE },
    contexts: only({
      os: only({ name: text(os.name, /^[\w .-]{1,40}$/), version: text(os.version, /^[\w.-]{1,40}$/) }),
      device: only({
        model: text(device.model, /^[\w ().,+-]{1,60}$/), family: text(device.family, /^[\w ().,+-]{1,60}$/),
        arch: text(device.arch, className), archs: Array.isArray(device.archs) ? device.archs.filter((arch) => text(arch, className)) : undefined,
      }),
      app: only({ app_version: text(app.app_version, /^[\w.+-]{1,40}$/), app_build: text(app.app_build, /^[\w.+-]{1,40}$/) }),
    }),
    exception: Array.isArray(values) ? { values: values.map(exception) } : undefined,
    breadcrumbs: Array.isArray(from.breadcrumbs) ? from.breadcrumbs.map((crumb) => scrubSentryBreadcrumb(fields(crumb))).filter(Boolean) : undefined,
    // The images map the stack to the uploaded source maps and R8 mapping (symbols); they carry no app data.
    debug_meta: Array.isArray(images) ? { images: images.flatMap((raw) => {
      const image = fields(raw);
      const kept = only({ type: text(image.type, /^[a-z]+$/), debug_id: text(image.debug_id, id), uuid: text(image.uuid, id), code_file: text(image.code_file, bundleFile) });
      return kept?.type && (kept.debug_id || kept.uuid) ? [kept] : [];
    }) } : undefined,
  }) ?? {}) as T;
}

/** Only a navigation breadcrumb, without its data (the route may name a pane or a file). */
export function scrubSentryBreadcrumb<T extends object>(breadcrumb: T): T | null {
  const from = fields(breadcrumb);
  return from.category === 'navigation' ? { category: 'navigation', ...(finite(from.timestamp) ? { timestamp: from.timestamp } : {}) } as T : null;
}
