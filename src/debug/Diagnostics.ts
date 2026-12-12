/**
 * Diagnostics overlay (F3): fps, frame ms, draw calls, fixed steps, dropped steps, phase/overlay,
 * capture state and lifecycle counters (spec §14.6). Text updates at 4 Hz.
 */
import type { DiagnosticsSink, GameApp } from '../app/GameApp';
import type { ResourceScope } from '../app/ResourceScope';
import { el } from '../ui/dom';

export class Diagnostics implements DiagnosticsSink {
  private readonly node: HTMLElement;
  private visible = false;
  private accum = 0;
  private frames = 0;
  private frameTimeSum = 0;
  private worstFrame = 0;

  constructor(mount: HTMLElement, scope: ResourceScope) {
    this.node = el('pre', { id: 'diagnostics', attrs: { 'aria-hidden': 'true' } });
    this.node.hidden = true;
    mount.append(this.node);
    scope.add(() => this.node.remove());
  }

  get isVisible(): boolean {
    return this.visible;
  }

  toggle(): void {
    this.visible = !this.visible;
    this.node.hidden = !this.visible;
    this.accum = 1; // refresh immediately
  }

  frame(game: GameApp, realDt: number): void {
    this.frames++;
    this.frameTimeSum += realDt;
    this.worstFrame = Math.max(this.worstFrame, realDt);
    this.accum += realDt;
    if (!this.visible || this.accum < 0.25) return;
    const fps = this.frameTimeSum > 0 ? this.frames / this.frameTimeSum : 0;
    const avgMs = this.frames > 0 ? (this.frameTimeSum / this.frames) * 1000 : 0;
    const app = game.app;
    const s = game.stats();
    const v = game.session?.viewState;
    const w = game.session?.worldState;
    const p = game.session?.playerState;
    const lines = [
      `SPOREFALL diagnostics (F3)`,
      `fps        ${fps.toFixed(1)}   frame ${avgMs.toFixed(2)} ms  worst ${(this.worstFrame * 1000).toFixed(1)} ms`,
      `draw calls ${app?.stats.drawCalls.total ?? 0}`,
      `render     quality ${game.renderState().quality}  post ${game.renderState().post ? 'bloom' : 'off'}${game.renderState().postFailure ? ' (failed)' : ''}  fx budget ${game.renderState().fxBudget}`,
      `canvas     ${app?.graphicsDevice.width ?? 0}x${app?.graphicsDevice.height ?? 0}  pixelRatio ${(app?.graphicsDevice.maxPixelRatio ?? 0).toFixed(2)}`,
      `phase      ${s.phase} / overlay ${s.overlay}`,
      `audio      ${s.audio.state}  music ${s.audio.music.state} (${s.audio.music.stems}/5 stems)  voices ${s.audio.voices}  loops ${s.audio.loops}  beds ${s.audio.ambience.length}  dropped ${s.audio.dropped}  render ${Math.round(s.audio.render.progress * 100)}%  limiter ${s.audio.limiterDb.toFixed(1)} dB`,
      `capture    ${s.captured ? 'locked' : 'free'}  simulating ${s.simulating}  lockDenied ${s.lockDenied}`,
      `steps      total ${s.totalSteps}  dropped ${s.droppedSteps}  clampedFrames ${s.clampedFrames}`,
      `run        #${s.sessionId ?? '-'}  active ${s.activeSeconds.toFixed(2)} s  ticks ${s.sessionTicks}`,
      `lifecycle  sessions ${s.sessionsCreated}/${s.sessionsDisposed} live ${s.liveSessions}  entities ${s.entities}`,
      `listeners  bus ${s.busListeners}  dom ${s.domListeners}  scopes ${s.liveScopes}  updateHandlers ${s.updateHandlers}`,
      v ? `camera     ${v.x.toFixed(1)}, ${v.y.toFixed(1)}, ${v.z.toFixed(1)}  yaw ${v.yaw.toFixed(2)} pitch ${v.pitch.toFixed(2)}  eye alt ${v.altitude.toFixed(2)} m  fov ${v.fov}` : 'camera     -',
      p ? `player     ${p.position.map((n) => n.toFixed(2)).join(', ')}  up ${p.up.map((n) => n.toFixed(3)).join(', ')}` : 'player     -',
      p ? `motion     ${p.motionMode}  ${p.grounded ? 'grounded' : 'airborne'}  speed ${p.speed.toFixed(2)} (tan ${p.tangentSpeed.toFixed(2)} rad ${p.radialSpeed.toFixed(2)})  h ${p.heightAboveTerrain.toFixed(3)} m  slope ${p.groundSlopeDeg.toFixed(1)}°` : 'motion     -',
      p ? `actions    sprint ${p.sprinting ? 'on' : 'off'} (${p.sprintMode})  dash ${p.dashReady ? 'ready' : p.dashCooldown.toFixed(2) + ' s'}  jumps ${p.jumps} dashes ${p.dashes} landings ${p.landings} steps ${p.steps} recoveries ${p.recoveries}` : 'actions    -',
      p ? `vitals     HP ${p.health.toFixed(0)}/${p.maxHealth}  shield ${p.shield.toFixed(0)}/${p.maxShield}${p.shieldRegenerating ? ' (regen)' : ''}  viewmodel ${p.viewmodel.triangles} tris` : 'vitals     -',
      w ? `world      ${w.name} r${w.radius} seed ${w.seed}  gen ${w.generationMs} ms  valid ${w.valid}  lod ${w.highLod ? 'high' : 'low'}` : 'world      -',
      ...beltLines(game),
      w ? `content    deposits ${w.deposits}  solid ${w.solidProps}  decor ${w.decor}  anchors ${w.anchors}  nav ${w.navMain}/${w.navNodes}` : 'content    -',
      w ? `triangles  terrain ${w.terrainTriangles}  props ${w.propTriangles}  instanced groups ${w.instanceGroups}` : 'triangles  -',
      ...wildlifeLines(game),
      `errors     ${s.runtimeErrors.length}  rejectedTransitions ${s.rejectedTransitions}`,
    ];
    this.node.textContent = lines.join('\n');
    this.accum = 0;
    this.frames = 0;
    this.frameTimeSum = 0;
    this.worstFrame = 0;
  }
}

/** Wildlife counters (chunk 05): population, states, windups, projectiles, spawner, nav/stuck. */
function wildlifeLines(game: GameApp): string[] {
  const g = game.session?.gameplay;
  if (!g) return ['wildlife   -'];
  const sys = g.enemies;
  const st = sys.stats;
  const byState = new Map<string, number>();
  for (const e of sys.enemies) byState.set(e.state, (byState.get(e.state) ?? 0) + 1);
  const states = [...byState].map(([k, n]) => `${k} ${n}`).join(' ') || 'none';
  const view = game.session?.world.enemyView;
  return [
    `wildlife   alive ${sys.aliveCount}  spawned ${st.spawned} killed ${st.killed}  windups ${sys.windupCount}/${sys.maxMeleeWindups} (peak ${st.maxWindups})  ${states}`,
    `combat     projectiles ${sys.projectiles.activeCount}/64 fired ${sys.projectiles.fired}  bites ${st.meleeHits}/${st.meleeHits + st.meleeMisses}  waves ${sys.waves.length}  hazards ${g.hazards.pools.length}/6`,
    ...directorLines(g),
    `ai         nav queries ${st.navQueries}  max stuck ${st.maxStuck.toFixed(1)} s  relocations ${st.relocations} recoveries ${st.recoveries}  enemy tris ${view?.triangles ?? 0}`,
  ];
}

/** Director / alarm / tier + debug-only balance counters (§16.4, run-local, never sent anywhere). */
function directorLines(g: NonNullable<GameApp['session']>['gameplay']): string[] {
  const h = g.hostilitySummary;
  const d = h.director;
  const b = h.balance;
  const species = Object.entries(b.spawnsBySpecies).map(([k, n]) => `${k} ${n}`).join(' ') || 'none';
  return [
    `director   ${d.stage}  budget ${d.budget.toFixed(2)}  cap ${d.cap} (reserved ${d.reserved})  frozen ${d.frozen}  vein −${Math.round(d.veinReduction * 100)}%  mercy ${d.mercyDelay.toFixed(1)} s  queue ${d.pending}`,
    `hostility  alarm ${h.alarm.toFixed(1)} ${h.bandLabel}  tier ${h.tier} ${h.tierLabel}  pods ${h.pods.filter((p) => !p.destroyed).length}/${h.pods.length}  veins ${h.veins.filter((v) => !v.destroyed).length}/${h.veins.length}`,
    `balance    active ${b.activeEnemies}  dmg/min ${b.damageTakenPerMinute.toFixed(1)}  since spawn ${b.secondsSinceLastSpawn === null ? '-' : b.secondsSinceLastSpawn.toFixed(1) + ' s'}  spawns ${b.totalSpawns}: ${species}`,
  ];
}

function beltLines(game: GameApp): string[] {
  const session = game.session;
  if (!session) return [];
  const b = session.beltState;
  const r = b.render;
  return [
    `belt       v${b.version} seed ${b.seed}  attempts ${b.attempts}${b.usedFallback ? ' FALLBACK' : ''}  ${b.ready ? 'ready' : b.progress.label}  gen ${b.generationMs} ms (worst slice ${b.longestSliceMs} ms, unit ${b.worstUnit.label} ${b.worstUnit.ms} ms)  issues ${b.issues.length}`,
    `belt view  active ${b.activeWorldId}  distant ${r.distant} (${r.distantTriangles} tris, ${r.distantDrawCalls} draws)  strands ${r.strands} (${r.strandTriangles} tris)`,
    `worlds     ${b.worlds.map((w) => `${w.id}${w.generated ? '' : '…'}:${w.view[0]}${w.valid ? '' : '!'}`).join(' ')}  edges ${b.edges.map((e) => e.id).join(' ')}`,
    ...travelLines(session),
  ];
}

function travelLines(session: NonNullable<GameApp['session']>): string[] {
  const t = session.travel;
  const tc = t.transfer;
  const g = session.gameplay;
  const flight = tc ? `${tc.route.from}→${tc.route.to} ${tc.phase} ${(tc.progress * 100).toFixed(0)}% ${tc.speed.toFixed(1)} m/s offset ${tc.offset.x.toFixed(1)}` : 'grounded';
  const sel = t.pads.selected;
  const recent = session.travelFrames.slice(-120);
  const worst = recent.reduce((m, f) => Math.max(m, f.ms), 0);
  return [
    `travel     ${flight}  pad ${sel ? `→${sel.to} hold ${t.pads.holdTime.toFixed(2)}` : '-'}${t.pads.locked ? ` LOCKED (${t.pads.lockReason})` : ''}  flights ${t.flights} landed ${t.landings} cancels ${t.cancels} fallbacks ${t.fallbacks}`,
    `worlds     full views ${session.world.fullViews.join(',')}  switches ${session.world.worldSwitches}  build ${session.world.lastPrepareMs.toFixed(0)} ms rebind ${session.world.lastRebindMs.toFixed(0)} ms  worst travel frame ${worst.toFixed(0)} ms  waypoint ${t.waypoint ?? '-'}  grace ${g.spawnGrace.toFixed(1)}`,
  ];
}
