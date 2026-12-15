// shortcut: these mirror SpaceApp's packages/contracts/src/capabilities.ts, which reaches vendor/space-contracts only after a promote to stable;
// import its schemas from '@space/contracts/capabilities' once scripts/sync-contracts.mjs has it.
export const CARD_KINDS = ['result', 'progress', 'decision', 'live', 'form', 'list'] as const;
export type CardKind = (typeof CARD_KINDS)[number];
export const CAPABILITY_APPROVALS = ['none', 'act', 'decide'] as const;
export type CapabilityApproval = (typeof CAPABILITY_APPROVALS)[number];

/** One box tool as GET /api/nous/capabilities lists it (plan clipboard:lIJvTm_bz0ck step Β1). */
export interface Capability { tool: string; description: string; card: CardKind; approval: CapabilityApproval }

const isKind = (value: unknown): value is CardKind => (CARD_KINDS as readonly unknown[]).includes(value);
const isApproval = (value: unknown): value is CapabilityApproval => (CAPABILITY_APPROVALS as readonly unknown[]).includes(value);

/** The box's list, item by item: an item this app version cannot read is left out, never the whole list (a newer box adds kinds). */
export function parseCapabilities(body: unknown): Capability[] {
  const items = (body as { capabilities?: unknown } | null)?.capabilities;
  if (!Array.isArray(items)) return [];
  return items.flatMap((item) => {
    const { tool, description, card, approval } = (item ?? {}) as Record<string, unknown>;
    return typeof tool === 'string' && tool && isKind(card) && isApproval(approval)
      ? [{ tool, description: typeof description === 'string' ? description : '', card, approval }] : [];
  });
}

/** One card on a turn's ANSWER (`meta.cards`, plan clipboard:lIJvTm_bz0ck step Β2): what a box tool did, drawn by its kind's generic card. */
/** `paneId`: a live card's pane, whose page the phone opens (Β4); `skill`: the skill space_skill_save kept (Δ6). */
/** `preview`: a look at a live browser page; the app asks whether to open its live preview (live box 4/12, nous_msg:26ca27e6). */
export interface AnswerCard { kind: CardKind; tool: string; title: string; paneId?: string; preview?: boolean; skill?: string }

/** The answer's cards, item by item; a kind this app version does not know yet shows as a result card. */
export function answerCards(meta: Record<string, unknown> | null | undefined): AnswerCard[] {
  const items = meta?.cards;
  if (!Array.isArray(items)) return [];
  return items.flatMap((item) => {
    const { kind, tool, title, paneId, preview, skill } = (item ?? {}) as Record<string, unknown>;
    if (typeof tool !== 'string' || !tool || typeof title !== 'string' || !title.trim()) return [];
    return [{ kind: isKind(kind) ? kind : 'result', tool, title, ...(kind === 'live' && typeof paneId === 'string' && paneId ? { paneId, ...(preview === true ? { preview } : {}) } : {}),
      ...(tool === 'space_skill_save' && typeof skill === 'string' && /^[a-z0-9][a-z0-9-]*$/.test(skill) ? { skill } : {}) }];
  });
}
