export type FilePickerProps = {
  label: string;
  /** A short line beside the label, e.g. which kind of document goes here. */
  hint?: string;
  file: File | null;
  disabled: boolean;
  onChange: (file: File | null) => void;
};

export type FilePickerState = { dragging: boolean };
