import { getCanvasKit } from '@open-pencil/core/canvaskit'
import { PIXELS_PER_INCH } from '../size.ts'

// The engine gives each px a point, 72 to an inch. A px is 1/96 of an inch, so its 8.5-inch flyer was 11⅓ inches wide.
const POINTS_PER_PX = 72 / PIXELS_PER_INCH
const sized = new WeakSet<object>()

/** From here on, every PDF page is the size its design has on paper. */
export async function sizePDFsForPaper() {
  const kit = await getCanvasKit()
  if (sized.has(kit)) return
  sized.add(kit)
  const { PDFDocument } = kit
  function PaperPDF(title: string, _creator: string, dpi: number) {
    const pdf = new PDFDocument(title, 'hubnx Design', dpi / POINTS_PER_PX)
    const { beginPage } = pdf
    pdf.beginPage = (width, height) => {
      const page = beginPage.call(pdf, width * POINTS_PER_PX, height * POINTS_PER_PX)
      page?.scale(POINTS_PER_PX, POINTS_PER_PX)
      return page
    }
    return pdf
  }
  Object.assign(kit, { PDFDocument: PaperPDF })
}
