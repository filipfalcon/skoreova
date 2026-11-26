declare module 'virtual:skoreova/document-assets' {
  /**
   * The consent bootstrap, src/analytics/start.ts bundled into one classic script.
   *
   * It runs as a blocking inline script before the tag initializes and without waiting on the app
   * bundle, and it reads the banner markup, so the document places it after the banner. Empty under
   * the test runner, which never runs it.
   */
  export const consentScript: string;

  /**
   * The emitted stylesheets whose contents the document inlines, by the URL the build links them
   * under.
   *
   * A linked stylesheet is the page's only render-blocking request, a full round trip after the
   * HTML. Empty outside a production build.
   */
  export const inlineStylesheets: Readonly<Record<string, string>>;

  /**
   * The source stylesheets the development document links, which the development server's assets
   * leave out.
   */
  export const developmentStylesheets: ReadonlyArray<string>;

  /**
   * The URL of the hero photo, which markup the app renders requests, so the preload scanner never
   * sees it in the HTML.
   */
  export const heroImage: string | undefined;

  /**
   * The URLs of the fonts every line of the page needs, as the stylesheet's own `@font-face` rules
   * request them, so a preload satisfies the stylesheet's request instead of duplicating it.
   */
  export const fonts: ReadonlyArray<string>;
}
