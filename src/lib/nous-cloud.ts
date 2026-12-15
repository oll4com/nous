/** SpaceApp's NousCloudReport (packages/contracts/src/nous-cloud.ts), the fields Resources › Nous Cloud shows. */
export interface NousCloudReport {
  installs: Array<{
    person: number; name: string; email: string; status: 'running' | 'asleep' | 'revoked'; lastSeen: string | null;
    app: { version: string | null; device: string | null };
    sandbox: { version: string | null; uptimeSeconds: number | null; dbBytes: number | null; disk: { size: number; used: number } | null; memory: { total: number; used: number } | null } | null;
    lastTurn: string | null; lastError: { at: string; text: string } | null; logins: number | null; lastLogin: string | null;
    models: Array<{ model: string; requests: number; costUsd: number; free: boolean }>;
    totals: { sandboxSeconds: number; sandboxCostUsd: number | null; requests: number; errors: number; tokens: number; modelCostUsd: number };
  }>;
}
