// Nous's character with the person (operator 30/11 nous_msg:84b23c2a): SpaceApp's Nous setting `characterMode` adds a tone block; Default adds none.
// No app imports: the self-check runs in Node.

export const CHARACTERS = ['default', 'friendly', 'professional', 'companion'] as const;
export type CharacterMode = (typeof CHARACTERS)[number];
/** The saved character; unset or a value this build does not know is Default, as SpaceApp reads it. */
export const characterOf = (settings: { characterMode?: string } | null | undefined): CharacterMode =>
  CHARACTERS.find((mode) => mode === settings?.characterMode) ?? 'default';
