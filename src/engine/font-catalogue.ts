// The OFL fonts served from design.hubnx.com/fonts/ (public/fonts/), from google/fonts at commit
// 5026800714d07231937d92eb4cceabf06e05d74e. The families are docs/templates.md › The fonts. Made by hand from the
// folder: a family added there is added here.

/** A variable font's weights run from the first to the last its file draws; asked for more, the engine fakes it. */
export type FontFace = { file: string; weight: number | readonly [number, number]; italic: boolean }

export const fontCatalogue: Readonly<Record<string, readonly FontFace[]>> = {
  // The engine bundles a Caveat, but in the browser it didn't reach text set in Caveat (Gate 0, 2026-11-29); this does.
  Caveat: [
    { file: 'caveat/Caveat[wght].ttf', weight: [400, 700], italic: false },
  ],
  'Bebas Neue': [
    { file: 'bebasneue/BebasNeue-Regular.ttf', weight: 400, italic: false },
  ],
  'DM Sans': [
    { file: 'dmsans/DMSans-Italic[opsz,wght].ttf', weight: [100, 1000], italic: true },
    { file: 'dmsans/DMSans[opsz,wght].ttf', weight: [100, 1000], italic: false },
  ],
  'Lora': [
    { file: 'lora/Lora-Italic[wght].ttf', weight: [400, 700], italic: true },
    { file: 'lora/Lora[wght].ttf', weight: [400, 700], italic: false },
  ],
  'Montserrat': [
    { file: 'montserrat/Montserrat-Italic[wght].ttf', weight: [100, 900], italic: true },
    { file: 'montserrat/Montserrat[wght].ttf', weight: [100, 900], italic: false },
  ],
  'Playfair Display': [
    { file: 'playfairdisplay/PlayfairDisplay-Italic[wght].ttf', weight: [400, 900], italic: true },
    { file: 'playfairdisplay/PlayfairDisplay[wght].ttf', weight: [400, 900], italic: false },
  ],
  'Poppins': [
    { file: 'poppins/Poppins-Black.ttf', weight: 900, italic: false },
    { file: 'poppins/Poppins-BlackItalic.ttf', weight: 900, italic: true },
    { file: 'poppins/Poppins-Bold.ttf', weight: 700, italic: false },
    { file: 'poppins/Poppins-BoldItalic.ttf', weight: 700, italic: true },
    { file: 'poppins/Poppins-ExtraBold.ttf', weight: 800, italic: false },
    { file: 'poppins/Poppins-ExtraBoldItalic.ttf', weight: 800, italic: true },
    { file: 'poppins/Poppins-ExtraLight.ttf', weight: 200, italic: false },
    { file: 'poppins/Poppins-ExtraLightItalic.ttf', weight: 200, italic: true },
    { file: 'poppins/Poppins-Italic.ttf', weight: 400, italic: true },
    { file: 'poppins/Poppins-Light.ttf', weight: 300, italic: false },
    { file: 'poppins/Poppins-LightItalic.ttf', weight: 300, italic: true },
    { file: 'poppins/Poppins-Medium.ttf', weight: 500, italic: false },
    { file: 'poppins/Poppins-MediumItalic.ttf', weight: 500, italic: true },
    { file: 'poppins/Poppins-Regular.ttf', weight: 400, italic: false },
    { file: 'poppins/Poppins-SemiBold.ttf', weight: 600, italic: false },
    { file: 'poppins/Poppins-SemiBoldItalic.ttf', weight: 600, italic: true },
    { file: 'poppins/Poppins-Thin.ttf', weight: 100, italic: false },
    { file: 'poppins/Poppins-ThinItalic.ttf', weight: 100, italic: true },
  ],
  'Space Grotesk': [
    { file: 'spacegrotesk/SpaceGrotesk[wght].ttf', weight: [300, 700], italic: false },
  ],
  'Titillium Web': [
    { file: 'titilliumweb/TitilliumWeb-Black.ttf', weight: 900, italic: false },
    { file: 'titilliumweb/TitilliumWeb-Bold.ttf', weight: 700, italic: false },
    { file: 'titilliumweb/TitilliumWeb-BoldItalic.ttf', weight: 700, italic: true },
    { file: 'titilliumweb/TitilliumWeb-ExtraLight.ttf', weight: 200, italic: false },
    { file: 'titilliumweb/TitilliumWeb-ExtraLightItalic.ttf', weight: 200, italic: true },
    { file: 'titilliumweb/TitilliumWeb-Italic.ttf', weight: 400, italic: true },
    { file: 'titilliumweb/TitilliumWeb-Light.ttf', weight: 300, italic: false },
    { file: 'titilliumweb/TitilliumWeb-LightItalic.ttf', weight: 300, italic: true },
    { file: 'titilliumweb/TitilliumWeb-Regular.ttf', weight: 400, italic: false },
    { file: 'titilliumweb/TitilliumWeb-SemiBold.ttf', weight: 600, italic: false },
    { file: 'titilliumweb/TitilliumWeb-SemiBoldItalic.ttf', weight: 600, italic: true },
  ],
}

export function catalogueFaces(family: string) {
  return Object.hasOwn(fontCatalogue, family) ? fontCatalogue[family]! : []
}
