"""Measure local contrast on native capture pixels. Run in review/."""
from PIL import Image
from pathlib import Path
import numpy as np
import json, csv
def select(phase,i):
    p=next(Path('iterations',phase).glob(f'{i:02}*.json'))
    info=json.loads(p.read_text())
    assert not info['errors']
    return info,p.with_suffix('.png')
for i in range(1,10):
    a,b=[select(m,i)[0] for m in ('polish','clean')]
    assert a==b,(i, [k for k in a if a[k]!=b.get(k)])
print('9 pairs at 1008 × 567 with identical capture metadata')
rois={'Comb':(61,92,203,218),'Wing':(674,77,855,162),'Face':(374,171,505,286),'Leg':(286,294,361,326)}
def probe(im,region):
    x=np.asarray(im.crop(region).convert('L'),dtype=float)
    edge=4*x[1:-1,1:-1]-x[2:,1:-1]-x[:-2,1:-1]-x[1:-1,2:]-x[1:-1,:-2]
    return np.median(np.abs(edge))
with open('surface.csv','w') as f:
    out=csv.writer(f)
    out.writerow(['Area','x0','y0','x1','y1','Median abs Laplacian before','After'])
    for name,region in rois.items():
        medians=[probe(Image.open(select(m,6)[1]),region) for m in ('polish','clean')]
        print(name,*medians)
        out.writerow([name,*region,*medians])

