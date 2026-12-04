"""Вырезает значок из research/logo.png и трассирует его в SVG (public/img/mark.svg).
Запуск: python3 tools/trace_logo.py  (нужны pillow, numpy, potracer)"""
import numpy as np, potrace
from PIL import Image
S=8
im=Image.open('research/logo.png').convert('RGB').crop((0,0,83,102))
big=im.resize((im.width*S,im.height*S),Image.LANCZOS)
a=np.array(big).astype(int); r,g,b=a[...,0],a[...,1],a[...,2]
masks={
 'blue': (b>r+40)&(b>g+10),
 'orange': (r>200)&(g>110)&(g<190)&(b<110),
 'green': (g>r+30)&(g>b+20),
}
masks['blue'][:, 78*S:] = False  # край буквы «С», не часть значка
# цвета берём средние по маске
paths=[]
for name,m in masks.items():
    col=a[m].mean(axis=0).astype(int)
    bm=potrace.Bitmap(~m)
    pl=bm.trace(turdsize=40,alphamax=1.0,opttolerance=0.4)
    d=''
    for c in pl:
        f=c.start_point; d+=f'M{f.x/S:.2f} {f.y/S:.2f}'
        for seg in c.segments:
            if seg.is_corner: d+=f'L{seg.c.x/S:.2f} {seg.c.y/S:.2f}L{seg.end_point.x/S:.2f} {seg.end_point.y/S:.2f}'
            else: d+=f'C{seg.c1.x/S:.2f} {seg.c1.y/S:.2f} {seg.c2.x/S:.2f} {seg.c2.y/S:.2f} {seg.end_point.x/S:.2f} {seg.end_point.y/S:.2f}'
        d+='Z'
    paths.append(f'<path fill="#{col[0]:02x}{col[1]:02x}{col[2]:02x}" fill-rule="evenodd" d="{d}"/>')
    print(name,col,len(d))
svg=f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {im.width} {im.height}">'+''.join(paths)+'</svg>'
open('public/img/mark.svg','w').write(svg)
