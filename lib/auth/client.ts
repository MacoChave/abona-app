"use client";

import { usernameClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

// El tipo del cliente lo infiere Better Auth a partir de sus plugins.
// eslint-disable-next-line @typescript-eslint/explicit-function-return-type
function createClient() {
  return createAuthClient({ plugins: [usernameClient()] });
}

export const authClient: ReturnType<typeof createClient> = createClient();
