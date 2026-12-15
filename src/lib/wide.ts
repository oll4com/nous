import { useWindowDimensions } from 'react-native';

/** Tablet layout (operator 9/11 14:10 BKK, Galaxy Tab S10 FE+): a window this wide gets the side rail and a readable column; phones keep their view. */
export const WIDE = 600;
/** The side rail's width with the tabs' names. */
export const RAIL = 232;
export const READABLE = 840;

export const useWide = () => useWindowDimensions().width >= WIDE;
/** Side padding that keeps a column of `width` readable: 0 on every phone. */
export const readableInset = (width: number) => Math.max(0, Math.round((width - READABLE) / 2));
