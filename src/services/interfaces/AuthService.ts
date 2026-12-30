
import { User } from "../../types";

export interface AuthService {
  register(
    name: string,
    email: string,
    password: string
  ): Promise<User>;

  login(
    email: string,
    password: string
  ): Promise<User>;

  logout(): Promise<void>;

  getCurrentUser(): Promise<User | null>;

  resetPassword(email: string): Promise<void>;

  updateUserLevel(
    userId: string,
    level: User["level"]
  ): Promise<void>;
}
