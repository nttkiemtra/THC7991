declare module "scratchblocks" {
  export interface ParseOptions {
    languages?: string[];
    inline?: boolean;
  }

  export interface RenderOptions {
    style?: "scratch2" | "scratch3" | "scratch3-high-contrast";
    scale?: number;
    inline?: boolean;
  }

  export interface ScratchDocument {
    scripts: any[];
    stringify(): string;
  }

  export interface ScratchView {
    width: number;
    height: number;
    scale: number;
    el: SVGSVGElement | null;
    render(): SVGSVGElement;
    exportSVGString(): string;
    exportSVG(): string;
  }

  export interface ScratchblocksAPI {
    allLanguages: Record<string, any>;
    loadLanguages(languages: Record<string, any>): void;
    parse(code: string, options?: ParseOptions): ScratchDocument;
    render(doc: ScratchDocument, options?: RenderOptions): SVGSVGElement;
    newView(doc: ScratchDocument, options?: RenderOptions): ScratchView;
    appendStyles(): void;
    stringify(doc: ScratchDocument): string;
  }

  const scratchblocks: ScratchblocksAPI;
  export default scratchblocks;
}

declare module "scratchblocks/locales/vi.json" {
  const viLocale: {
    commands: Record<string, string>;
    dropdowns?: Record<string, string>;
    ignorelt?: string[];
    soundEffects?: string[];
    microbitWhen?: string[];
    osis?: string[];
    definePrefix?: string[];
    defineSuffix?: string[];
    palette?: Record<string, string>;
    math?: string[];
    aliases?: Record<string, string>;
    name?: string;
    percentTranslated?: number;
  };
  export default viLocale;
}

declare module "scratchblocks/scratch3/style.css.js" {
  const cssContent: string;
  export default cssContent;
}
