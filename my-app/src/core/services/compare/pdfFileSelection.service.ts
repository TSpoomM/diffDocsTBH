/** Validation shared by click selection and drag and drop. */
export class PdfFileSelectionService {
  isPdf(file: File): boolean {
    return file.type === "application/pdf" || /\.pdf$/i.test(file.name);
  }
}
