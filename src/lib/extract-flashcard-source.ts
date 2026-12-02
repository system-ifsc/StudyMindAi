import { validateFile, validateContent } from "./core/files";
/** Uses the same local document/OCR engines as the material library. */
export async function extractFlashcardSource(file: File, progress: (text: string) => void) {
  const valid = validateFile(file.name, file.size);
  if (!valid.ok) throw new Error(valid.error);
  let content: string;
  if (valid.kind === "pdf") {
    const { extractPdfText } = await import("./pdf-extract");
    content = await extractPdfText(file, { ocr: true, onProgress: progress });
  } else if (valid.kind === "docx" || valid.kind === "pptx") {
    const { extractOfficeText } = await import("./document-extract");
    content = await extractOfficeText(file, valid.kind);
  } else if (valid.kind === "image") {
    const { extractImageText } = await import("./image-extract");
    content = await extractImageText(file, progress);
  } else content = await file.text();
  const error = validateContent(content);
  if (error) throw new Error(error);
  return content;
}
