"""Run from the repository root. Decode sequentially to avoid VFR seek drift."""
import hashlib
import json
import runpy
import sys
from pathlib import Path
import cv2
import numpy as np

src = Path('../GameVideo/MoC-SW999.mp4')
out = Path('docs/investigations/scenario-e/video-verification')
cache = Path('.video-evidence/sw')
cache.mkdir(parents=True, exist_ok=True)
base, duration, pts = runpy.run_path('scripts/extract-video-frames.py')['mp4_timeline'](src)
sha = hashlib.sha256(src.read_bytes()).hexdigest()
assert sha == '54388a1d30f77fc3250ce3259695004a603b07850ee9ce1056ed51c112219f1b'
if len(sys.argv) == 1:
    cap = cv2.VideoCapture(str(src))
    assert len(pts) == cap.get(7) and all(a < b for a,b in zip(pts,pts[1:]))
    meta = dict(video=src.name, sha256=sha, codec=int(cap.get(6)).to_bytes(4,'little').decode(),
                width=int(cap.get(3)), height=int(cap.get(4)), frames=len(pts), fps=cap.get(5),
                fileBitrate=round(src.stat().st_size*8/(duration*base)), timeBase=str(base),
                durationTicks=duration, vfr=len(set(np.diff(pts)))>1)
    (out/'video-metadata.json').write_text(json.dumps(meta,indent=2)+'\n')
    (out/'frame-index.json').write_text(json.dumps(pts)+'\n')
    decoded = []
    while True:
        ok, frame = cap.read()
        if not ok:
            break
        i = len(decoded)
        decoded.append(round(cap.get(cv2.CAP_PROP_POS_MSEC) * 90))
        if i%4 == 0:
            assert cv2.imwrite(str(cache/f'{i}.png'),frame,[cv2.IMWRITE_PNG_COMPRESSION,1])
    assert decoded == pts[:839]+pts[843:], 'unexpected decoder timeline'
    meta.update(decoded=len(decoded), missingSourceFrames=[839,840,841,842])
    (out/'video-metadata.json').write_text(json.dumps(meta,indent=2)+'\n')
else:
    cols,width = map(int,sys.argv[1:3])
    x,y,w,h = map(int,sys.argv[3].split(','))
    tiles = []
    for arg in sys.argv[4:]:
        for i in (range(*map(int,arg.split(':'))) if ':' in arg else [int(arg)]):
            frame = cv2.imread(str(cache/f'{i}.png'))
            tile = cv2.resize(frame[y:y+h,x:x+w],(width,round(h*width/w)),interpolation=cv2.INTER_LANCZOS4)
            tile = cv2.copyMakeBorder(tile,16,0,0,0,cv2.BORDER_CONSTANT)
            cv2.putText(tile,str(i),(2,13),0,.45,(255,255,255))
            tiles.append(tile)
    while len(tiles)%cols:
        tiles.append(np.zeros_like(tiles[0]))
    assert cv2.imwrite(str(cache/'sheet.png'),np.vstack([np.hstack(tiles[i:i+cols]) for i in range(0,len(tiles),cols)]))
