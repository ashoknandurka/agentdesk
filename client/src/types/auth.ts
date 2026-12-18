export type UserRole = 'customer' | 'agent' | 'admin';

/** The logged-in user, as the server describes it (never contains secrets). */
export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}

export interface LoginInput {
  email: string;
  password: string;
}

export interface RegisterInput extends LoginInput {
  name: string;
}
