/** One PDF of a sample job, under the name the evaluation gives it ("SI", "DRAFT1", "FINAL", "EDIT1"). */
export type SampleFileModel = {
  /** Path under the sample folder, with "/" ("MAERSK/173/bl/FINAL DRAFT BL YN.173.pdf"): what the API serves. */
  path: string;
  name: string;
  kind: "si" | "draft" | "final" | "edit";
  /** The file's own name, as the reviewer saved it. */
  fileName: string;
};

/** A real job kept on this machine for testing: its SI, its BL drafts, the accepted BL and the reviewer's edit sheets. */
export type SampleJobModel = {
  carrier: string;
  job: string;
  files: SampleFileModel[];
  /** NOTE.txt in the job folder, if any ("SI ผิดเองที่ Port of loading"). */
  note: string | null;
};
