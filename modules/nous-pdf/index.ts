import { requireOptionalNativeModule } from 'expo';

export interface RenderedPage {
  page: number;
  /** A PNG of the page in the app's cache (file://). */
  uri: string;
  /** The page's size in PDF points, the unit of a signature's placements. */
  width: number;
  height: number;
}

interface NousPdfModule {
  /** Android's PdfRenderer: the asked pages (from 1) of a local PDF as PNGs `widthPx` wide; pages past the end are left out. */
  renderPages(fileUri: string, pages: number[], widthPx: number): Promise<{ pageCount: number; pages: RenderedPage[] }>;
}

/** Null where there is no native module (the web preview): the pages show as blank sheets with their spots. */
export const NousPdf = requireOptionalNativeModule<NousPdfModule>('NousPdf');
