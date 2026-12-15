// Nous's autonomy level (SpaceApp plan clipboard:lIJvTm_bz0ck step Ε13, operator 1/12 option A): what Nous does by itself in turns the person
// did not start. Lowering is one tap; raising needs the decide signature (SpaceApp autonomySignature). No app imports: the self-check runs in Node.

export const AUTONOMY_LEVELS = ['observe', 'propose', 'small', 'category'] as const;
export type AutonomyLevel = (typeof AUTONOMY_LEVELS)[number];
/** The saved level; unset or a value this build does not know is "small" (Nous as before), as SpaceApp reads it. */
export const autonomyOf = (settings: { autonomy?: string } | null | undefined): AutonomyLevel =>
  AUTONOMY_LEVELS.find((level) => level === settings?.autonomy) ?? 'small';
/** A move up widens what Nous does without asking, so SpaceApp wants the phone's signature for it. */
export const autonomyRaises = (from: AutonomyLevel, to: AutonomyLevel) => AUTONOMY_LEVELS.indexOf(to) > AUTONOMY_LEVELS.indexOf(from);
