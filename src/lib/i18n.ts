// The app's own words in the operator's chosen language (SpaceApp's Settings > Language, `uiLanguage`; plan clipboard:32etNsBgtbI- step 3):
// `const t = useT(); t('Details')`. Greek from the app's table first, then SpaceApp's (the same Greek as its dock); English default and
// fallback, and any text neither table has stays as written. `{name}` slots take vars: t('Away since {time}', { time }).
import { useCallback } from 'react';

import { useNous } from './nous-store';
import type { UiLanguage } from './ui-language';
import { APP_EL } from './ui-text-app-el';
import { APP_TH } from './ui-text-app-th';
import { SPACE_EL } from './ui-text-space-el';

export type Translate = (text: string, vars?: Record<string, string | number>) => string;

export const uiText = (language: UiLanguage, text: string, vars?: Record<string, string | number>): string => {
  const base = language === 'el' ? APP_EL[text] ?? SPACE_EL[text] ?? text : language === 'th' ? APP_TH[text] ?? text : text;
  return vars ? base.replace(/\{(\w+)\}/g, (slot, key: string) => (key in vars ? String(vars[key]) : slot)) : base;
};

export function useT(): Translate {
  const { uiLanguage } = useNous();
  return useCallback((text, vars) => uiText(uiLanguage, text, vars), [uiLanguage]);
}

/** Greek capitals carry no tonos: text shown with textTransform 'uppercase' goes through caps() (Latin accents stay). */
export const caps = (text: string): string => text.normalize('NFD').replace(/([\u0370-\u03ff])\u0301/g, '$1').normalize('NFC');
