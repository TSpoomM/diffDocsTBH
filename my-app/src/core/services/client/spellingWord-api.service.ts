import { httpService, HttpService } from "./http.service";
import type { SpellingWord } from "@/core/models/compare/spellingWord.model";

export class SpellingWordApiService {
  constructor(private readonly http: HttpService) {}

  list(): Promise<SpellingWord[]> {
    return this.http.data<SpellingWord[]>("/api/spelling-words");
  }

  add(word: string): Promise<SpellingWord> {
    return this.http.postJson<SpellingWord>("/api/spelling-words", { word });
  }

  remove(id: number) {
    return this.http.deleteJson("/api/spelling-words", { id });
  }
}

export const spellingWordApiService = new SpellingWordApiService(httpService);
