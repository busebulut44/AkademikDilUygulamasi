
import type { AuthService } from "./interfaces/AuthService";
import type { LearningService } from "./interfaces/LearningService";
import type { ModuleService } from "./interfaces/ModuleService";

import { FirebaseAuthService } from "./firebaseAuthService";
import { FirebaseModuleService } from "./firebaseModuleService";
import { FirebaseLearningService } from "./firebaseLearningService";

export const authService: AuthService = new FirebaseAuthService();

export const moduleService: ModuleService = new FirebaseModuleService();

export const learningService: LearningService =
  new FirebaseLearningService();
// Yeni ortak içerik kütüphanesi
export {
  createContentItem,
  getContentItem,
  getContentItems,
  updateContentItem,
  approveContentItem,
  publishContentItem,
  rejectContentItem,
  getPublishedContent,
} from "./contentService";