"""Nặn linh vật thành lưới 3D cho từng khung hình (hàm khoảng cách + marching cubes): thân, quần áo, bàn tay."""
import numpy as np,json,sys,os
from skimage.measure import marching_cubes
from scipy.ndimage import map_coordinates
from pathlib import Path
ROOT=Path(__file__).resolve().parent; BUILD=ROOT/"build"
S=str(BUILD)+'/'; J=json.load(open(S+'joints.json')) if os.path.exists(S+'joints.json') else []; os.makedirs(S+'m',exist_ok=True)
smin=lambda a,b,k:(lambda h:np.minimum(a,b)-h*h*h*k/6)(np.maximum(k-np.abs(a-b),0)/k)
def grid(lo,hi,h): ax=[np.arange(l,u+h,h,dtype=np.float32) for l,u in zip(lo,hi)]; return np.stack(np.meshgrid(*ax,indexing='ij'),-1),np.array(lo),h
def cap(p,a,b,ra,rb):
    a,b=np.float32(a),np.float32(b); d=b-a; t=np.clip(((p-a)@d)/max(d@d,1e-9),0,1); q=p-a-t[...,None]*d; return np.sqrt((q*q).sum(-1))-(ra+(rb-ra)*t)
def ell(p,c,r): q=(p-np.float32(c))/np.float32(r); k=np.sqrt((q*q).sum(-1)); return (k-1)*min(r)
def pits(p):
    # lõm vỏ lạc: thưa, nông, mềm; mặt để trơn
    th=np.arctan2(p[...,2],p[...,0]); y=p[...,1]; n=13; u=((th/(2*np.pi)+1)*n+.13*np.sin(2.7*y+2*th))%n; c=np.floor(u); row=(y+2)*2.15+(c%2)*.5; ri=np.floor(row)
    fx,fy=np.abs(u-c-.5)*2,np.abs(row-ri-.5)*2; q=np.clip(1.05-(fx**2.4+(fy*1.02)**2.4)**(1/2.4),0,.6)/.6; q=q*q*(3-2*q); f=np.hypot(p[...,0]/.78,(y-.44)/.6); m=np.where(p[...,2]>0,np.clip((f-.8)/.35,0,1),1); return q*m*np.clip((1.05-y)*2.5,0,1)*np.clip((y+1.45)*3,0,1)
G,LO,H=grid((-2,-2.08,-1.2),(2,1.86,1.55),.025)
Z=G*np.float32([1,1,1.06]); B=smin(ell(Z,(0,.52,0),(.74,.8,.73)),ell(Z,(0,-.5,0),(.83,.78,.8)),1.0)
P0=np.zeros(B.shape,np.float32)
SB=B.copy()
L=None
for s in(-1,1):
    leg=smin(cap(G,(.37*s,-1.0,0),(.42*s,-1.76,.03),.3,.2),ell(G,(.45*s,-1.85,.15),(.28,.19,.38)),.16); L=leg if L is None else np.minimum(L,leg)
B=np.maximum(smin(B,L,.16),-1.98-G[...,1])
Y=G[...,1]; smax=lambda a,b,k:-smin(-a,-b,k)
band=lambda d,y0,off,r,til=0.:np.sqrt((d-off)**2+(Y-y0+til*G[...,2])**2)-r
SHORT=smax(smax(B-.035,Y+.84,.03),-1.5-Y,.05); HEM=band(B,-1.47,.045,.052); WAIST=band(SB,-.82,.045,.075)
COLLAR=band(SB,.09,.055,.115,.13); SOLE=np.maximum(np.maximum(B-.035,Y+1.86),-1.99-Y); SHOE=smax(B-.025,Y+1.72,.04); SOCK=band(B,-1.7,.012,.045)
STR=None
for q in(-1,1):
    d=np.minimum(cap(G,(.13*q,.0,.86),(.17*q,-.3,.885),.026,.026),cap(G,(.17*q,-.3,.885),(.172*q,-.37,.888),.04,.036)); STR=d if STR is None else np.minimum(STR,d)
SKIN,HOOD,NAVY,WHITE,TRIM,SOLEC=[np.array(q) for q in((226,184,92),(50,66,104),(136,96,66),(240,230,210),(42,56,90),(142,92,62))]
HL=.99+.13*G[...,2]+.07*G[...,0]  # vành mũ: trước cao sau thấp, lệch nhẹ sang một bên
BEANIE=smax(smin(SB-.075,ell(G,(.03,1.2,-.05),(.5,.32,.5)),.25),HL-Y,.04); BRIM=np.sqrt(((SB-.075)*1.05)**2+((Y-HL)*.72)**2)-.085
pq=(G-np.float32((.06,1.6,-.05))); pr=np.sqrt((pq*pq).sum(-1)); pd=pq/np.maximum(pr,1e-3)[...,None]; POM=pr-.165-.016*np.sin(19*pd[...,0]+3*pd[...,1])*np.sin(17*pd[...,1]+1)*np.sin(18*pd[...,2]+2)
RUST=np.array((166,76,56)); LEA=np.array((112,70,44))
STRAP=smax(np.abs((Y+.33+1.02*G[...,0])/1.43)-.05,np.abs(SB-.075)-.03,.03); STRAP=np.maximum(STRAP,Y-.02)
X_=np.abs(G[...,0]); POCK=smax(smax(SB-.082,X_-.36-.25*(-.42-Y),.05),np.maximum(Y+.4,-.73-Y),.05); POCK=np.where(G[...,2]>0,POCK,9.)
def curve(S0,E,w,n=18):
    p=[np.array(S0)*2-np.array(S0)*.5-np.array(E)*.5]; C=[S0,E,w]; # Bezier mềm, không gãy khuỷu
    S0,E,w=map(np.array,C); t=np.linspace(0,1,n)[:,None]; c=E+(E-(S0+w)/2)*.3; return (1-t)**2*S0+2*t*(1-t)*c+t*t*w
F=[[1,2,3,4],[5,6,7,8],[9,10,11,12],[13,14,15,16],[17,18,19,20]]; RF=[[.062,.058,.053],[.053,.051,.047],[.054,.052,.048],[.053,.051,.047],[.048,.046,.043]]
TAN,PINK=np.array([28,182,196]),np.array([240,230,210]); lin=lambda c:(np.array(c)/255)**2.2
def out(D,LO,h):
    v,f,_,_=marching_cubes(D,0); g=[map_coordinates(a,v.T,order=1) for a in np.gradient(D)]; n=np.stack(g,1); n/=np.linalg.norm(n,axis=1,keepdims=True)+1e-9; return v,(v*h+LO).astype(np.float32),n.astype(np.float32),f.astype(np.uint32)
ss=lambda a,b,q:(lambda t:t*t*(3-2*t))(np.clip((q-a)/(b-a),0,1))
def glove(x,P):
    d=P[9]-P[0]; d=d/(np.linalg.norm(d)+1e-9); return ss(-.17,-.11,(x-P[0])@d)
def box(a,b,m=.8): lo=np.maximum(((np.minimum(a,b)-m-LO)/H).astype(int),0); hi=((np.maximum(a,b)+m-LO)/H).astype(int)+1; return tuple(slice(l,u) for l,u in zip(lo,hi))
SAGE,SAND=np.array((123,150,123)),np.array((205,186,152)); ring=lambda d,t,r:np.sqrt(d*d+t*t)-r
TORSO=smax(SB-.05,Y-.07,.03); NECKLINE=ring(SB-.045,Y-.06,.034)
STILL=[(np.minimum(SHORT,band(B,-1.47,.04,.034)),SAND,3),(np.minimum(SHOE,SOCK),WHITE,0),(SOLE,SOLEC,0),(STRAP,LEA,0),(np.minimum(BEANIE,BRIM),RUST,2),(POM,WHITE,1)]  # không đổi theo khung hình
STILL_MIN=np.min([q[0] for q in STILL],0)
def run(i):
    j=J[i]; arm=np.full(B.shape,9.,np.float32); sleeve=arm.copy(); hem=arm.copy(); arms=[]
    for s in(0,1):
        P=np.array(j['P'][s]); C=curve(j['S'][s],j['E'][s],P[0]); n=len(C); u=np.linspace(0,1,n); R=np.interp(u,[0,.45,1],[.25,.18,.145]); RS=np.interp(u,[0,.45],[.33,.275]); arms.append((P,C,R)); acc=np.r_[0,np.cumsum(np.linalg.norm(np.diff(C,axis=0),axis=1))]
        for k in range(n-2):
            sl=box(C[k],C[k+1]); arm[sl]=np.minimum(arm[sl],cap(G[sl],C[k],C[k+1],R[k],R[k+1]))
        m=max(2,int(np.searchsorted(acc,.42))); d=C[m]-C[m-1]; d=d/np.linalg.norm(d); sl=box(C[:m+1].min(0),C[:m+1].max(0),.7); g=G[sl]; t=(g-np.float32(C[m]))@np.float32(d); q=np.full(g.shape[:3],9.,np.float32)
        for k in range(m+1): q=np.minimum(q,cap(g,C[k],C[k+1],RS[k],RS[k+1]))
        near=np.linalg.norm(g-np.float32(C[m]),axis=-1)<.55; sleeve[sl]=np.minimum(sleeve[sl],smax(q,np.where(near,t,-9.),.03)); hem[sl]=np.minimum(hem[sl],np.where(near,ring(q+.004,t+.01,.022),9.))
    shirt=np.minimum(np.minimum(smax(smin(TORSO,sleeve,.2),-.86-Y,.04),NECKLINE),hem)
    solids=[(smin(B,arm,.14),SKIN,0),(shirt,SAGE,6),*STILL]; D=np.minimum(np.minimum(solids[0][0],shirt),STILL_MIN); at=lambda a,x:map_coordinates(a,((x-LO)/H).T,order=1,mode="nearest"); reach=np.minimum(arm,sleeve)
    parts=[]
    for a,dye,kd in solids:
        v,x,nn,f=out(a,LO,H); f=f[(at(D,x)[f]>-.07).any(1)]; q,f=np.unique(f,return_inverse=True); x,nn,f=x[q],nn[q],f.reshape(-1,3).astype(np.uint32); ao=1.
        for q,wq in((.06,.3),(.16,.4),(.34,.35)): ao=ao-wq*np.clip(1-at(D,x+nn*q)/q,0,1)
        parts.append((x,nn,lin(dye)*np.clip(ao,.25,1)[:,None]**np.array([.9,1.05,1.15]),f,np.full(len(x),float(kd)),np.clip((at(SB,x)-at(reach,x))/.12+.5,0,1) if kd in(0,6) else np.zeros(len(x))))
    o=0; I=[]
    for q in parts: I.append(q[3]+o); o+=len(q[0])
    x,nn,c,kd,aw=[np.concatenate([q[k] for q in parts]) for k in(0,1,2,4,5)]; f=np.concatenate(I); dw=np.full(len(x),9.)
    V=[x];N=[nn];Cc=[c];I=[f];Kd=[kd];Aw=[aw];Dw=[dw];o=len(x)
    for P,C,R in arms:
        g,lo,h=grid(P.min(0)-.17,P.max(0)+.17,.0125); 
        palm=None
        for m in(5,9,13,17): d=cap(g,P[0],P[m]*.97+P[0]*.03,.08,.06); palm=d if palm is None else smin(palm,d,.06)
        palm=smin(palm,cap(g,P[0],P[1],.075,.064),.06); k=len(C); 
        for q in range(k-7,k-1): palm=smin(palm,cap(g,C[q],C[q+1],R[q],R[q+1]),.05)
        fs=[]
        for a,rr in zip(F,RF):
            d=None
            for q in range(3): e=cap(g,P[a[q]],P[a[q+1]],rr[q],rr[min(2,q+1)]); d=e if d is None else np.minimum(d,e)
            fs.append(d)
        D=palm
        for d in fs: D=smin(D,d,.022)
        # khe giữa các ngón: chỗ hai ngón sát nhau lõm nhẹ xuống để đọc rõ từng ngón
        st=np.sort(np.stack(fs),0); cr=np.exp(-((st[1]-st[0])/.014)**2)*(st[0]<.045)*np.clip((palm+.005)/.025,0,1); D=D+.016*cr
        v,x,nn,f=out(D,lo,h); c=np.tile(lin((244,216,148) if P is arms[1][0] else SKIN),(len(x),1))*(1-np.array([.5,.55,.6])*map_coordinates(cr,v.T,order=1)[:,None]); ao=1.
        for q,wq in((.03,.4),(.075,.4)): ao=ao-wq*np.clip(1-map_coordinates(D,((x+nn*q-lo)/h).T,order=1,mode="nearest")/q,0,1)
        c=c*np.clip(ao,.3,1)[:,None]**np.array([.9,1.05,1.2]); Kd.append(np.full(len(x),4.));Aw.append(np.zeros(len(x)));Dw.append(np.full(len(x),9.)); V.append(x);N.append(nn);Cc.append(c);I.append(f+o);o+=len(x)
    V,N,Cc,I=np.concatenate(V),np.concatenate(N),np.concatenate(Cc),np.concatenate(I)
    with open(S+f'm/{i:04d}.bin','wb') as fh: fh.write(np.uint32([len(V),I.size]).tobytes()+V.astype('f4').tobytes()+N.astype('f4').tobytes()+Cc.astype('f4').tobytes()+np.concatenate(Kd).astype('f4').tobytes()+np.concatenate(Aw).astype('f4').tobytes()+np.concatenate(Dw).astype('f4').tobytes()+I.astype('u4').tobytes())
    return len(V)
def front():
    # độ sâu mặt trước thân, để gắn mắt miệng vừa khít
    fx=np.arange(-.9,.901,.02); fy=np.arange(-.3,1.21,.02); zs=np.arange(1.3,0,-.004); q=np.stack(np.meshgrid(fx,fy,zs,indexing='ij'),-1); val=map_coordinates(SB,((q-LO)/H).reshape(-1,3).T,order=1).reshape(q.shape[:3]); k=np.maximum((val<0).argmax(2),1); I,K=np.indices(k.shape); a,b=val[I,K,k-1],val[I,K,k]; from scipy.ndimage import gaussian_filter
    zf=gaussian_filter(np.where((val<0).any(2),zs[k-1]-.004*a/np.maximum(a-b,1e-6),0),1.5); json.dump({'x0':-.9,'y0':-.3,'h':.02,'nx':len(fx),'ny':len(fy),'z':zf.round(5).ravel().tolist()},open(S+'front.json','w'))
if __name__=='__main__':
    front()
    from multiprocessing import Pool
    L=[int(x) for x in sys.argv[1].split(',')] if len(sys.argv)>1 else range(len(J))
    import time; t=time.time()
    with Pool(4) as p: r=p.map(run,L,chunksize=1)
    print(len(r),'khối, đỉnh TB',int(np.mean(r)),round(time.time()-t),'s')
