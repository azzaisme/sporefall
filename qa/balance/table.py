import json,sys,statistics as st
def rows(path, label):
    d=json.load(open(path)); from collections import defaultdict; g=defaultdict(list)
    for r in d: g[(r['difficulty'],r['build'],r.get('skill','average'))].append(r)
    out=[]
    for (diff,build,skill),rs in g.items():
        med=lambda f: st.median([f(r) for r in rs]); rng=lambda f: f"{min(f(r) for r in rs):.0f}–{max(f(r) for r in rs):.0f}"
        hx=[e for r in rs for e in r['encounters']]
        def enc(kind,o=None):
            xs=[e['damage'] for e in hx if e['kind']==kind and (o is None or e['ordinal']==o)]
            return f"{st.median(xs):.0f}" if xs else '–'
        wins=sum(r['outcome']=='victory' for r in rs)
        hpm=[r['hearts']/(r['seconds']/60) for r in rs if r['seconds']>0]
        out.append(f"| {label} | {diff} | {build}/{skill} | {wins}/{len(rs)} | {med(lambda r:r['seconds']/60):.1f} ({rng(lambda r:r['seconds']/60)}) | {med(lambda r:(r['firstUpgradeAt'] or 0)):.0f} s | {med(lambda r:(r['firstTransferAt'] or 0)):.0f} s | {med(lambda r:r['earned']):.0f} ({rng(lambda r:r['earned'])}) | {med(lambda r:r['income']['crystals']):.0f} / {med(lambda r:r['income']['kills']):.0f} | {med(lambda r:r['spent']):.0f} | {med(lambda r:r['upgrades']):.0f} | {med(lambda r:r['kills']):.0f} | {med(lambda r:r['damageTaken']):.0f} | {med(lambda r:r['ambientDamage']):.0f} | {enc('heart',0)} / {enc('heart',1)} / {enc('heart',2)} / {enc('holdout')} | {sum(r['deaths'] for r in rs)} | {med(lambda r:r['maxAlive']):.0f} / {med(lambda r:r['meanAlive']):.1f} | {st.median(hpm):.2f} |")
    return out
print("| run set | diff | build/skill | wins | bot min (range) | 1st upgrade | 1st transfer | earned M (range) | crystal / kill M | spent | upgrades | kills | dmg taken | ambient dmg | dmg H1/H2/H3/holdout | deaths | alive max/mean | hearts/min |")
print("|"+"---|"*19)
# Usage: python3 qa/balance/table.py   (from the repo root) — Markdown table of the bot runs.
import os
D=os.path.dirname(os.path.abspath(__file__))
for p,l in [('before-balanced-average.json','BEFORE'),('after-balanced-average.json','AFTER'),('after-balanced-skilled.json','AFTER'),('after-economy-combat-normal.json','AFTER'),('after-light-route-normal.json','AFTER (mine 3/world)')]:
    p=os.path.join(D,p)
    for r in rows(p,l): print(r)
