import { it } from 'vitest';
import { BalanceBot, summarize } from '../unit/balanceBot';
const seeds = (process.env.BOT_SEEDS ?? '7').split(',').map(Number);
const diff = (process.env.BOT_DIFF ?? 'normal') as 'normal';
const build = (process.env.BOT_BUILD ?? 'balanced') as 'balanced';
it.skipIf(!!process.env.BOT_MATRIX)('bot', () => {
  for (const s of seeds) {
    const t = performance.now();
    const r = new BalanceBot(s, { difficulty: diff, build, skill: (process.env.BOT_SKILL ?? 'average') as 'average' }).play();
    console.log('BOT', summarize(r), `[wall ${((performance.now() - t) / 1000).toFixed(0)} s]`);
    if (process.env.BOT_JSON) console.log('JSON', JSON.stringify(r));
  }
}, 3_600_000);
