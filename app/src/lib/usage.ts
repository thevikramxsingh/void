// A rough count of AI calls this month, shown in Settings. Prices change, so no money is shown.
import type { Vault } from './store';
const month = () => new Date().toISOString().slice(0, 7);
export async function bumpUsage(vault: Vault, n = 1): Promise<void> {
  const cur = (await vault.get<{ n: number }>('usage', month()))?.n ?? 0;
  await vault.put('usage', month(), { n: cur + n });
}
export async function usageThisMonth(vault: Vault): Promise<number> { return (await vault.get<{ n: number }>('usage', month()))?.n ?? 0; }
