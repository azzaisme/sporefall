/** Upgrade terminal catalogue (spec §10.1). */
export type UpgradeId =
  | 'weaponPower' | 'cycleAccelerator' | 'expandedMagazine' | 'quickLoader'
  | 'armourPlating' | 'shieldCapacitor' | 'sprintActuator' | 'dashCapacitor'
  | 'extractionCoil' | 'magnetArray' | 'highYieldRefining'
  | 'emergencyRepair' | 'unlockScatterDrill' | 'unlockArcDriver';

export type UpgradeTab = 'weapons' | 'suit' | 'extraction';
export type UpgradeKind = 'ranked' | 'repeatable' | 'unlock';

export interface UpgradeTuning {
  readonly id: UpgradeId;
  readonly name: string;
  readonly tab: UpgradeTab;
  readonly kind: UpgradeKind;
  /** Cost per rank; repeatable/unlock upgrades have a single entry. */
  readonly costs: readonly number[];
  /** Per-rank effect magnitude (meaning depends on the upgrade, see `effect`). */
  readonly perRank: number;
  readonly effect: string;
}

export const UPGRADES: Readonly<Record<UpgradeId, UpgradeTuning>> = {
  weaponPower: { id: 'weaponPower', name: 'Weapon Power', tab: 'weapons', kind: 'ranked', costs: [45, 80, 125], perRank: 0.2, effect: '+20% base damage (additive)' },
  cycleAccelerator: { id: 'cycleAccelerator', name: 'Cycle Accelerator', tab: 'weapons', kind: 'ranked', costs: [50, 90], perRank: 0.15, effect: '+15% fire rate (additive)' },
  expandedMagazine: { id: 'expandedMagazine', name: 'Expanded Magazine', tab: 'weapons', kind: 'ranked', costs: [45, 85], perRank: 0.25, effect: '+25% base capacity (round up)' },
  quickLoader: { id: 'quickLoader', name: 'Quick Loader', tab: 'weapons', kind: 'ranked', costs: [40, 75], perRank: 0.18, effect: '-18% base reload duration' },
  armourPlating: { id: 'armourPlating', name: 'Armour Plating', tab: 'suit', kind: 'ranked', costs: [50, 95], perRank: 25, effect: '+25 max HP, grants the same HP' },
  shieldCapacitor: { id: 'shieldCapacitor', name: 'Shield Capacitor', tab: 'suit', kind: 'ranked', costs: [50, 95], perRank: 20, effect: '+20 max shield, grants the same shield' },
  sprintActuator: { id: 'sprintActuator', name: 'Sprint Actuator', tab: 'suit', kind: 'ranked', costs: [45, 80], perRank: 0.1, effect: '+10% walk and sprint speed' },
  dashCapacitor: { id: 'dashCapacitor', name: 'Dash Capacitor', tab: 'suit', kind: 'ranked', costs: [40, 80], perRank: 0.2, effect: '-20% dash cooldown' },
  extractionCoil: { id: 'extractionCoil', name: 'Extraction Coil', tab: 'extraction', kind: 'ranked', costs: [35, 65], perRank: 0.35, effect: '+35% mining DPS (additive)' },
  magnetArray: { id: 'magnetArray', name: 'Magnet Array', tab: 'extraction', kind: 'ranked', costs: [30, 55], perRank: 2, effect: '+2 m pickup radius' },
  highYieldRefining: { id: 'highYieldRefining', name: 'High-Yield Refining', tab: 'extraction', kind: 'ranked', costs: [55, 100], perRank: 0.15, effect: '+15% future crystal payout (round nearest)' },
  emergencyRepair: { id: 'emergencyRepair', name: 'Emergency Repair', tab: 'suit', kind: 'repeatable', costs: [35], perRank: 40, effect: 'Restore 40 HP and shield fully' },
  unlockScatterDrill: { id: 'unlockScatterDrill', name: 'Scatter Drill', tab: 'weapons', kind: 'unlock', costs: [70], perRank: 1, effect: 'Unlock and equip weapon' },
  unlockArcDriver: { id: 'unlockArcDriver', name: 'Arc Driver', tab: 'weapons', kind: 'unlock', costs: [70], perRank: 1, effect: 'Unlock and equip weapon' },
};

export const UPGRADE_TERMINAL = { interactRange: 2.5 } as const;
