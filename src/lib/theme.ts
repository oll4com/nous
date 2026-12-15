// SpaceApp's dark dock palette (apps/web/src/features/dock-kit/dock-kit.css).
export const colors = {
  bg: '#0f1112',
  surface: '#141617',
  raised: '#1b1d1f',
  soft: '#202325',
  border: '#343638',
  text: '#f4efe5',
  muted: '#a2a7ad',
  accent: '#61d2c3',
  accentSoft: 'rgba(97, 210, 195, 0.14)',
  danger: '#ff7a8c',
  warning: '#efc56c',
  success: '#65d8a3',
} as const;

/** One colour per kind of Inbox card (plan clipboard:aE7U1J_gU9OV, mockups 01-phone.png): where the work is, done, an alert. */
export const kindColors = { off: '#E0AF68', ask: '#82AAFF', review: '#BB9AF7', pane: '#FF9E64', done: '#73DACA', alert: '#F7768E' } as const;

/** A Θέμα's four states (spec v2 §4, mockup 04): waits for you, new, in progress, closed. */
export const stateColors = { you: colors.warning, new: '#82AAFF', working: colors.success, closed: '#5c6166' } as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 } as const;
export const radius = { sm: 8, md: 12, lg: 16 } as const;
