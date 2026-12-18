export enum Role {
  User = 'user',
  Admin = 'admin',
}

export interface Principal {
  id: string;
  role: Role;
}
