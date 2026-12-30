"""Trích chuyển động 3D của người ký thật từ video, ghép nhiều từ thành một câu.

    python mascot/extract_motion.py "chào=chao.mp4" "xin lỗi=xin-loi.mp4"
"""
import sys
from pathlib import Path
ROOT=Path(__file__).resolve().parent; BUILD=ROOT/"build"
sys.path.insert(0,str(ROOT.parent/'training'))
import numpy as np,cv2,json,mediapipe as mp
from mediapipe.tasks.python import BaseOptions,vision as V
from multiprocessing import Pool
B=[0,11,12,13,14,15,16]
def model(name,group):
    p=BUILD/f'{name}.task'
    if not p.exists():
        import urllib.request; urllib.request.urlretrieve(f'https://storage.googleapis.com/mediapipe-models/{group}/{name}/float16/1/{name}.task',p)
    return p
def run(item):
    w,path=item
    c=cv2.VideoCapture(path); fps=c.get(5); asp=c.get(3)/c.get(4)
    P=V.PoseLandmarker.create_from_options(V.PoseLandmarkerOptions(base_options=BaseOptions(model_asset_path=str(model('pose_landmarker_heavy','pose_landmarker'))),running_mode=V.RunningMode.VIDEO))
    H=V.HandLandmarker.create_from_options(V.HandLandmarkerOptions(base_options=BaseOptions(model_asset_path=str(model('hand_landmarker','hand_landmarker'))),running_mode=V.RunningMode.VIDEO,num_hands=2,min_hand_detection_confidence=.3,min_tracking_confidence=.3))
    b,im2,h=[],[],[]; k=0
    while True:
        ok,f=c.read()
        if not ok: break
        im=mp.Image(image_format=mp.ImageFormat.SRGB,data=np.ascontiguousarray(f[:,:,::-1])); t=int(k*1000/fps); k+=1; p=P.detect_for_video(im,t); r=H.detect_for_video(im,t)
        if not p.pose_landmarks: continue
        L=p.pose_landmarks[0]; W=p.pose_world_landmarks[0]; b.append([[W[j].x,W[j].y,W[j].z] for j in B]); q=np.array([[L[j].x*asp,L[j].y] for j in B]); im2.append(q); hh=np.full((2,21,3),np.nan)
        D=[(np.array([[u.x*asp,u.y] for u in l]),np.array([[u.x,u.y,u.z] for u in w3])) for l,w3 in zip(r.hand_landmarks,r.hand_world_landmarks)]
        ds=[[np.hypot(*(a[0]-q[5+s])) for s in(0,1)] for a,_ in D]
        if len(D)==1: hh[int(ds[0][1]<ds[0][0])]=D[0][1]
        elif len(D)==2: sw=ds[0][1]+ds[1][0]<ds[0][0]+ds[1][1]; hh[int(sw)]=D[0][1]; hh[1-int(sw)]=D[1][1]
        h.append(hh)
    b,q,h=map(np.array,(b,im2,h)); sh=q[:,1:3].mean(1,keepdims=True); u=np.median(np.hypot(*(q[:,1]-q[:,2]).T)); xy=(q-sh)/u
    wz=b[...,2]-b[:,1:3,2].mean(1,keepdims=True); wu=np.median(np.linalg.norm(b[:,1]-b[:,2],axis=-1)); body=np.concatenate([xy,wz[...,None]/wu],-1)
    seen=np.isfinite(h[:,:,0,0]).mean(0)
    t=np.arange(len(h))
    for s in(0,1):
        ok=np.isfinite(h[:,s,0,0])
        if ok.sum()<3: h[:,s]=0; continue
        for i in range(21):
            for d in range(3): h[:,s,i,d]=np.interp(t,t[ok],h[ok,s,i,d])
    g=np.exp(-.5*(np.arange(-4,5)/1.6)**2); g/=g.sum(); sm=lambda a:np.stack([np.convolve(np.pad(v,4,'edge'),g,'valid') for v in a.reshape(len(a),-1).T],1).reshape(a.shape)
    body,h=sm(body),sm(h); r=np.flatnonzero(body[:,5:7,1].min(1)<1.15); a,z=max(0,r[0]-2),min(len(h),r[-1]+3); n=int((z-a)/fps*30); T=np.linspace(a,z-1,n); rs=lambda x:np.stack([np.interp(T,t,v) for v in x.reshape(len(x),-1).T],1).reshape((n,)+x.shape[1:])
    return w,rs(body),rs(h),seen
def run_all(videos,workers=3):
    """{từ: đường dẫn video} → lần lượt trả về (từ, thân, hai tay, tỉ lệ khung thấy từng tay)."""
    BUILD.mkdir(exist_ok=True); model('pose_landmarker_heavy','pose_landmarker'); model('hand_landmarker','hand_landmarker')
    with Pool(workers) as p: yield from p.imap(run_safe,videos.items())
def run_safe(item):
    try: return run(item)
    except Exception as e: return item[0],None,None,str(e)
if __name__=='__main__':
    R=list(run_all(dict(a.split('=',1) for a in sys.argv[1:])))
    F=[];lab=[]
    for w,b,h,seen in R:
        print(w,len(b),'khung; thấy tay T/P',seen.round(2)); X=np.concatenate([b.reshape(len(b),-1),h.reshape(len(h),-1)],1)
        if F:
            A=F[-1]; n=9; 
            for i in range(1,n): k=i/n; k=k*k*(3-2*k); F.append(A*(1-k)+X[0]*k); lab.append('')
        F+=list(X); lab+=[w]*len(X)
    F=np.array(F); json.dump({'body':F[:,:21].reshape(-1,7,3).round(4).tolist(),'hands':F[:,21:].reshape(-1,2,21,3).round(5).tolist(),'label':lab},open(BUILD/'motion.json','w')); print('tổng',len(F),'khung',round(len(F)/30,1),'giây')
