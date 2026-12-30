import type { ExamId } from "../../types";

export interface ModuleService {
  saveSelectedModules(
    userId: string,
    modules: ExamId[]
  ): Promise<void>;

  setActiveExam(
    userId: string,
    examId: ExamId
  ): Promise<void>;
}