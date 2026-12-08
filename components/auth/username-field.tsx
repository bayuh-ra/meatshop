'use client';

import { useEffect, useState } from 'react';
import { authClient } from '@/lib/auth-client';
import { USERNAME_MAX, USERNAME_MIN, usernameSchema } from '@/schema/auth';

export const USERNAME_HINT = `${USERNAME_MIN}–${USERNAME_MAX} characters: lowercase letters, numbers, . or _, starting with a letter`;
export const USERNAME_TAKEN = 'This username is already taken';

/**
 * Asks the server whether a username is free, 400 ms after typing stops.
 * Returns the "taken" message, or undefined while the name is free, unchecked or badly formatted
 * (the form's own validation shows format errors). The server checks again on save.
 */
export function useUsernameTaken(value: string | undefined): string | undefined {
  const parsed = usernameSchema.safeParse(value ?? '');
  const name = parsed.success ? parsed.data : '';
  // The last name the server said is taken. Only shown while the field still holds that name.
  const [takenName, setTakenName] = useState('');
  useEffect(() => {
    if (!name) return;
    let live = true;
    const t = setTimeout(async () => {
      const res = await authClient.isUsernameAvailable({ username: name });
      if (live && res.data) setTakenName(res.data.available ? '' : name);
    }, 400);
    return () => { live = false; clearTimeout(t); };
  }, [name]);
  return name && name === takenName ? USERNAME_TAKEN : undefined;
}
