"""Hai tay chạm nhau: ghi rõ tay nào nằm trên cho từng từ, rồi tách vừa đủ để chạm mà không xuyên."""
import json,numpy as np
from scipy.ndimage import gaussian_filter1d,maximum_filter1d
from pathlib import Path
ROOT=Path(__file__).resolve().parent; BUILD=ROOT/"build"
F=[[1,2,3,4],[5,6,7,8],[9,10,11,12],[13,14,15,16],[17,18,19,20]]; LEN=[[.135,.115,.09],[.165,.11,.088],[.18,.118,.092],[.168,.11,.088],[.135,.088,.075]]
# trên = 1: tay phải người ký (bên trái hình) nằm trên. phẳng: cả hai bàn tay duỗi, một úp một ngửa.
RULE={'xin lỗi':dict(top=1,dir=(0,1,.12),flat=True),'ốm đau':dict(top=1,dir=(0,1,.3),flat=False)}
def flat(p,up,side):
    w=p[0]; d=(p[9]-w)*[1,.12,1]; d/=np.linalg.norm(d); d=d+np.array([-.55*side,0,.45]); d[1]*=.3; d/=np.linalg.norm(d); n=np.array([0,1.,0])*up; n-=d*(n@d); n/=np.linalg.norm(n); u=np.cross([0,1.,0],d); u-=n*(u@n); u/=np.linalg.norm(u)  # tay phải úp và tay trái ngửa: ngón cái đều về +x
    q=p.copy()
    for f,(b,lat) in enumerate(zip((.13,.34,.355,.34,.31),(.1,.115,.04,-.035,-.105))):
        a=w+d*b+u*lat; q[F[f][0]]=a
        for j in range(3):
            e=d+(u*(.9-.2*j) if f==0 else u*(.1,.02,-.05,-.12)[f-1])-n*(.05*j)+(np.array([0,.55,0]) if f==0 and up<0 else 0); a=a+e/np.linalg.norm(e)*LEN[f][j]; q[F[f][j+1]]=a
    return q
def pts(p):
    o=[];r=[]
    for f in F:
        for a,b in zip(f[:-1],f[1:]):
            for t in(0,.33,.67,1): o.append(p[a]*(1-t)+p[b]*t); r.append(.053)
    for k in(5,9,13,17):
        for t in(.0,.25,.5,.75,1): o.append(p[0]*(1-t)+p[k]*t); r.append(.07)
    o.append(p[1]);r.append(.062); return np.array(o),np.array(r)

def gaps(a,ra,b,rb,u,v0=.7):
    """Phải dời hai tay ra xa bao nhiêu theo hướng u thì hết đâm vào nhau."""
    need=ra[:,None]+rb[None]-.012
    for v in np.arange(v0,-.001,-.01):
        if (np.linalg.norm(a[:,None]+u*v-b[None],axis=-1)<need).any(): return v+.01
    return 0.
def guess(P,I):
    """Từ chưa ghi luật: thử vài hướng tách, lấy hướng ít phải dời nhất."""
    best=None
    for T in(0,1):
        for d in((0,0,1),(0,1,.3),(0,.5,1),(1-2*T,0,.2)):
            u=np.array(d,float); u/=np.linalg.norm(u); c=sum(gaps(*pts(P[i,T]),*pts(P[i,1-T]),u) for i in I[::3])
            if best is None or c<best[0]-1e-6: best=(c,dict(top=T,dir=d,flat=False))
    return best[1]
def resolve(P,B,lab,auto=False):
    """P: khớp hai tay [khung, 2, 21, 3], B: thân người. Sửa P tại chỗ, trả về số khung còn xuyên tay."""
    win=lambda w,g=3:gaussian_filter1d(np.array([l==w for l in lab],float),g)
    for w in dict.fromkeys(l for l in lab if l):
        W=win(w); I=[i for i in range(len(lab)) if W[i]>.01]; R=RULE.get(w)
        if R is None:
            if not auto: continue
            R=guess(P,I)
        T=R['top']; u=np.array(R['dir'],float); u/=np.linalg.norm(u); near=np.zeros(len(lab))
        for i in I: near[i]=np.clip((1.15-np.linalg.norm(P[i,0,[0,9]].mean(0)-P[i,1,[0,9]].mean(0)))/.45,0,1)*np.clip((1.12-B[i,5:7,1].max())/.15,0,1)
        near=gaussian_filter1d(near,3)
        if R['flat']:
            for i in I:
                for s in(0,1): k=near[i]*W[i]; k=k*k*(3-2*k); side=-1 if s else 1; P[i,s]=P[i,s]*(1-k)+flat(P[i,s],-1 if s==T else 1,side)*k
        t=np.zeros(len(lab))
        for i in I: t[i]=gaps(*pts(P[i,T]),*pts(P[i,1-T]),u)
        # chỉ dùng khi hai tay thật sự gần nhau; nâng trước rồi giữ mượt
        t=gaussian_filter1d(maximum_filter1d(t,7),2.6)
        P[:,T]+=(u*t[:,None]*.6)[:,None]; P[:,1-T]-=(u*t[:,None]*.4)[:,None]; print(w,'độ tách lớn nhất %.2f'%t.max())
    bad=0
    for i in range(len(P)):
        a,ra=pts(P[i,0]); b,rb=pts(P[i,1]); bad+=(np.linalg.norm(a[:,None]-b[None],axis=-1)<ra[:,None]+rb[None]-.04).any()
    return int(bad)
if __name__=='__main__':
    D=str(BUILD)+'/'; J=json.load(open(D+'joints.json')); M=json.load(open(D+'motion.json')); P=np.array([j['P'] for j in J]); bad=resolve(P,np.array(M['body']),M['label'])
    for j,q in zip(J,P): j['P']=q.tolist()
    json.dump(J,open(D+'joints.json','w')); print('khung còn xuyên tay:',bad)
