import { hash, verify, type Algorithm } from "@node-rs/argon2";

// Algorithm is an ambient const enum (unusable under isolatedModules); 2 is Argon2id.
const ARGON2ID = 2 as Algorithm;

// Argon2id with the library defaults.
export function hashPassword(plain: string): Promise<string> {
  return hash(plain, { algorithm: ARGON2ID });
}

export async function verifyPassword(hashed: string, plain: string): Promise<boolean> {
  try {
    return await verify(hashed, plain);
  } catch {
    // A malformed or non-argon2 hash never verifies.
    return false;
  }
}
