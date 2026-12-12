import { it } from 'vitest';
import { writeFileSync, mkdirSync } from 'node:fs';
import { BalanceBot, summarize, type BotReport } from '../unit/balanceBot';
import { DIRECTOR, ALARM } from '../../src/config/hostility';
import { ENEMIES } from '../../src/config/enemies';

/** Experimental overrides: BOT_TUNE='{"DIRECTOR.budgetAlarmScale":0.3,"ENEMIES.skitter.reward":3}'. */
function applyTune(): void {
  const roots: Record<string, unknown> = { DIRECTOR, ALARM, ENEMIES };
  for (const [path, value] of Object.entries(JSON.parse(process.env.BOT_TUNE ?? '{}') as Record<string, unknown>)) {
    const keys = path.split('.');
    let o = roots[keys.shift()!] as Record<string, unknown>;
    while (keys.length > 1) o = o[keys.shift()!] as Record<string, unknown>;
    o[keys[0]!] = value;
  }
}
/** Seeds × difficulties × builds matrix; writes JSON to BOT_OUT (default qa/balance/latest.json). */
it.skipIf(!process.env.BOT_MATRIX)('matrix', () => {
  const seeds = (process.env.BOT_SEEDS ?? '7,11,23,97,1234').split(',').map(Number);
  const diffs = (process.env.BOT_DIFFS ?? 'easy,normal,hard').split(',') as ('easy' | 'normal' | 'hard')[];
  const builds = (process.env.BOT_BUILDS ?? 'balanced').split(',') as ('balanced' | 'economy' | 'combat')[];
  const skill = (process.env.BOT_SKILL ?? 'average') as 'average';
  applyTune();
  const out: BotReport[] = [];
  for (const d of diffs) for (const b of builds) for (const s of seeds) {
    const r = new BalanceBot(s, { difficulty: d, build: b, skill, ...(process.env.BOT_MINE ? { minePerWorld: Number(process.env.BOT_MINE) } : {}) }).play();
    out.push(r);
    console.log('BOT', summarize(r));
  }
  const file = process.env.BOT_OUT ?? 'qa/balance/latest.json';
  mkdirSync(file.replace(/\/[^/]*$/, ''), { recursive: true });
  writeFileSync(file, JSON.stringify(out, null, 1));
});
