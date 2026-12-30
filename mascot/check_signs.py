"""Cho model nhận diện của app đọc lại vị trí khớp của linh vật: từ đúng nên đứng hạng 1."""
import sys
from pathlib import Path
ROOT=Path(__file__).resolve().parent; BUILD=ROOT/"build"
sys.path.insert(0,str(ROOT.parent/'training'))
import numpy as np,json,train_body as TB
from body_features import clip_features
S=str(BUILD)+'/'; J=json.load(open(S+'joints.json')); M=json.load(open(S+'motion.json')); lab=M['label']; B0=np.array(M['body']); m=TB.JsonEncoder(str(ROOT.parent/'mobile/src/assets/vsl_model.json')); W=np.array(m.words); E3,P3=(np.array([j[k] for j in J]) for k in('E','P'))
def inv(p):
    y=np.interp(p[...,1],[-1.65,-.72,-.3,-.02,.2,.6,1.1,1.75],[-2,-1.05,-.55,0,.35,.72,1.1,1.7]); u=np.clip((y-.05)/.4,0,1); hf=u*u*(3-2*u); ax=np.abs(p[...,0]); xh=np.where(ax<.75,ax*.33/.75,.33+(ax-.75)/1.05); return np.stack([np.sign(p[...,0])*(ax/1.3*(1-hf)+xh*hf),-y],-1)
n=len(J); b=np.zeros((n,7,2)); b[:,0]=[0,-.72]; b[:,1]=[.5,0]; b[:,2]=[-.5,0]; b[:,3:5]=inv(E3); b[:,5:7]=inv(P3[:,:,0]); H=b[:,5:7][:,:,None]+(P3[...,:2]-P3[:,:,:1,:2])*[1,-1]/1.02; idle=B0[:,5:7,1]>1.2
for s in(0,1): b[idle[:,s],5+s]=[.62*(1-2*s),1.6]
H[idle]=np.nan
for w in dict.fromkeys(l for l in lab if l in set(m.words)):
    I=[i for i,l in enumerate(lab) if l==w]; q=m.predict_proba(clip_features(b[I],H[I],np.arange(len(I))*33.,1)[None])[0]; print(w,'→',[str(W[k]) for k in np.argsort(-q)[:3]],'hạng',int((q>q[list(W).index(w)]).sum())+1)
