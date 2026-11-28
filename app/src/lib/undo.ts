// Undo for what Void did by itself (see activity.ts). Kept apart from activity.ts so that file stays free of cards and threads.
import type { Vault } from './store';
import { deleteCard, restoreCard, type Card } from './cards';
import { removeThread } from './threads';
import { forgetActivity, type Activity } from './activity';

export async function undoActivity(vault: Vault, a: Activity): Promise<void> {
  if (a.kind === 'card-new' && a.cardId) await deleteCard(vault, a.cardId);
  else if (a.kind === 'card-update' && a.before && await vault.get<Card>('cards', a.before.id)) await restoreCard(vault, a.before);
  else if (a.kind === 'thread-new' && a.threadId) await removeThread(vault, a.threadId);
  await forgetActivity(vault, a.id);
}
