import { it } from 'vitest';
import { BalanceBot, summarize } from '../unit/balanceBot';
/** §16.4: first heart with only the starting weapon and one upgrade (Normal). */
it.skipIf(!process.env.BOT_FIRSTHEART)('first heart, one upgrade', () => {
  for (const s of (process.env.BOT_SEEDS ?? '7,11,23,97,1234').split(',').map(Number)) {
    const r = new BalanceBot(s, { difficulty: (process.env.BOT_DIFF ?? 'normal') as 'normal', stopAfterHearts: 1, upgradesBeforeFirstHeart: 1, minePerWorld: 2 }).play();
    console.log('BOT', summarize(r), 'purchases', r.purchases.join(','));
  }
});
