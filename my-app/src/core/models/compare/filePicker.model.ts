export type FilePickerProps = {
  label: string;
  file: File | null;
  disabled: boolean;
  onChange: (file: File | null) => void;
};

export type FilePickerState = { dragging: boolean; error: string };
