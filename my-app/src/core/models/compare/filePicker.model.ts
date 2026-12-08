export type FilePickerProps = {
  label: string;
  /** A short line beside the label, e.g. which kind of document goes here. */
  hint?: string;
  /** Fill the parent like a PDF pane of the results view; the text is the short tag shown in its bar (SI, BL). */
  paneTag?: string;
  file: File | null;
  disabled: boolean;
  onChange: (file: File | null) => void;
};

export type FilePickerState = { dragging: boolean };
