// Shapes the access API routes return (shared by server pages and client hooks).

export type ActionRow = {
  id: string;
  key: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  _count: { permissions: number };
};
