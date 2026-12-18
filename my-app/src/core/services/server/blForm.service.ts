import { UserFacingError } from "@/core/errors/userFacingError";
import { blFormRepository } from "@/core/repositories/blForm.repository";
import { BlForms } from "@/core/services/compare/blForms";
import type { SampleSide, StoredSampleFiles } from "@/core/models/compare/blForm.model";

/** The largest sample PDF kept with a template (a scanned job is a few MB). */
export const MAX_SAMPLE_BYTES = 30 * 1024 * 1024;

export class BlFormNotFoundError extends UserFacingError {
  constructor(message = "ไม่พบแม่แบบนี้แล้ว อาจถูกลบไปก่อน") {
    super(message);
  }
}

export class BlFormService {
  list() {
    return blFormRepository.findAll();
  }

  private static id(payload: unknown): number {
    const id = Number((payload as { id?: unknown } | null)?.id);
    if (!Number.isInteger(id) || id <= 0) throw new UserFacingError("ไม่ได้ระบุฟอร์ม");
    return id;
  }

  /**
   * Saves a new template, or the one `id` names. One template per carrier: a new one for a carrier that
   * already has one replaces it.
   */
  async save(payload: unknown, actorId: string) {
    const form = BlForms.parse(payload);
    const hasId = (payload as { id?: unknown } | null)?.id != null;
    if (!hasId) {
      const same = (await blFormRepository.findAll()).find(saved => BlForms.sameCarrier(saved.carrier, form.carrier));
      if (!same) return blFormRepository.create(form, actorId);
      return (await blFormRepository.update(same.id, form, actorId)) ?? blFormRepository.create(form, actorId);
    }
    const updated = await blFormRepository.update(BlFormService.id(payload), form, actorId);
    if (!updated) throw new BlFormNotFoundError();
    return updated;
  }

  /** A side named in a request: "si" or "bl". */
  static side(value: unknown): SampleSide {
    if (value !== "si" && value !== "bl") throw new UserFacingError("ระบุไฟล์ไม่ถูกต้อง (si หรือ bl)");
    return value;
  }

  /** One uploaded sample PDF, checked: a real PDF, not empty, not too big. */
  private static async pdf(value: FormDataEntryValue | null, name: string): Promise<{ fileName: string; bytes: Buffer }> {
    if (!value || typeof value === "string") throw new UserFacingError(`ไม่ได้แนบไฟล์ ${name}`);
    if (value.size > MAX_SAMPLE_BYTES) throw new UserFacingError(`ไฟล์ ${name} ใหญ่เกิน ${MAX_SAMPLE_BYTES / 1024 / 1024} MB จึงไม่ได้เก็บไว้`);
    const bytes = Buffer.from(await value.arrayBuffer());
    if (bytes.subarray(0, 1024).indexOf("%PDF") < 0) throw new UserFacingError(`ไฟล์ ${name} ไม่ใช่ PDF`);
    const fileName = (value.name || `${name}.pdf`).replace(/[\\/\r\n]+/g, "_").slice(-255);
    return { fileName, bytes };
  }

  /** Keeps the sample SI and BL (form fields "si", "bl") with the template `id` names, replacing the ones kept before. */
  async saveSample(id: unknown, form: FormData, actorId: string): Promise<StoredSampleFiles> {
    const formId = BlFormService.id({ id });
    const files = { si: await BlFormService.pdf(form.get("si"), "SI"), bl: await BlFormService.pdf(form.get("bl"), "BL") };
    if (!await blFormRepository.exists(formId)) throw new BlFormNotFoundError();
    return blFormRepository.saveSampleFiles(formId, files, actorId);
  }

  async readSample(id: unknown, side: unknown) {
    const file = await blFormRepository.findSampleFile(BlFormService.id({ id }), BlFormService.side(side));
    if (!file) throw new BlFormNotFoundError("ไม่พบไฟล์ตัวอย่างที่เก็บไว้กับแม่แบบนี้");
    return file;
  }

  async remove(payload: unknown, actorId: string) {
    const removed = await blFormRepository.deleteById(BlFormService.id(payload), actorId);
    if (!removed) throw new BlFormNotFoundError();
    return removed;
  }
}

export const blFormService = new BlFormService();
