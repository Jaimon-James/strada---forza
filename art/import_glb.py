"""Game bodies for the local cars from 3D models you supply. Local use only.

coachwork.py runs this file in its own namespace for
    blender -b --factory-startup --python art/coachwork.py -- import [0 1 2] [quick]
For each local car (local-assets/cars/index.json; or only the slots given) it
reads <id>.glb and, for the distant body, <id>_lod2.glb from forza/converted,
and writes local-assets/cars/<id>/model{,-lite}.car and model.json. All of
these are ignored by git and never built into the game. Then run
node tools/forza-to-strada.mjs so each spec uses its model.

Nothing is added to a model and no part is reshaped. Each material becomes
one of the STR1 finishes by its name (finishFor). Lamp lenses are left out so
the lit reflectors behind them show, as on the Verona cars, and so are
texture-only cards (decals, blur rings, back faces) that would otherwise draw
as solid plates. Each brake is turned to face out and set inside its wheel's
spokes; its disc rolls with the wheel and its caliper steers with the hub.
"""
import json
import re


GLB_FOLDER=ROOT/'forza'/'converted'
if 'from' in args:GLB_FOLDER=Path(args[args.index('from')+1]).resolve()
# Each Verona cockpit's roof height (as in coachwork_local.py), by the spec's cockpit.
VERONA_ROOF=(1.315,1.246,1.254)
# Each slot's design colour, name and sRGB hex: the car starts in it and it
# joins Strada's eight on that car only (motor.js ownPaint). The names are
# plain colour names. Past the list the colours start again.
DESIGN_PAINT=(('Quartz blue','#1f3d63'),('Sunset orange','#ce6f27'),('Alpine white','#e2e3e2'),
    ('Lemon','#e3d22c'),('Emerald','#1f7a3f'),('Turquoise','#2aa3a8'),('Lime','#7cab2b'),
    ('Copper','#9c4f2a'),('Royal purple','#4c2b70'),('Arctic silver','#a3acb6'),('Sky blue','#5b93cf'),
    ('Olive','#5d6233'),('Sand','#c7ad7d'),('Magenta','#a5215f'),('Mint','#8fd6a8'),
    ('Coral','#e57a68'),('Rose','#cf7f9a'),('Electric blue','#2653d6'),('Lilac','#9a78d6'))
designPaint=lambda slot:DESIGN_PAINT[slot%len(DESIGN_PAINT)]
# glTF: +Y up, the car faces +Z and its left is +X. Blender: X across (right),
# +Y forward, Z up. A proper rotation, so windings and normals keep their sense.
AXES=Matrix(((-1,0,0,0),(0,0,1,0),(0,1,0,0),(0,0,0,1)))
CORNERS=('LR','RR','LF','RF')       # the game's rim order for calipers
WINDOWS={'glassF','glassR','glassLF','glassRF','glassLR','glassRR'}
# A packet stores positions as whole 1/12000 m in 16 bits (motor.js).
REACH=32767/12000
# Outer panels: where a model with no car paint takes its colour.
PANELS=r'(body|bumper[FR]|hood|trunk|door[LR][FR]|skirt[LR]?|roof\d*|wing|wingMirror[LR]|fender\w*)$'
SUSPENSION=r'(controlArm|shock|spring|strut|upright|knuckle|wishbone|link)\w*?(LF|RF|LR|RR)$'
# Wing mirrors and their bases, however the model spells them (wing_MirrorL).
isMirror=lambda part:bool(re.match(r'wing_?mirror|mirrorbase',part,re.I))
isWingMirror=lambda part:bool(re.match(r'wing_?mirror',part,re.I))
unknown=set()


# ------------------------------------------------------------------ Reading

def readGlb(path):
    data=path.read_bytes()
    magic,_,_=struct.unpack_from('<4sII',data,0)
    if magic!=b'glTF':raise ValueError(f'{path} is not a binary glTF (.glb) file.')
    size,_=struct.unpack_from('<II',data,12)
    gltf=json.loads(data[20:20+size])
    blen,_=struct.unpack_from('<II',data,20+size)
    return gltf,memoryview(data)[28+size:28+size+blen]


KINDS={5120:'<i1',5121:'<u1',5122:'<i2',5123:'<u2',5125:'<u4',5126:'<f4'}
WIDTH={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}


def accessor(gltf,binary,i):
    a=gltf['accessors'][i]
    view=gltf['bufferViews'][a['bufferView']]
    kind=np.dtype(KINDS[a['componentType']])
    n=WIDTH[a['type']]
    size=kind.itemsize*n
    stride=view.get('byteStride') or size
    start=view.get('byteOffset',0)+a.get('byteOffset',0)
    raw=np.frombuffer(binary,np.uint8,stride*(a['count']-1)+size,start)
    rows=np.lib.stride_tricks.as_strided(raw,(a['count'],size),(stride,1))
    return np.ascontiguousarray(rows).view(kind).reshape(a['count'],n)


def nodeMatrix(node):
    if 'matrix' in node:
        m=node['matrix']
        return Matrix([m[i::4] for i in range(4)])
    x,y,z,w=node.get('rotation',(0,0,0,1))
    sx,sy,sz=node.get('scale',(1,1,1))
    return (Matrix.Translation(node.get('translation',(0,0,0)))@
            mathutils.Quaternion((w,x,y,z)).to_matrix().to_4x4()@Matrix.Diagonal((sx,sy,sz,1)))


def parts(path):
    """Every mesh primitive as (part, material, points, normals, triangles) in Blender space."""
    gltf,binary=readGlb(path)
    out=[]
    def visit(i,parent):
        node=gltf['nodes'][i]
        world=parent@nodeMatrix(node)
        if 'mesh' in node:
            mesh=gltf['meshes'][node['mesh']]
            part=re.sub(r'_a$','',node.get('name') or mesh.get('name',''))
            m=np.array(AXES@world)
            for prim in mesh['primitives']:
                if prim.get('mode',4)!=4:continue
                P=accessor(gltf,binary,prim['attributes']['POSITION']).astype(np.float64)
                T=(accessor(gltf,binary,prim['indices']).astype(np.int64).reshape(-1,3) if 'indices' in prim
                   else np.arange(len(P)).reshape(-1,3))
                T=T[(T[:,0]!=T[:,1])&(T[:,1]!=T[:,2])&(T[:,0]!=T[:,2])]
                if 'NORMAL' in prim['attributes']:
                    N=accessor(gltf,binary,prim['attributes']['NORMAL']).astype(np.float64)
                else:
                    face=np.cross(P[T[:,1]]-P[T[:,0]],P[T[:,2]]-P[T[:,0]])
                    N=np.zeros_like(P)
                    for k in range(3):np.add.at(N,T[:,k],face)
                P=P@m[:3,:3].T+m[:3,3]
                N=N@np.linalg.inv(m[:3,:3])
                N/=np.maximum(np.linalg.norm(N,axis=1,keepdims=True),1e-12)
                material=gltf['materials'][prim['material']].get('name','') if 'material' in prim else ''
                # A converter may suffix a material with the mesh it was made
                # for ("carbon|wingMirrorL_a"). The rules read the plain name;
                # a mirror merged into a door still counts as a mirror.
                material,_,origin=material.partition('|')
                if isWingMirror(origin) and not isWingMirror(part):
                    part=re.sub(r'_a$','',origin)
                out.append((part,material,P,N,T))
        for c in node.get('children',()):visit(c,world)
    for scene in gltf.get('scenes',[{'nodes':range(len(gltf['nodes']))}]):
        for i in scene['nodes']:visit(i,Matrix.Identity(4))
    return out


# ------------------------------------------------------------------ Finishes

def finishFor(part,material):
    """The STR1 finish for one material on one part, or None to leave it out."""
    m=material.lower()
    wheel,lampPart=part.startswith('wheel_'),re.match(r'(head|tail|fog)light|glass(?!(F|R|LF|RF|LR|RR)$)',part)
    if re.match(r'int_|blur_|backfacing',m) or m.endswith('_alpha') or 'alpha_custom' in m or 'embossed_alpha' in m:
        return None
    if re.search(r'gls|glass',m):
        if part in WINDOWS:return GLASS
        if lampPart:return None
        if 'red' in m:return RUBY
        if 'amber' in m:return GOLD
        return None
    if wheel:
        if re.match(r'(rim|rim\d|rim_\d|lip|outer_rim)$',m):return SILVER
        if m=='inner_rim':return ALLOY
        if re.match(r'(sidewall|scaling_text|black)$',m):return TIRE
        if re.match(r'(lug|valve)',m):return STEEL
        if 'badge' in m or 'emblem' in m:return CHROME
        if m=='hub':return DARK
    # Lit surfaces. The game lights finish 8 under braking, 9 with the lamps,
    # and 10 as a headlamp at the front or a reversing lamp at the back.
    if 'reverse' in m:return WHITE
    # A bulb lights as the lamp it sits in.
    if 'incandescent' in m:return WHITE if re.match(r'(head|fog)',part.lower()) else LED
    if 'h+br' in m or m=='hl_br':return LED
    if re.search(r'(custom_br|_brake|^brake|^br)$',m):return STOP
    if 'turn' in m or re.search(r'custom_h\+[lr]$',m):return GOLD
    # In a tail lamp, a plain reflector or the lamp's own material is its tail lamp.
    if part.startswith('tail') and (m.startswith('lbk') or re.match(r'tail(light|lamp)?(_|$)',m)):return LED
    # A headliner or headrest is trim, not a lamp.
    if re.search(r'head(?!liner|rest)|highbeam|hl_hb|projector|drl|lbk_led|lbk_standard',m):return WHITE
    if m.startswith('lbk'):
        if part.startswith(('head','fog')):return WHITE
        return CHROME
    if re.match(r'(head|fog)light.*bulbs',part.lower()):return WHITE
    if 'carpaint' in m:return PAINT
    if 'carbon' in m:return CARBON
    if 'rubber' in m:return TIRE
    if re.search(r'mirror|chrome|badge|emblem|logo',m):return CHROME
    if re.search(r'alumin|cast_|painted_allum|brass|titanium',m):return SILVER
    if re.match(r'(steel|screw|metal|gunmetal|washer)',m):return STEEL
    if re.search(r'red(?![a-z])|redstripe',m):return RED
    if 'carpet' in m:return DARK
    if re.search(r'_hgl|_sgl',m):return PIANO
    if re.match(r'(blk|black|plastic|grille|frame|zero|under|exhaust|oil|dran|bezel|outer_ridge|'
                r'keyhole|blkpaint|material__|01___)',m) or 'engine' in m:return DARK
    unknown.add(material)
    return DARK


# ------------------------------------------------------------------ Geometry

def solid(group,name,P,N,T,finish):
    me=bpy.data.meshes.new(name)
    me.from_pydata(P.tolist(),[],T.tolist())
    # Smooth faces, so the model's own normals apply at every shared corner.
    me.shade_smooth()
    me.normals_split_custom_set_from_vertices(N.tolist())
    me.materials.append(mats[finish])
    ob=bpy.data.objects.new(name,me)
    group.objects.link(ob)
    return ob


def merge(pieces):
    """Join (points, normals, triangles) pieces into one."""
    P,N,T,base=[],[],[],0
    for p,n,t in pieces:
        P.append(p);N.append(n);T.append(t+base);base+=len(p)
    return np.vstack(P),np.vstack(N),np.vstack(T)


def islands(T,count):
    """Label each triangle with its connected component (shared vertices)."""
    parent=np.arange(count)
    def root(i):
        while parent[i]!=i:
            parent[i]=parent[parent[i]];i=parent[i]
        return i
    for a,b,c in T:
        ra,rb,rc=root(a),root(b),root(c)
        parent[rb]=ra;parent[root(rc)]=ra
    return np.array([root(a) for a in T[:,0]])


def coverage(P,centre):
    """How much of a turn a piece wraps around the hub axis (X), in radians."""
    y,z=P[:,1]-centre[1],P[:,2]-centre[2]
    keep=np.hypot(y,z)>.01
    if keep.sum()<3:return 0.
    a=np.sort(np.arctan2(z[keep],y[keep]))
    gaps=np.diff(np.r_[a,a[0]+tau])
    return tau-gaps.max()


class Corner:
    """One wheel and its brake, measured in Blender space."""
    def __init__(self,name,wheel,brake):
        P=np.vstack([p for _,p,_,_ in wheel])
        lo,hi=P.min(axis=0),P.max(axis=0)
        self.name=name
        self.centre=(lo+hi)/2
        tyre=np.vstack([p for f,p,_,_ in wheel if f==TIRE] or [P])
        self.radius=float(np.hypot(tyre[:,1]-self.centre[1],tyre[:,2]-self.centre[2]).max())
        self.width=float(np.ptp(tyre[:,0]))
        self.out=1. if self.centre[0]>0 else -1.
        rims=[p for f,p,_,_ in wheel if f==SILVER]
        rim=np.vstack(rims) if rims else P
        self.rim=float(np.hypot(rim[:,1]-self.centre[1],rim[:,2]-self.centre[2]).max())
        self.wheel=wheel
        self.outside=[]
        self.rolling,self.caliper=self.fit(brake) if brake else ([],[])

    def fit(self,brake):
        c,o=self.centre,self.out
        pieces=[]                       # (finish, points, normals, triangles, material)
        for f,p,n,t,m in brake:
            label=islands(t,len(p))
            for k in np.unique(label):
                tri=t[label==k];used=np.unique(tri)
                remap=np.full(len(p),-1);remap[used]=np.arange(len(used))
                pieces.append((f,p[used],n[used],remap[tri],m))
        # A piece reaching past the rim (a duct, a line, a carrier arm) is
        # neither disc nor caliper: it stays with the body, where it sits.
        out=lambda p:float(np.hypot(p[:,1]-c[1],p[:,2]-c[2]).max())>self.rim+.02
        self.outside=[(DARK,p,n,t) for f,p,n,t,m in pieces if out(p)]
        pieces=[x for x in pieces if not out(x[1])]
        if not pieces:return [],[]
        disc=[p for f,p,n,t,m in pieces if 'rotor' in m.lower()]
        rest=[p for f,p,n,t,m in pieces if 'rotor' not in m.lower()]
        if disc and rest:
            xd=np.vstack(disc)[:,0].mean()
            # The hat and caliper bridge sit outboard of the disc. A brake
            # stored facing in is mirrored about the disc's own plane.
            if np.sign(np.vstack(rest)[:,0].mean()-xd)!=o:
                pieces=[(f,p*(-1,1,1)+(2*xd,0,0),n*(-1,1,1),t[:,::-1],m) for f,p,n,t,m in pieces]
        # Set the brake just inboard of the spokes where the caliper passes
        # behind them: the most inboard point of the rim between two thirds of
        # the disc's radius and its edge. A deep centre hub is left out.
        reach=max(float(np.hypot(p[:,1]-c[1],p[:,2]-c[2]).max()) for _,p,_,_,_ in pieces)
        face=[]
        for lo in (.65,0.):
            for f,p,_,_,m in self.wheelPieces():
                if f in (TIRE,DARK,ALLOY):continue
                r=np.hypot(p[:,1]-c[1],p[:,2]-c[2])
                band=(r>=reach*lo)&(r<reach*.95)
                if band.any():face.append((p[band,0]-c[0])*o)
            if face:break
        spokes=float(np.concatenate(face).min()) if face else 0.
        outboard=max(float(((p[:,0]-c[0])*o).max()) for _,p,_,_,_ in pieces)
        shift=(spokes-.006-outboard)*o
        pieces=[(f,p+(shift,0,0),n,t,m) for f,p,n,t,m in pieces]
        # A piece that wraps the axle rolls with the wheel. Of the rest, those
        # around the largest one form the caliper; small parts elsewhere (hat
        # bolts) roll too.
        angle=lambda p:float(np.arctan2(p[:,2].mean()-c[2],p[:,1].mean()-c[1]))
        open_=[k for k,(f,p,n,t,m) in enumerate(pieces) if coverage(p,c)<=tau*.83]
        span=None
        if open_:
            main=max(open_,key=lambda k:len(pieces[k][3]))
            p=pieces[main][1]
            span=(angle(p),coverage(p,c)/2+.35)
        def fixed(k):
            if k not in open_ or span is None:return False
            d=(angle(pieces[k][1])-span[0]+pi)%tau-pi
            return abs(d)<=span[1]
        rolling,caliper={},{}
        for k,(f,p,n,t,m) in enumerate(pieces):
            if fixed(k):caliper.setdefault(RED if 'paint' in m.lower() else STEEL,[]).append((p,n,t))
            else:rolling.setdefault(STEEL if 'rotor' in m.lower() else DARK,[]).append((p,n,t))
        return ([('31 · Brake  /  '+MATS[f][0],f,*merge(v)) for f,v in rolling.items()],
                [('32 · Caliper  /  '+MATS[f][0],f,*merge(v)) for f,v in caliper.items()])

    def wheelPieces(self):
        return [(f,p,n,t,'') for f,p,n,t in self.wheel]


def gather(path):
    body,wheels,brakes=[],{},{}
    rows=parts(path)
    # A model is painted when its body, or at least two outer panels, carry
    # car paint. Otherwise its colour goes on the outer panels' material
    # named after a colour (a two-tone body keeps its bare carbon), or else
    # on their plain carbon.
    panel=lambda part:bool(re.match(PANELS,part,re.I))
    coated={part for part,m,_,_,_ in rows if panel(part) and 'carpaint' in m.lower()}
    painted='body' in coated or len(coated)>=2
    named=lambda m:bool(re.search(r'orange|yellow|blue|green|red|white|silver|grey|gray|purple|pink',m)
                        and not re.search(r'gls|glass|lens|plastic|black|stripe|badge|emblem|logo',m))
    tinted=not painted and any(named(m.lower()) for part,m,_,_,_ in rows if panel(part))
    clipped=set()
    for part,material,P,N,T in rows:
        if np.abs(P).max()>REACH:
            clipped.add(part)
            P=np.clip(P,-REACH,REACH)
        # A brake's finishes are set when it is fitted to its wheel.
        f=DARK if part.startswith('brake_') and not re.match(r'int_|.*alpha',material.lower()) else finishFor(part,material)
        if f is None or not len(T):continue
        if not painted and panel(part) and (named(material.lower()) if tinted else material.lower()=='carbonfiber'):f=PAINT
        # The game lights finish 10 as a headlamp only ahead of 1.38 m; behind
        # that, at the front, it would read as a reversing lamp.
        if f==WHITE and P[:,1].min()>0 and P[:,1].max()<1.38:
            f=GOLD if 'marker' in part.lower() else CHROME
        # It lights the tail and brake finishes only behind 1.6 m; a stop lamp
        # ahead of that (on the roof, say) stays an unlit reflector.
        if f in (LED,STOP) and P[:,1].min()>-1.6:f=CHROME
        corner=part[-2:]
        if part.startswith('wheel_'):wheels.setdefault(corner,[]).append((f,P,N,T))
        elif part.startswith('brake_'):brakes.setdefault(corner,[]).append((f,P,N,T,material))
        else:body.append((part,f,P,N,T))
    # Brake lamps that are also the tail lamps leave a side with no tail
    # finish. The tail finish lights with the lamps and brightens under
    # braking, so that side's brake lamps take it. Each side is the lamps
    # outboard of 0.31 m, as the game reads them.
    for sign in (-1,1):
        side=[k for k,(_,f,P,_,_) in enumerate(body) if f in (LED,STOP) and P[:,0].mean()*sign>.31]
        if side and not any(body[k][1]==LED for k in side):
            for k in side:body[k]=(body[k][0],LED,*body[k][2:])
    if clipped:
        print(f'{path.name}: {", ".join(sorted(clipped))} reach past the packet\'s {REACH:.4f} m; '
              'clamped there.',flush=True)
    if not painted:
        print(f'{path.name}: no car paint on its body; its outer panels\' '
              f'{"colour-named material" if tinted else "plain carbon"} takes the colour.',flush=True)
    missing=[c for c in CORNERS if c not in wheels]
    if missing:raise ValueError(f'{path.name}: no wheel_{missing[0]} part.')
    corners={c:Corner(c,wheels[c],brakes.get(c)) for c in CORNERS}
    # A suspension part the model does not place at its wheel is placed by
    # the original game as it runs; here it would float under the car.
    def placed(part,P):
        m=re.match(SUSPENSION,part,re.I)
        return not m or float(np.hypot(*(P.mean(axis=0)-corners[m.group(2).upper()].centre)[:2]))<.6
    # A model may carry a second, alternative mirror on one side. Keep the
    # one that matches the other side's mirror, so only one is drawn.
    sides={-1:{},1:{}}
    for part,_,P,_,_ in body:
        if isWingMirror(part):sides[1 if P[:,0].mean()>0 else -1].setdefault(part,[]).append(P)
    for sign in (-1,1):
        mine,other=sides[sign],sides[-sign]
        if len(mine)>1 and len(other)==1:
            ref=np.vstack(next(iter(other.values()))).mean(axis=0)*(-1,1,1)
            keep=min(mine,key=lambda k:float(np.linalg.norm(np.vstack(mine[k]).mean(axis=0)-ref)))
            spare={k for k in mine if k!=keep}
            print(f'{path.name}: left out {", ".join(sorted(spare))}, a second mirror beside {keep}.',flush=True)
            body=[b for b in body if b[0] not in spare]
    loose=sorted({part for part,_,P,_,_ in body if not placed(part,P)})
    if loose:
        print(f'{path.name}: left out {", ".join(loose)}, not at their wheels.',flush=True)
        body=[b for b in body if placed(b[0],b[2])]
    return body,corners


def mirrored(pieces):
    """Pieces reflected to the car's other side (X), with windings reversed."""
    return [(label,f,P*(-1,1,1),N*(-1,1,1),T[:,::-1]) for label,f,P,N,T in pieces]


def squareAxles(corners,spec,name):
    """The game sets each axle's wheels symmetrically. Where a model's two
    sides disagree, keep the one nearer the spec's track and mirror it."""
    track=spec.get('dimensions',{}).get('track',{})
    for left,right,key in (('LF','RF','front'),('LR','RR','rear')):
        a,b=corners[left],corners[right]
        gap=abs(abs(a.centre[0])-abs(b.centre[0]))
        if gap<=.02:continue
        target=track.get(key,0)/2
        good,bad=(a,b) if not target or abs(abs(a.centre[0])-target)<=abs(abs(b.centre[0])-target) else (b,a)
        print(f'{name}: wheel {bad.name} sits {gap:.3f} m off wheel {good.name} across the car; '
              f'using {good.name}{f" (nearer the spec track, {target:.3f} m)" if target else ""}, mirrored.',flush=True)
        bad.centre=good.centre*(-1,1,1)
        bad.out=-good.out
        bad.caliper,bad.rolling=mirrored(good.caliper),mirrored(good.rolling)
        bad.outside=[(f,P*(-1,1,1),N*(-1,1,1),T[:,::-1]) for f,P,N,T in good.outside]
        bad.wheel=[(f,P*(-1,1,1),N*(-1,1,1),T[:,::-1]) for f,P,N,T in good.wheel]


# ------------------------------------------------------------------ Sidecar

def planeAt(pieces,axis,h,select):
    """Points where the panes cross the plane at height h (Blender Z)."""
    hits=[]
    for P,T in pieces:
        a,b,c=P[T[:,0]],P[T[:,1]],P[T[:,2]]
        for u,v in ((a,b),(b,c),(c,a)):
            s=(u[:,2]-h)*(v[:,2]-h)<0
            if s.any():
                k=((h-u[s,2])/(v[s,2]-u[s,2]))[:,None]
                hits.append(u[s]+(v[s]-u[s])*k)
    if not hits:return None
    H=np.vstack(hits)
    H=H[select(H)]
    return H if len(H) else None


def cabinFrom(body,H):
    panes=lambda names:[(P,T) for part,f,P,N,T in body if part in names and f==GLASS]
    screen,back,side=panes({'glassF'}),panes({'glassR'}),panes({'glassLF','glassRF'})
    if not (screen and back and side):return None
    centre=lambda X:np.abs(X[:,0])<.15
    def along(pieces,h,front):
        X=planeAt(pieces,1,h,centre)
        return None if X is None else float(X[:,1].max() if front else X[:,1].min())
    sideY=float(np.mean([P[:,1].mean() for P,_ in side]))
    def width(h):
        X=planeAt(side,0,h,lambda X:np.abs(X[:,1]-sideY)<.12)
        return None if X is None else float(np.abs(X[:,0]).max())
    lo=max(min(P[:,2].min() for P,_ in side),.7)
    probe=lambda fn:next((h for h in (1.,.98,.96,.94,.92,.9) if fn(h-.05) is not None and fn(h+.05) is not None),None)
    hs,hf=probe(width),probe(lambda h:along(screen,h,True))
    hr=probe(lambda h:along(back,h,False))
    if None in (hs,hf,hr):return None
    # Extrapolate each pane's line to 1 m, as the Verona panes are measured.
    w0,w1=width(hs-.05),width(hs+.05)
    f0,f1=along(screen,hf-.05,True),along(screen,hf+.05,True)
    b0,b1=along(back,hr-.05,False),along(back,hr+.05,False)
    r=lambda v:round(v,4)
    sill=float(min(P[np.abs(P[:,1]-sideY)<.12,2].min() for P,_ in side if (np.abs(P[:,1]-sideY)<.12).any()))
    return {
        'rail':[r(w0+(w0-w1)/.1*(hs-.05-1.)*-1),r((w0-w1)/.1),r(H-.075),r(sill)],
        'rake':[r(f0+(f0-f1)/.1*(hf-.05-1.)*-1),r(-(b0+(b1-b0)/.1*(1.-hr+.05))),r((f0-f1)/.1),r((b1-b0)/.1)],
    }


def outlets(body):
    """Where the exhaust's openings are: [x, y, z, radius] in the game's body
    frame (x across, y up, +z behind), for the afterfire's flames, with a
    fifth value of 1 for pipes that open upwards. They are the ends of the
    model's exhaust part, grouped across the car: the rearmost ends, or the
    highest ones when the pipes leave through the bodywork well ahead of the
    tail."""
    P=[P for part,f,P,N,T in body if re.match(r'exhaust',part,re.I)]
    if not P:return []
    P=np.vstack(P)
    tail=-min(B[:,1].min() for _,_,B,_,_ in body)
    up=-P[:,1].min()<tail-.45 and P[:,2].max()>.7
    # Blender space: y forward, z up. Along the way out of the pipe:
    out_axis,sign=(2,1) if up else (1,-1)
    reach=(P[:,out_axis]*sign).max()
    tip=P[P[:,out_axis]*sign>reach-.12]
    tip=tip[np.argsort(tip[:,0])]
    # A gap of 5 cm across the car separates one pipe from the next.
    cuts=np.nonzero(np.diff(tip[:,0])>.05)[0]+1
    out=[]
    for g in np.split(tip,cuts):
        end=g[g[:,out_axis]*sign>(g[:,out_axis]*sign).max()-.03]
        lo,hi=end.min(axis=0),end.max(axis=0)
        c=(lo+hi)/2
        across=hi[1]-lo[1] if up else hi[2]-lo[2]
        radius=float(np.clip((hi[0]-lo[0]+across)/4,.02,.15))
        height=hi[2] if up else c[2]
        behind=-c[1] if up else -lo[1]
        o=[round(float(c[0]),4),round(float(height),4),round(float(behind),4),round(radius,4)]
        out.append(o+[1] if up else o)
    return out[:8]


def describe(folder,spec,slot,body,corners,packetHeader):
    r=lambda v:round(float(v),4)
    rear,front=corners['RR'],corners['RF']
    hubR=(abs(corners['RR'].centre[0])+abs(corners['LR'].centre[0]))/2
    hubF=(abs(corners['RF'].centre[0])+abs(corners['LF'].centre[0]))/2
    R=(corners['RR'].centre[1]+corners['LR'].centre[1])/2
    F=(corners['RF'].centre[1]+corners['LF'].centre[1])/2
    shell=[(part,P) for part,f,P,N,T in body]
    allP=np.vstack([P for _,P in shell])
    bodyOnly=np.vstack([P for part,P in shell if not isMirror(part)])
    # The roof: the highest bodywork over the middle of the car, a glass roof
    # included. Mirrors and antennas are not roof.
    middle=[P[(np.abs(P[:,0])<.1)&(np.abs(P[:,1])<.4)] for part,P in shell
            if not isMirror(part) and 'antenna' not in part.lower()]
    middle=[P for P in middle if len(P)]
    roof=np.vstack([P for part,P in shell if part=='body'] or [bodyOnly])
    H=float(max(P[:,2].max() for P in middle)) if middle else float(roof[:,2].max())
    mirrors=[P for part,P in shell if isWingMirror(part)]
    info={
        'design':f"{spec.get('displayName',folder.name)} model",
        'source':'model',
        'hubOffset':r(hubR),'frontHub':r(hubF),
        'frontAxle':r(-F),'rearAxle':r(-R),
        'nose':r(allP[:,1].max()),'tail':r(-allP[:,1].min()),
        'halfWidth':r(np.abs(bodyOnly[:,0]).max()),'height':r(H),
        'wheel':{'rim':r(rear.rim),'tyreHalf':r(rear.width/2),'frontWidthScale':r(front.width/rear.width)},
        'cockpitDrop':r(max(0.,VERONA_ROOF[spec.get('cockpit',min(slot,2))]-H)),
        'paint':dict(zip(('name','hex'),designPaint(slot))),
    }
    cabin=cabinFrom(body,H)
    if cabin:info['cabin']=cabin
    pipes=outlets(body)
    if pipes:info['exhaust']=pipes
    if mirrors:
        M=np.vstack(mirrors)
        z0,z1,y0,y1=M[:,2].min()-.01,M[:,2].max()+.01,M[:,1].min()-.01,M[:,1].max()+.01
        # The game breaks off whatever lies beyond the housing's inner edge in
        # this box, so start it just outside the bodywork the box takes in.
        others=np.vstack([P for part,P in shell if not isMirror(part)])
        inside=(others[:,2]>=z0)&(others[:,2]<=z1)&(others[:,1]>=y0)&(others[:,1]<=y1)
        bodyX=float(np.abs(others[inside,0]).max()) if inside.any() else 0.
        x0=max(float(np.abs(M[:,0]).min())-.01,bodyX+.004)
        caught=int((np.abs(others[inside,0])>x0).sum())
        info['housing']=[r(x0),r(z0),r(z1),r(-y1),r(-y0)]
        held=int((np.abs(M[:,0])>x0).sum())
        print(f'{folder.name}: mirror housing from {x0:.3f} m holds {held} of {len(M)} mirror vertices '
              f'and {caught} of the body\'s',flush=True)
    (folder/'model.json').write_text(json.dumps(info,indent=1)+'\n',encoding='utf-8')
    return info


# ------------------------------------------------------------------ Build

def buildModel(slot,entryId,low):
    global mats,lod,D
    lod=low
    folder=ROOT/'local-assets'/'cars'/entryId
    spec=json.loads((folder/'spec.json').read_text(encoding='utf-8'))
    source=GLB_FOLDER/(entryId+('_lod2' if low else '')+'.glb')
    if low and not source.exists():source=GLB_FOLDER/(entryId+'.glb')
    if not source.exists():raise FileNotFoundError(f'{source} not found.')
    name,hexa=designPaint(slot)
    D={'name':spec.get('displayName',entryId)+' model','paint':name,
       'lacquer':tuple((int(hexa[i:i+2],16)/255)**2.2 for i in (1,3,5))}
    mats=make_materials(slot)
    body,corners=gather(source)
    squareAxles(corners,spec,source.name)
    outside=[(f'brake_{k} outside',f,P,N,T) for k in CORNERS for f,P,N,T in corners[k].outside]
    if outside:print(f'{entryId}: {len(outside)} brake pieces reach past the rim and stay with the body.',flush=True)
    body=body+outside
    root=collection(D['name']+(' LOD' if low else ''),scene.collection)
    shell=collection('Body',root)
    # One object per finish, paint last so the caliper island starts cleanly.
    order=sorted({f for _,f,_,_,_ in body},key=lambda f:(f==PAINT,f))
    for f in order:
        P,N,T=merge([(P,N,T) for _,g,P,N,T in body if g==f])
        solid(shell,f'{f:02d} · {MATS[f][0]}',P,N,T,f)
    master=corners['RR']
    c=master.centre
    if low:
        # The distant body has no steering calipers; they ride on the body.
        for k in CORNERS:
            for label,f,P,N,T in corners[k].caliper:solid(shell,label,P,N,T,f)
    else:
        for k in CORNERS:
            for label,f,P,N,T in corners[k].caliper:solid(shell,label+' '+k,P,N,T,f)
    wheels=collection('Wheel master',root)
    for f,P,N,T in master.wheel:solid(wheels,f'30 · Wheel  /  {MATS[f][0]}',P-c,N,T,f)
    for label,f,P,N,T in master.rolling:solid(wheels,label,P-c,N,T,f)
    out=folder/('model%s.car'%('-lite' if low else ''))
    if low:
        # The distant body shares the full model's hard points: the game and
        # the spec place both by the same hub, wheel sizes, axles and tail.
        full=folder/'model.car'
        if not full.exists():raise FileNotFoundError(f'{full} not found: build the full model first.')
        head=full.read_bytes()[4:28]
    else:
        R=(corners['RR'].centre[1]+corners['LR'].centre[1])/2
        F=(corners['RF'].centre[1]+corners['LF'].centre[1])/2
        tail=min(P[:,1].min() for _,_,P,_,_ in body)
        hub=(abs(corners['RR'].centre[0])+abs(corners['LR'].centre[0]))/2
        # The spec's tyre radii set the ride height the game simulates; the
        # model's own tyres are drawn as they are.
        tyres=spec.get('tyres',{})
        wr=tyres.get('rear',{}).get('radius',master.radius)
        wf=tyres.get('front',{}).get('radius',corners['RF'].radius)
        for k,model,want in (('rear',master.radius,wr),('front',corners['RF'].radius,wf)):
            if abs(model-want)>.005:
                print(f'{entryId}: the model\'s {k} tyre radius {model:.3f} m differs from the spec\'s {want:.3f} m.',flush=True)
        head=struct.pack('<6f',hub,wr,wf,-R,-F,-tail)
    data=b'STR1'+head+packet(shell)+packet(wheels)
    out.write_bytes(data)
    print(f'{entryId}: wrote {out.name} from {source.name}',flush=True)
    if not low:
        info=describe(folder,spec,slot,body,corners,data)
        print(f'{entryId}: rear hub {info["hubOffset"]} m, axles {info["frontAxle"]} / {info["rearAxle"]} m, '
              f'wheels {master.radius:.3f} / {corners["RF"].radius:.3f} m, roof {info["height"]} m, '
              f'window planes {"measured" if "cabin" in info else "not found (slot cockpit panes)"}',flush=True)
        for k in CORNERS:
            print(f'  {k}: {len(corners[k].rolling)} rolling brake pieces, {len(corners[k].caliper)} caliper pieces',flush=True)
    for ob in list(root.all_objects):
        me=ob.data
        bpy.data.objects.remove(ob,do_unlink=True)
        bpy.data.meshes.remove(me)
    for group in (wheels,shell,root):bpy.data.collections.remove(group)


def refreshOutlets(entryId):
    """Only measure the exhaust outlets into an existing model.json."""
    folder=ROOT/'local-assets'/'cars'/entryId
    side=folder/'model.json'
    if not side.exists():
        print(f'{entryId}: no model.json; build the model first.',flush=True)
        return
    body,_=gather(GLB_FOLDER/(entryId+'.glb'))
    info=json.loads(side.read_text(encoding='utf-8'))
    pipes=outlets(body)
    if pipes:info['exhaust']=pipes
    else:info.pop('exhaust',None)
    side.write_text(json.dumps(info,indent=1)+'\n',encoding='utf-8')
    print(f'{entryId}: {len(pipes) or "no"} exhaust outlets',flush=True)


index=json.loads((ROOT/'local-assets'/'cars'/'index.json').read_text(encoding='utf-8'))['cars']
wanted={int(a) for a in args if a.isdigit()}
for entry in sorted(index,key=lambda e:e['slot']):
    if wanted and entry['slot'] not in wanted:continue
    if 'outlets' in args:
        refreshOutlets(entry['id'])
        continue
    if 'low' not in args:buildModel(entry['slot'],entry['id'],False)
    if 'body' not in args:buildModel(entry['slot'],entry['id'],True)
if unknown:print('Materials with no rule, drawn as DARK:',', '.join(sorted(unknown)),flush=True)
