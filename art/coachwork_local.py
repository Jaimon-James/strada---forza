"""Original Verona bodies for the local cars in slots 0 to 2.

coachwork.py runs this file in its own namespace when it builds designs 3 to 5,
so every helper there (curve, smooth, grid, onEnd, onTop, ...) is available.

Each design is a new Strada-style shape. Only the package comes from the car in
the slot: length, width, height, axle positions, track and tyre sizes, read from
local-assets/cars/<id>/spec.json at build time. Nothing here holds a value from
those files. Positions are written relative to the axles (R, F), the ends
(tail, nose), the half width (hw) and the height (H) of whichever car is built.

    3  Orbita GT    rear-engined GT, notchback cabin, flat louvred engine deck
    4  Vela 8       mid-engined V8 berlinetta
    5  Raffica 85   mid-engined homologation special of the mid 1980s
"""
import json


def localSpec(slot):
    folder=ROOT/'local-assets'/'cars'
    index=folder/'index.json'
    if not index.exists():
        raise FileNotFoundError('Designs 3 to 5 need local-assets/cars (npm run convert:cars).')
    entry=next((c for c in json.loads(index.read_text(encoding='utf-8'))['cars'] if c['slot']==slot),None)
    if entry is None:raise ValueError(f'No local car in slot {slot}.')
    return folder/entry['id'],json.loads((folder/entry['id']/'spec.json').read_text(encoding='utf-8'))


class Package:
    """The hard points a design is drawn around, in Blender model space."""
    def __init__(self,spec):
        dims=spec['dimensions'];real=dims['real'];loc=spec['locators']
        axle=lambda keys:-sum(loc['carLocator_wheel'+k]['z'] for k in keys)/len(keys)
        self.R,self.F=axle(('LR','RR')),axle(('LF','RF'))
        self.tail,self.nose=-real['length']/2,real['length']/2
        tyres=spec['tyres']
        self.wr,self.wf=tyres['rear']['radius'],tyres['front']['radius']
        self.rearWidth,self.frontWidth=tyres['rear']['width'],tyres['front']['width']
        self.hub,self.frontHub=dims['track']['rear']/2,dims['track']['front']/2
        # The sidewall bulges about 7 % past the nominal half width.
        self.rearOuter=self.hub+1.08*self.rearWidth/2
        self.frontOuter=self.frontHub+1.08*self.frontWidth/2
        # The wings must cover the tyres, so the body is never narrower than
        # the outer tyre faces plus the room coverWheels keeps around them.
        self.hw=max(real['width']/2,self.rearOuter+REAR_ROOM,self.frontOuter+STEER_ROOM)
        self.H=real['height']


# Clearance from the outer tyre face to the wing: the front tyres need room
# to swing out at full lock (tests/local-bodies.test.js measures it).
STEER_ROOM=.03
REAR_ROOM=.008
# How far the extra front wing width blends back into a design's own line:
# towards the door, and at most towards the nose.
FADE_DOOR=.75
FADE_END=.45


def coverWheels(width,p):
    """Widen the plan view where a design would leave a tyre outside its wing.

    Front: over the wheel the wing reaches the tyre's outer face plus its
    steering room. Away from the wheel the extra width blends back into the
    design's line, so the wing swells rather than stepping out where a plain
    floor would cross it. Rear: the tyres need a few millimetres at most, so
    a plain floor is enough there."""
    raw=lambda y:curve(y,width)
    def floor(y,axle,outer,room):
        k=smooth(.6,.35,abs(y-axle))
        return outer-.05+(room+.05)*k if k>0 else 0.
    F,target=p.F,p.frontOuter+STEER_ROOM
    ahead=min(FADE_END,max(.1,.8*(nose-F-.35)))
    lo,hi=max(tail,F-.35-FADE_DOOR),min(nose,F+.35+ahead)
    def front(y):
        d=y-F
        blend=1.-smooth(.35,.35+(ahead if d>0 else FADE_DOOR),abs(d))
        x=target-raw(y)
        return raw(y)+blend*(x+sqrt(x*x+1e-4))/2   # smooth max(0, x), within 5 mm
    keys={y:w for y,w in width if not lo<y<hi}
    steps=max(2,round((hi-lo)/.05))
    for n in range(steps+1):
        y=lo+(hi-lo)*n/steps
        keys[y]=front(y)
        # The blend must never leave a tyre less covered than the plain floor did.
        if keys[y]<floor(y,F,p.frontOuter,STEER_ROOM)-1e-4:
            raise ValueError('%s: the front wing blend leaves the tyre short at %.2f m'%(D['name'],y-F))
    for d in (-.45,-.3,-.15,0.,.15,.3,.45):
        y=p.R+d
        if tail<y<nose and y not in keys:keys[y]=curve(y,width)
    return [(y,max(w,floor(y,p.R,p.rearOuter,REAR_ROOM))) for y,w in sorted(keys.items())]


def localChassis(i):
    global car,wb,wr,wf,track,axles,tail,nose,hub,deckbase,D,width,waist,hood,shoulder,roll
    slot=i-len(MODELS)
    folder,spec=localSpec(slot)
    p=Package(spec)
    car=slot
    axles=(p.R,p.F)
    wb=p.F-p.R
    wr,wf=p.wr,p.wf
    tail,nose=p.tail,p.nose
    hub=p.hub
    track=p.hw
    D=DESIGNS[slot](p)
    D['folder']=folder
    D['frontHub']=p.frontHub
    D['package']=p
    D.setdefault('describe',lambda path:describeBody(path,p))
    deckbase=D['deckbase']
    width,waist,hood,shoulder,roll=D['profiles']
    # Values that need the finished profiles, such as a plate on the tail.
    if 'late' in D:D.update(D.pop('late')())


# Highest point of each Verona roof. The slot's cockpit was modelled under it.
VERONA_ROOF=(1.315,1.246,1.254)


def cabinPlanes(height):
    """Window planes for src/glazing.js, measured the way the Verona panes were.

    rail: side glass half width at 1 m, its tumblehome (m per m of height),
    the headliner height and the sill. rake: windscreen and rear screen
    distance from the origin at 1 m, and how far each moves per m of height.
    """
    rise_,_,_,_,_,(a,b)=glasshouseSections()
    S=seq(rise_[0][0],rise_[-1][0],800)
    peak=max(S,key=lambda s:curve(s,rise_))
    def cross(h,front):
        run=[s for s in S if (s>=peak)==front]
        for s0,s1 in zip(run,run[1:]):
            r0,r1=curve(s0,rise_)-h,curve(s1,rise_)-h
            if r0==0 or r0*r1<0:return s0+(s1-s0)*r0/(r0-r1)
        return run[-1] if front else run[0]
    mid=(a+b)/2
    def side(h):
        pts=[pillar(mid,t,1) for t in seq(0,1,400)]
        for p0,p1 in zip(pts,pts[1:]):
            if (p0[2]-h)*(p1[2]-h)<=0:
                k=(p0[2]-h)/(p0[2]-p1[2]) if p0[2]!=p1[2] else 0.
                return p0[0]+(p1[0]-p0[0])*k
        return pts[-1][0]
    t1=pick('headLine',(.857,.854,.892))-.161*.5**5-.064*.5**7
    r=lambda v:round(v,4)
    return {
        'rail':[r(side(1.)),r((side(.95)-side(1.05))/.1),r(height-.075),r(pillar(mid,t1,1)[2])],
        'rake':[r(cross(1.,True)),r(-cross(1.,False)),r((cross(.95,True)-cross(1.05,True))/.1),
                r((cross(1.05,False)-cross(.95,False))/.1)],
    }


def srgbHex(linear):
    """Blender's linear base colour as the sRGB hex the game's palette uses."""
    def encode(c):
        c=min(1.,max(0.,c))
        return 12.92*c if c<=.0031308 else 1.055*c**(1/2.4)-.055
    return '#'+''.join('%02x'%round(255*encode(c)) for c in linear)

def describeBody(path,p):
    """A sidecar for the game: what the packet header cannot say.

    Lengths are in metres in the game's car frame (+Z towards the tail)."""
    r=lambda v:round(v,4)
    mx,my,mz=D['mirrorX'],D['mirrorY'],D['mirrorZ']
    info={
        'design':D['name'],
        'hubOffset':r(hub),'frontHub':r(p.frontHub),
        'frontAxle':r(-p.F),'rearAxle':r(-p.R),
        'nose':r(p.nose),'tail':r(-p.tail),'halfWidth':r(p.hw),'height':r(p.H),
        'wheel':{'rim':r(D['rim']),'tyreHalf':r(D['tyreHalf']),'frontWidthScale':r(p.frontWidth/p.rearWidth)},
        'cabin':cabinPlanes(p.H),
        # Mirror casing bounds for src/damage-components.js: x, y range, z range.
        'housing':[r(mx-.12),r(mz-.072),r(mz+.07),r(-(my+.112)),r(-(my-.103))],
        # Lower the slot's cockpit under a roof lower than the Verona one.
        'cockpitDrop':r(max(0.,VERONA_ROOF[car]-p.H)),
        # The design colour, as a palette entry for src/motor.js (sRGB hex).
        'paint':{'name':D['paint'],'hex':D.get('paintHex') or srgbHex(D['lacquer'])},
    }
    info.update(D.get('runtime',{}))
    path.with_suffix('.json').write_text(json.dumps(info,indent=1)+'\n',encoding='utf-8')


# ------------------------------------------------------------------ Orbita GT

def orbita(p):
    R,F,hw,H=p.R,p.F,p.hw,p.H
    W=lambda k:k*hw
    width=[(tail,W(.86)),(tail+.12,W(.93)),(R-.45,W(.99)),(R,W(1.)),(R+.4,W(.985)),(R+.8,W(.945)),
           (0,W(.935)),(F-.6,W(.945)),(F-.2,W(.965)),(F+.15,W(.962)),(F+.5,W(.925)),(nose-.25,W(.86)),(nose,W(.76))]
    width=coverWheels(width,p)
    waist=[(tail,.775),(tail+.25,.80),(R-.3,.815),(R+.3,.80),(R+.8,.77),(0,.755),(F-.6,.752),
           (F-.15,.762),(F+.25,.755),(F+.55,.69),(nose-.12,.55),(nose,.46)]
    hood=[(tail,.875),(tail+.1,.905),(R-.3,.922),(R+.2,.922),(R+.8,.88),(0,.85),(F-.5,.795),
          (F,.735),(F+.4,.665),(nose-.18,.585),(nose,.52)]
    shoulder=[(tail,.07),(R-.2,.1),(R+.6,.1),(0,.088),(F-.3,.062),(F+.3,.055),(nose,.05)]
    roll=[(tail,.18),(R,.22),(0,.2),(F,.17),(nose,.15)]

    def base(y):
        return .145+.04*smooth(R-.45,tail,y)+.02*smooth(F+.45,nose,y)

    def tailLine(z,x):
        p_=z-lightRise(x)*smooth(.535,.65,z)
        d=curve(p_,[(.15,.105),(.21,.085),(.3,.04),(.4,.016),(.5,.014),(.565,.024),(.6,.046),
                    (.71,.05),(.745,.034),(.79,.028),(.84,.04),(.9,.07)])
        # A shallow pocket for the registration plate.
        d+=.03*smooth(.36,.29,abs(x))*smooth(.31,.35,p_)*smooth(.49,.45,p_)
        return d

    def noseLine(z,x):
        d=curve(z,[(.13,.06),(.18,.03),(.2,.04),(.218,.075),(.348,.075),(.37,.05),(.4,.03),
                   (.43,.03),(.47,.06),(.52,.13)])
        return d+.012*smooth(.5,.72,abs(x))*smooth(.44,.3,z)

    def capRows(e):
        if e<0:
            joining=.745
            rows=[base(tail),.21,.25,.3,.35,.4,.45,.5,.54,.57,.6,.64,.68,.71,.73]
            if lod:rows=[base(tail),.3,.41,.52,.6,.7]
        else:
            joining=.42
            rows=[base(nose),.17,.185,.2,.225,.25,.28,.31,.34,.36,.38,.4]
            if lod:rows=[base(nose),.21,.3,.38]
        rows=sorted(set(z for z in rows if z>=rows[0] and z<joining-.004))
        return rows+[joining],seq(0,1,N(7,2))[1:]

    deck=R+.22
    cowl=F-.08

    def glasshouse():
        rise=[(deck,.925),(deck+.14,1.0),(deck+.32,1.12),(-.5,1.2),(-.3,H-.03),(-.1,H-.004),
              (.1,H-.008),(.3,H-.04),(.5,H-.12),(.7,1.06),(.9,.94),(cowl-.12,.84),(cowl,.775)]
        rails=[(deck,.6),(-.6,.585),(-.1,.575),(.4,.62),(.8,.7),(cowl,.755)]
        rake=[(deck,.07),(-.5,.03),(0,-.02),(.4,-.1),(.8,-.2),(cowl,-.27)]
        brow=[(deck,.82),(-.5,.8),(0,.795),(.5,.8),(cowl,.78)]
        windows=[(deck+.015,-.58,.84),(.33,cowl-.02,.95)]
        return rise,rails,rake,brow,windows,(deck+.08,.8)

    def ridgeZone(y):
        return smooth(F-.35,F+.1,y)*smooth(nose,nose-.2,y)

    def duct(u,v):
        y=mix(R+.385+.03*v,R+.545+.08*v,u)
        z=.36+.25*v+.02*u
        return y,z

    def ductLow(s):
        grid('14 · Side duct',[0.,.5,1.],[0.,.5,1.],lambda u,v:onSide(s,*duct(u,v),.012),DARK,rev=s<0)

    return {
        'name':'Orbita GT','paint':'Quartz blue','lacquer':(.05,.11,.2),
        # The game's metallic paint lifts this mid blue; a deeper hex matches the render.
        'paintHex':'#1f3d63',
        'deckbase':.145,'profiles':(width,waist,hood,shoulder,roll),
        'base':base,'tailLine':tailLine,'noseLine':noseLine,'capRows':capRows,'glasshouse':glasshouse,
        'ridgeZone':ridgeZone,'ridge':.01,'crown':.024,'crownBlend':.42,'crease':.016,
        'lightRise':.02,'tailQ2':.09,'tailQ8':.05,'tailQ16':.04,'noseQ2':.13,'noseQ8':.08,
        'fairFront':(nose-.61,nose-.208),'fairRear':(tail+.544,tail+.224),
        'floor':((0,(tail+nose)/2,.14),(2*(hw-.44),nose-tail-.43,.065)),
        'mirrorY':.43,'mirrorZ':.93,'mirrorX':curve(.43,width)+.045,'mirrorFoot':curve(.43,width)-.934,
        'handleY':-.33,'handleZ':.70,
        'doorCut':[(-.5,.745),(-.52,.66),(-.545,.52),(-.57,.36),(-.565,.28),(-.52,.25),(-.3,.245),
                   (0.,.245),(.35,.248),(.52,.26),(.59,.3),(.62,.4),(.64,.56),(.66,.72)],
        'duct':duct,'ductLow':ductLow,'ductRim':.17,'ductCells':(6,10),'ductVanes':[.42],
        'fuelY':F-.42,'fuelZ':.72,
        'plate':'VR 230 OG','year':'23','plateZ':.40,'late':lambda:{'plateSet':tailLine(.4,0)-.022},
        'channelFrom':-.55,'channelTo':.2,
        'tyreHalf':p.rearWidth/2,'rim':.72*p.wr,
        'trim':[orbitaNose,orbitaHeadlamps,orbitaTail,orbitaDiffuser,orbitaDeck,orbitaWing],
    }


# Surface helpers shared by the local designs.

def topPoint(x,y,d=0.):
    """A point on the upper skin, moved d along its normal."""
    p=Vector(onTop(x,y))
    if not d:return tuple(p)
    n=(Vector(onTop(x+.004,y))-p).cross(Vector(onTop(x,y+.004))-p).normalized()
    return tuple(p+n*d)


def endPoint(e,x,z,d=0.):
    return onEnd(e,x,z+(lightRise(x) if e<0 else 0.),d)


def aerofoil(chord,thickness,n=9):
    """Closed section as (t along the chord, offset across it)."""
    ts=[.5-.5*cos(pi*k/(n-1)) for k in range(n)]
    half=lambda t:thickness*2.6*(.2969*sqrt(t)-.126*t-.3516*t*t+.2843*t**3-.1036*t**4)
    return [(t*chord,half(t)) for t in ts[::-1]]+[(t*chord,-half(t)) for t in ts[1:-1]]


def orbitaNose():
    # One wide mouth between two corner intakes, over a carbon splitter.
    grid('40 · Nose  /  mouth backing',seq(-.5,.5,N(20,4)),seq(.224,.342,N(6,2)),
         lambda x,z:endPoint(1,x,z,.002),DARK,rev=True)
    honeycomb('40 · Nose  /  mouth mesh',22,4,lambda u,v:endPoint(1,mix(-.49,.49,u),mix(.228,.338,v),.006),ACCENT,True)
    for s in (-1,1):
        U=seq(.56,.77,N(8,2))
        grid('40 · Nose  /  corner intake',[s*x for x in U],seq(.226,.34,N(5,2)),
             lambda x,z:endPoint(1,x,z,.002),DARK,rev=s>0)
        if lod:continue
        for z in (.25,.29):
            grid('40 · Nose  /  intake vane',[s*x for x in U],[(z,-.002),(z+.006,.004),(z+.012,.002)],
                 lambda x,q:endPoint(1,x,q[0]+.002,q[1]+.006),ALLOY,rev=s>0)
    z=base(nose)
    grid('41 · Splitter',seq(-.66,.66,N(33,8)),[(z-.002,-.01),(z+.003,.03),(z+.015,.034),(z+.023,0.)],
         lambda x,q:endPoint(1,x,q[0],q[1]-.01*(abs(x)/.66)**4),CARBON,rev=True)
    # Bonnet shut line, inboard of the wing crowns.
    F_=axles[1]
    path=[(-.5+.04*t*t,mix(F_-.44,nose-.33,t)) for t in seq(1,0,14)]
    path+=[(x,nose-.33+.03*(1-(x/.46)**2)) for x in seq(-.46,.46,16)[1:-1]]
    path+=[(.5-.04*t*t,mix(F_-.44,nose-.33,t)) for t in seq(0,1,14)]
    tube('42 · Bonnet  /  shut line',[topPoint(x,y,.0012) for x,y in path],.0026,DARK,5)


def orbitaHeadlamps():
    for s in (-1,1):
        def at(u,v,d=0.):
            # u runs inboard to outboard, v rear to front. The outer end sweeps back.
            x=.6+.185*u
            y=nose-.26+.068*v-.05*u-.012*u*u
            return topPoint(s*x,y,d)
        def radial(a,k):
            r,d=k
            return at(superp(cos(a),.5)*r,superp(sin(a),.7)*r,d)
        A=seq(0,tau,N(40,12))[:-1]
        grid('44 · Headlamp  /  socket',A,[(1.16,-.003),(1.07,.003),(1.,.004)],radial,PAINT,rev=s<0,closedU=True)
        grid('44 · Headlamp  /  bezel',A,[(1.,.004),(.96,.007),(.93,.006)],radial,PIANO,rev=s<0,closedU=True)
        turned('44 · Headlamp  /  housing',A,[(.93,.006),(.6,.005),(0.,.004)],radial,PIANO,rev=s<0)
        grid('44 · Headlamp  /  daylight blade',seq(-.86,.86,N(24,6)),[(.6,.009),(.86,.009)],
             lambda u,v:at(u,v[0],v[1]),WHITE,rev=s<0)
        grid('44 · Headlamp  /  indicator',seq(.72,.92,N(4,2)),[(-.5,.008),(.5,.008)],
             lambda u,v:at(u,v[0],v[1]),GOLD,rev=s<0)
        for u in (-.5,.12):
            lampCartridge('44 · Headlamp  /  projector',s,at(u,-.1,.004),.024,24)


def orbitaTail():
    # A wedge-shaped cluster at each corner: four short blades that step outboard
    # as they drop, three red over one white. Body colour runs between the two.
    top,bot,outer=.714,.604,.83
    inner=lambda z:mix(.69,.51,(z-bot)/(top-bot))
    for s in (-1,1):
        def lamp(x,z,d):
            return endPoint(-1,s*x,z,d)
        def wedge(name,z0,z1,d,mat,inset=0.,n=14):
            grid(name,seq(0.,1.,N(n,3)),seq(z0,z1,N(4,1)),
                 lambda u,z:lamp(mix(inner(z)+inset,outer-inset,u),z,d),mat,rev=s<0)
        def panel(name,x0,x1,z0,z1,d,mat,n=12):
            grid(name,seq(x0,x1,N(n,3)),[z0,z1],lambda x,z:lamp(x,z,d),mat,rev=s<0)
        wedge('21 · Tail lamp  /  carrier',bot,top,.003,PIANO)
        wedge('21 · Tail lamp  /  lens',.634,.708,.006,RUBY,.012)
        panel('21 · Tail lamp  /  upper blade',.54,.812,.694,.704,.0095,LED,12)
        panel('21 · Tail lamp  /  stop blade',.6,.812,.668,.678,.0095,STOP,10)
        panel('21 · Tail lamp  /  lower blade',.66,.812,.642,.652,.0095,LED,8)
        panel('21 · Reversing lamp',.72,.812,.614,.624,.0095,WHITE,4)
        if lod:continue
        grid('21 · Tail lamp  /  edge',[s*x for x in seq(inner(top),outer,16)],[(top-.001,.003),(top+.003,.006),(top+.006,.003)],
             lambda x,q:endPoint(-1,x,q[0],q[1]),ALLOY,rev=s<0)
    raised=not lod
    legend('22 · Rear casting  /  Verona','VERONA',lambda x,z,d:endPoint(-1,x,z,.004+d),0,.66,.022,.038,.084,.0052,IVORY,raised=raised)
    legend('22 · Type designation  /  Orbita','ORBITA',lambda x,z,d:endPoint(-1,x,z,.004+d),-.06,.57,.026,.033,.046,.0052,ALLOY,.3,raised)
    legend('22 · Type designation  /  GT','GT',lambda x,z,d:endPoint(-1,x,z,.004+d),.15,.57,.03,.036,.046,.0062,IVORY,.3,raised)


def orbitaDiffuser():
    grid('26 · Diffuser  /  moulding',seq(-.66,.66,N(28,6)),seq(.19,.31,N(4,2)),
         lambda x,z:endPoint(-1,x,z,.004),PIANO)
    for x in (-.46,-.3,.3,.46):
        grid('26 · Diffuser  /  strake',[(.19,-.14),(.19,.012),(.3,.006)],[-.004,.004],
             lambda q,w:endPoint(-1,x+w,q[0],q[1]),CARBON,rev=x>0)
    for x in (-.085,.085):
        o=endPoint(-1,x,.262,-.035)
        lathe('25 · Exhaust  /  tip',o,'y',[(0,.046),(.044,.046),(.049,.043),(.048,.037),(.012,.036)],STEEL,N(28,10))
        lathe('25 · Exhaust  /  bore',o,'y',[(.012,.036),(.0,.0005)],DARK,N(20,8))


def shutRing(y0,y1,xs,n):
    """A rounded-oblong shut line round a lid on the upper skin."""
    A=seq(0,tau,n)[:-1]
    ym,yh=(y0+y1)/2,(y1-y0)/2
    return [topPoint(xs*superp(cos(a),.3),ym+yh*superp(sin(a),.3),.0012) for a in A]


def orbitaDeck():
    # A flush engine lid with a small raked gill at each rear corner.
    R_=axles[0]
    y0,y1,xs=R_-.6,R_+.12,.42
    tube('23 · Engine lid  /  shut line',shutRing(y0,y1,xs,N(56,16)),.0026,DARK,5,True)
    for s in (-1,1):
        # u runs inboard to outboard, v rear to front; the gill rakes forward as it goes out.
        def at(u,v,d):
            return topPoint(s*mix(.2,.36,u),y0+.07+.12*v+.06*u,d)
        grid('23 · Engine lid  /  gill recess',seq(0.,1.,N(8,2)),seq(0.,1.,N(6,2)),
             lambda u,v:at(u,v,.0015),DARK,rev=s<0)
        if lod:continue
        for v in (.25,.5,.75):
            grid('23 · Engine lid  /  gill fin',seq(.04,.96,8),[(-.03,.002),(0.,.007),(.03,.002)],
                 lambda u,q:at(u,v+q[0],q[1]),PAINT,rev=s<0)


def orbitaWing():
    lead,chord,z0,half,angle=tail+.42,.3,1.1,.82,.11
    section=aerofoil(chord,.13)
    def foil(x,q,d=0.):
        t,h=q
        return (x,lead-t*cos(angle)+h*sin(angle)*0-d,z0+t*sin(angle)+h)
    grid('24 · Fixed wing  /  aerofoil',seq(-half,half,N(32,6)),section,foil,CARBON,closedV=True)
    for s in (-1,1):
        shape=[(lead+.03,z0-.07),(lead-chord-.06,z0+.01),(lead-chord-.05,z0+.12),(lead-.08,z0+.08),(lead+.04,z0-.02)]
        plate('24 · Fixed wing  /  end plate',shape,lambda y,z,d:(s*(half+.003-d),y,z),CARBON,.006,.001,rev=s<0)
        x=s*.4
        foot=onTop(x,lead-.2)[2]-.01
        upright=[(lead-.08,foot),(lead-.26,foot),(lead-.23,z0+.02),(lead-.12,z0+.0)]
        plate('24 · Fixed wing  /  upright',upright,lambda y,z,d:(x+s*(d+.006),y,z),PIANO,.012,.001,rev=s<0)


# ---------------------------------------------------------------------- Vela 8

def vela(p):
    R,F,hw,H=p.R,p.F,p.hw,p.H
    W=lambda k:k*hw
    width=[(tail,W(.88)),(tail+.12,W(.94)),(R-.4,W(.985)),(R,W(1.)),(R+.45,W(.985)),(R+.9,W(.93)),
           (0,W(.9)),(F-.55,W(.93)),(F-.15,W(.965)),(F+.2,W(.962)),(F+.55,W(.9)),(nose-.25,W(.84)),(nose,W(.72))]
    width=coverWheels(width,p)
    waist=[(tail,.74),(tail+.25,.77),(R-.2,.79),(R+.5,.76),(R+1.,.70),(0,.675),(F-.5,.675),
           (F,.70),(F+.4,.67),(F+.7,.60),(nose-.12,.51),(nose,.43)]
    hood=[(tail,.86),(tail+.12,.89),(R-.3,.9),(R,.91),(R+.45,.935),(R+.9,.87),(0,.79),(F-.45,.72),
          (F,.66),(F+.4,.60),(nose-.18,.54),(nose,.48)]
    shoulder=[(tail,.07),(R,.11),(R+.8,.085),(0,.07),(F,.075),(F+.4,.06),(nose,.045)]
    roll=[(tail,.18),(R,.23),(0,.2),(F,.2),(nose,.16)]

    def base(y):
        return .125+.035*smooth(R-.4,tail,y)+.02*smooth(F+.45,nose,y)

    def tailLine(z,x):
        p_=z-lightRise(x)*smooth(.535,.65,z)
        d=curve(p_,[(.16,.11),(.22,.08),(.3,.04),(.38,.02),(.46,.016),(.52,.03),(.555,.05),(.64,.055),
                    (.67,.04),(.72,.02),(.76,0.),(.8,.01),(.84,.04)])
        d+=.03*smooth(.36,.29,abs(x))*smooth(.31,.35,p_)*smooth(.49,.45,p_)
        return d

    def noseLine(z,x):
        d=curve(z,[(.13,.07),(.17,.035),(.19,.045),(.205,.07),(.33,.07),(.35,.045),(.38,.025),
                   (.42,.02),(.47,.04),(.5,.08)])
        return d+.014*smooth(.5,.74,abs(x))*smooth(.42,.28,z)

    def capRows(e):
        if e<0:
            joining=.70
            rows=[base(tail),.2,.24,.28,.32,.36,.4,.44,.48,.52,.55,.58,.61,.64,.67]
            if lod:rows=[base(tail),.3,.42,.55,.63]
        else:
            joining=.40
            rows=[base(nose),.16,.17,.185,.2,.215,.24,.27,.3,.32,.34,.36,.38]
            if lod:rows=[base(nose),.2,.29,.35]
        rows=sorted(set(z for z in rows if z>=rows[0] and z<joining-.004))
        return rows+[joining],seq(0,1,N(7,2))[1:]

    deck=R+.62
    cowl=F-.12

    def glasshouse():
        rise=[(deck,.935),(deck+.1,1.),(deck+.22,1.1),(-.48,1.16),(-.28,H-.01),(-.05,H-.003),(.15,H-.008),
              (.32,1.165),(.52,1.07),(.68,.97),(.84,.85),(cowl,.73)]
        rails=[(deck,.5),(-.45,.52),(0,.54),(.5,.6),(cowl,.72)]
        rake=[(deck,.04),(-.4,.02),(.1,-.03),(.5,-.12),(cowl,-.3)]
        brow=[(deck,.84),(-.4,.83),(.1,.82),(.6,.84),(cowl,.82)]
        windows=[(deck+.01,-.5,.8),(.36,cowl-.02,.95)]
        return rise,rails,rake,brow,windows,(deck+.06,.86)

    def ridgeZone(y):
        return smooth(F-.3,F+.15,y)*smooth(nose,nose-.22,y)

    def duct(u,v):
        y=mix(R+.4+.05*v,R+.7+.12*v,u)-.025*sin(pi*v)
        z=.32+.28*v+.04*u
        return y,z

    def ductLow(s):
        grid('14 · Side duct',[0.,.5,1.],[0.,.5,1.],lambda u,v:onSide(s,*duct(u,v),.014),DARK,rev=s<0)
        for k in (.35,.6):
            grid('14 · Intake blade',[-.03,.04],[0.,1.],lambda u,v:onSide(s,*duct(k+u+.13*v,v),.03),ALLOY,rev=s<0)

    k=.74*p.wr/.256
    fork=[(d*k,w*k,a*k,b*k,h) for d,w,a,b,h in
          [(.036,0.,0.,.022,.128),(.06,0.,0.,.019,.13),(.09,.004,0.,.016,.134),(.115,.008,0.,.016,.139),
           (.133,.01,.004,.02,.142),(.15,.012,.007,.025,.144),(.18,.012,.012,.032,.146),
           (.215,.008,.02,.045,.144),(.24,.004,.03,.058,.138)]]

    return {
        'name':'Vela 8','paint':'Sunset orange','lacquer':(.62,.16,.02),
        'deckbase':.125,'profiles':(width,waist,hood,shoulder,roll),
        'base':base,'tailLine':tailLine,'noseLine':noseLine,'capRows':capRows,'glasshouse':glasshouse,
        'ridgeZone':ridgeZone,'ridge':.018,'crown':.02,'crownBlend':.36,'crease':.03,'cowlFrom':9.,
        'lightRise':.03,'tailQ2':.05,'tailQ8':.045,'tailQ16':.05,'noseQ2':.16,'noseQ8':.1,
        'fairFront':(nose-.61,nose-.208),'fairRear':(tail+.544,tail+.224),
        'floor':((0,(tail+nose)/2,.13),(2*(hw-.44),nose-tail-.43,.06)),
        'mirrorY':.66,'mirrorZ':.86,'mirrorX':curve(.66,width)+.045,'mirrorFoot':curve(.66,width)-.934,
        'handleY':-.45,'handleZ':.62,
        'doorCut':[(-.66,.70),(-.68,.6),(-.71,.45),(-.73,.32),(-.7,.26),(-.62,.235),(-.3,.23),(.1,.23),
                   (.4,.235),(.6,.25),(.66,.3),(.69,.42),(.71,.55),(.73,.68)],
        'duct':duct,'ductLow':ductLow,'ductRim':.2,'ductCells':(8,9),'ductVanes':[.35,.6],
        'fuelY':R+.3,'fuelZ':.74,'channelFrom':-.5,'channelTo':.3,
        'plate':'VR 517 VL','year':'26','plateZ':.40,'late':lambda:{'plateSet':tailLine(.4,0)-.022},
        'tyreHalf':p.rearWidth/2,'rim':.74*p.wr,'fork':fork,
        'trim':[velaNose,velaHeadlamps,velaTail,velaDiffuser,velaDeck],
    }


def velaNose():
    grid('40 · Nose  /  centre intake backing',seq(-.36,.36,N(16,4)),seq(.21,.325,N(5,2)),
         lambda x,z:endPoint(1,x,z,.002),DARK,rev=True)
    honeycomb('40 · Nose  /  centre intake mesh',16,4,lambda u,v:endPoint(1,mix(-.35,.35,u),mix(.214,.321,v),.006),ACCENT,True)
    for s in (-1,1):
        U=seq(.43,.64,N(8,2))
        grid('40 · Nose  /  side intake',[s*x for x in U],seq(.21,.325,N(5,2)),
             lambda x,z:endPoint(1,x,z,.002),DARK,rev=s>0)
        for x in seq(.47,.6,N(4,2)):
            grid('40 · Nose  /  intake fin',[(.212,0.),(.323,0.)],[-.004,.004],
                 lambda q,w:endPoint(1,s*(x+w),q[0],.003+q[1]+.012),ALLOY,rev=s>0)
    z=base(nose)
    grid('41 · Splitter',seq(-.74,.74,N(33,8)),[(z-.002,-.01),(z+.003,.04),(z+.014,.044),(z+.022,0.)],
         lambda x,q:endPoint(1,x,q[0],q[1]-.012*(abs(x)/.74)**4),CARBON,rev=True)
    # A heat outlet across the front lid.
    yv=nose-.62
    grid('42 · Front lid  /  outlet',seq(-.3,.3,N(16,4)),seq(yv-.06,yv+.06,N(4,2)),lambda x,y:topPoint(x,y,.002),DARK)
    for i in range(N(5,2)):
        yc=mix(yv-.045,yv+.045,i/(N(5,2)-1))
        grid('42 · Front lid  /  outlet vane',seq(-.29,.29,N(12,3)),[(-.012,.003),(0.,.009),(.012,.003)],
             lambda x,q:topPoint(x,yc+q[0],q[1]),PIANO)


def velaHeadlamps():
    for s in (-1,1):
        def at(u,v,d=0.):
            x=.64+.13*u+.02*v
            y=nose-.25+.075*v-.04*u
            return topPoint(s*x,y,d)
        def radial(a,k):
            r,d=k
            return at(superp(cos(a),.3)*r,superp(sin(a),.3)*r,d)
        A=seq(0,tau,N(36,12))[:-1]
        grid('44 · Headlamp  /  socket',A,[(1.14,-.003),(1.06,.003),(1.,.004)],radial,PAINT,rev=s<0,closedU=True)
        grid('44 · Headlamp  /  bezel',A,[(1.,.004),(.95,.008),(.91,.007)],radial,PIANO,rev=s<0,closedU=True)
        turned('44 · Headlamp  /  housing',A,[(.91,.007),(.5,.006),(0.,.005)],radial,PIANO,rev=s<0)
        # An L of light along the outer and front edges.
        grid('44 · Headlamp  /  daylight edge',seq(-.8,.8,N(16,4)),[(.62,.01),(.82,.01)],
             lambda u,v:at(u,v[0],v[1]),WHITE,rev=s<0)
        grid('44 · Headlamp  /  daylight edge',[(.62,.01),(.82,.01)],seq(-.8,.62,N(12,3)),
             lambda v,u:at(v[0],u,v[1]),WHITE,rev=s<0)
        grid('44 · Headlamp  /  indicator',seq(-.78,-.45,N(4,2)),[(-.6,.009),(.4,.009)],
             lambda u,v:at(u,v[0],v[1]),GOLD,rev=s<0)
        for u in (-.15,.35):
            lampCartridge('44 · Headlamp  /  projector',s,at(u,-.15,.005),.026,24)


def velaTail():
    # A separate pod at each corner: a blade along the top that turns down at the
    # outer end, over a red lens with the stop lamp in it. Body colour between them.
    for s in (-1,1):
        def panel(name,x0,x1,z0,z1,d,mat,n=12,m=1):
            grid(name,seq(x0,x1,N(n,3)),seq(z0,z1,N(m,1)),lambda x,z:endPoint(-1,s*x,z,d),mat,rev=s<0)
        panel('21 · Tail lamp  /  carrier',.48,.85,.596,.646,.003,PIANO,16)
        panel('21 · Tail lamp  /  carrier',.79,.85,.53,.596,.003,PIANO,3,4)
        panel('21 · Tail lamp  /  lens',.54,.826,.603,.624,.007,RUBY,14)
        panel('21 · Tail lamp  /  corner lens',.8,.826,.54,.603,.007,RUBY,2,4)
        panel('21 · Tail lamp  /  stop bar',.58,.78,.609,.619,.0095,STOP,10)
        panel('21 · Tail lamp  /  upper blade',.54,.84,.628,.638,.009,LED,14)
        panel('21 · Tail lamp  /  corner blade',.828,.84,.538,.628,.009,LED,1,4)
        panel('21 · Reversing lamp',.495,.53,.603,.638,.008,WHITE,2)
        if lod:continue
        grid('21 · Tail lamp  /  edge',[s*x for x in seq(.48,.85,16)],[(.645,.003),(.649,.006),(.653,.003)],
             lambda x,q:endPoint(-1,x,q[0],q[1]),ALLOY,rev=s<0)
    raised=not lod
    legend('22 · Rear casting  /  Verona','VERONA',lambda x,z,d:endPoint(-1,x,z,.004+d),0,.735,.022,.04,.085,.005,ALLOY,raised=raised)
    legend('22 · Type designation  /  Vela','VELA',lambda x,z,d:endPoint(-1,x,z,.004+d),-.035,.5,.026,.033,.046,.0052,ALLOY,.3,raised)
    legend('22 · Type designation  /  8','8',lambda x,z,d:endPoint(-1,x,z,.004+d),.08,.5,.032,.03,.046,.0064,IVORY,.3,raised)


def velaDiffuser():
    grid('26 · Diffuser  /  moulding',seq(-.44,.44,N(20,4)),seq(.17,.3,N(4,2)),
         lambda x,z:endPoint(-1,x,z,.004),PIANO)
    for x in (-.33,-.165,0.,.165,.33):
        grid('26 · Diffuser  /  strake',[(.17,-.16),(.17,.014),(.29,.006)],[-.004,.004],
             lambda q,w:endPoint(-1,x+w,q[0],q[1]),CARBON,rev=x>0)
    for s in (-1,1):
        x0=.6
        def outlet(a,p):
            r,d=p
            return endPoint(-1,s*(x0+.075*superp(cos(a),.4)*r),.255+.032*superp(sin(a),.4)*r,d)
        A=seq(0,tau,N(28,8))[:-1]
        grid('25 · Exhaust  /  trim',A,[(1.25,-.004),(1.12,.004),(1.,.012),(.92,.012),(.88,.0)],outlet,STEEL,closedU=True,rev=s>0)
        turned('25 · Exhaust  /  bore',A,[(.88,0.),(.5,-.02),(0.,-.03)],outlet,DARK,rev=s>0)


def velaDeck():
    # A smooth engine cover with a low spine down its centre.
    R_=axles[0]
    y0,y1,xs=R_-.32,R_+.42,.38
    tube('23 · Engine cover  /  shut line',shutRing(y0,y1,xs,N(52,16)),.0026,DARK,5,True)
    a,b=y0+.05,y1-.05
    rise=lambda y:smooth(0.,.1,min(y-a,b-y))
    grid('23 · Engine cover  /  spine',[(-.05,0.),(-.02,.006),(.02,.006),(.05,0.)],seq(a,b,N(18,4)),
         lambda q,y:topPoint(q[0],y,.0004+q[1]*rise(y)),PAINT)


# ------------------------------------------------------------------ Raffica 85

def raffica(p):
    R,F,hw,H=p.R,p.F,p.hw,p.H
    W=lambda k:k*hw
    width=[(tail,W(.9)),(tail+.1,W(.955)),(R-.35,W(.99)),(R,W(1.)),(R+.4,W(.99)),(R+.75,W(.93)),
           (0,W(.92)),(F-.5,W(.925)),(F-.15,W(.955)),(F+.15,W(.955)),(F+.5,W(.92)),(nose-.2,W(.87)),(nose,W(.8))]
    width=coverWheels(width,p)
    waist=[(tail,.76),(tail+.25,.78),(R,.77),(R+.6,.72),(0,.68),(F-.5,.67),(F,.665),(F+.45,.615),
           (nose-.12,.52),(nose,.45)]
    hood=[(tail,.87),(tail+.1,.9),(R-.25,.91),(R+.3,.9),(R+.8,.87),(0,.8),(F-.4,.73),(F,.68),
          (F+.45,.62),(nose-.15,.56),(nose,.5)]
    shoulder=[(tail,.05),(R,.06),(0,.05),(F,.05),(nose,.04)]
    roll=[(tail,.13),(R,.15),(0,.14),(F,.13),(nose,.12)]

    def base(y):
        return .14+.03*smooth(R-.4,tail,y)+.015*smooth(F+.45,nose,y)

    def tailLine(z,x):
        p_=z-lightRise(x)*smooth(.535,.65,z)
        d=curve(p_,[(.17,.09),(.22,.07),(.3,.03),(.42,.02),(.5,.022),(.56,.03),(.58,.05),(.7,.05),
                    (.72,.03),(.78,.025),(.84,.04)])
        d+=.03*smooth(.36,.29,abs(x))*smooth(.31,.35,p_)*smooth(.49,.45,p_)
        return d

    def noseLine(z,x):
        return curve(z,[(.13,.05),(.17,.025),(.2,.04),(.215,.06),(.3,.06),(.32,.035),(.36,.022),
                        (.4,.03),(.44,.06),(.48,.1)])

    def capRows(e):
        if e<0:
            joining=.73
            rows=[base(tail),.2,.24,.28,.32,.36,.4,.44,.48,.52,.56,.58,.61,.64,.67,.7]
            if lod:rows=[base(tail),.3,.44,.58,.68]
        else:
            joining=.4
            rows=[base(nose),.16,.175,.19,.205,.22,.24,.26,.28,.3,.32,.34,.36,.38]
            if lod:rows=[base(nose),.2,.28,.34]
        rows=sorted(set(z for z in rows if z>=rows[0] and z<joining-.004))
        return rows+[joining],seq(0,1,N(7,3))[1:]

    deck=R+.55
    cowl=F-.25

    def glasshouse():
        rise=[(deck,.91),(deck+.08,.98),(deck+.18,1.07),(-.45,1.12),(-.25,H-.01),(0,H-.004),(.2,H-.012),
              (.35,1.11),(.5,1.03),(.65,.94),(.8,.84),(cowl,.75)]
        rails=[(deck,.5),(-.4,.53),(.1,.55),(.5,.6),(cowl,.68)]
        rake=[(deck,.03),(-.3,.01),(.2,-.03),(.6,-.08),(cowl,-.15)]
        brow=[(deck,.84),(-.3,.83),(.2,.82),(.6,.83),(cowl,.81)]
        windows=[(deck+.01,-.5,.78),(.36,cowl-.02,.94)]
        return rise,rails,rake,brow,windows,(deck+.06,.8)

    def ridgeZone(y):
        return 0.

    def duct(u,v):
        # A flush NACA-style inlet: wide at the rear, closing towards the door.
        y=mix(R+.38,R+.72-.12*v,u)
        z=.4+v*(.2-.1*u)
        return y,z

    def ductLow(s):
        grid('14 · Side duct',[0.,.5,1.],[0.,.5,1.],lambda u,v:onSide(s,*duct(u,v),.012),DARK,rev=s<0)

    k=.62*p.wr/.208
    fork=[(d*k,w*k,a*k,b*k,h) for d,w,a,b,h in
          [(.04,0.,0.,.04,.122),(.07,0.,0.,.034,.123),(.1,0.,0.,.03,.12),(.13,0.,0.,.032,.112),
           (.16,0.,0.,.04,.104),(.185,0.,0.,.05,.098)]]

    return {
        'name':'Raffica 85','paint':'Alpine white','lacquer':(.76,.77,.76),
        'deckbase':.14,'profiles':(width,waist,hood,shoulder,roll),
        'base':base,'tailLine':tailLine,'noseLine':noseLine,'capRows':capRows,'glasshouse':glasshouse,
        'ridgeZone':ridgeZone,'crown':.01,'crownBlend':.5,'crease':.008,'boxFlares':False,'lip':.02,
        'lightRise':.0,'tailQ2':.03,'tailQ8':.02,'tailQ16':.03,'noseQ2':.09,'noseQ8':.05,'noseQ16':.03,
        'fairFront':(nose-.6,nose-.2),'fairRear':(tail+.54,tail+.22),
        'floor':((0,(tail+nose)/2,.14),(2*(hw-.44),nose-tail-.43,.065)),
        'mirrorY':.62,'mirrorZ':.84,'mirrorX':curve(.62,width)+.045,'mirrorFoot':curve(.62,width)-.934,
        'handleY':-.4,'handleZ':.6,
        'doorCut':[(-.58,.7),(-.6,.6),(-.62,.45),(-.63,.3),(-.6,.26),(-.52,.245),(-.2,.24),(.2,.24),
                   (.45,.245),(.6,.26),(.64,.32),(.66,.45),(.68,.56),(.7,.66)],
        'duct':duct,'ductLow':ductLow,'ductScreen':False,
        'fuelY':R+.25,'fuelZ':.7,
        'plate':'VR 385 RF','year':'85','plateZ':.40,'late':lambda:{'plateSet':tailLine(.4,0)-.022},
        'tyreHalf':p.rearWidth/2,'rim':.62*p.wr,'fork':fork,'faceFinish':SILVER,
        'trim':[raffNose,raffHeadlamps,raffTail,raffDiffuser,raffDeck,raffWing],
    }


def raffNose():
    grid('40 · Nose  /  grille slot',seq(-.5,.5,N(20,4)),seq(.34,.372,N(2,1)),
         lambda x,z:endPoint(1,x,z,.002),DARK,rev=True)
    if not lod:
        for z in (.348,.356,.364):
            grid('40 · Nose  /  grille bar',seq(-.49,.49,N(20,4)),[(z,.003),(z+.003,.005)],
                 lambda x,q:endPoint(1,x,q[0],q[1]),PIANO,rev=True)
    for x0,x1 in ((-.62,-.24),(-.2,.2),(.24,.62)):
        grid('40 · Nose  /  air dam inlet',seq(x0,x1,N(10,2)),seq(.222,.296,N(3,1)),
             lambda x,z:endPoint(1,x,z,.002),DARK,rev=True)
        if lod:continue
        for x in seq(x0+.03,x1-.03,N(6,2)):
            grid('40 · Nose  /  inlet bar',[(.222,0.),(.296,0.)],[-.003,.003],
                 lambda q,w:endPoint(1,x+w,q[0],.008),PIANO,rev=x>0)
    z=base(nose)
    grid('41 · Air dam lip',seq(-.7,.7,N(29,6)),[(z-.002,-.008),(z+.002,.02),(z+.012,.022),(z+.02,0.)],
         lambda x,q:endPoint(1,x,q[0],q[1]-.01*(abs(x)/.7)**4),PIANO,rev=True)
    for s in (-1,1):
        grid('43 · Indicator',[s*x for x in seq(.56,.72,N(4,2))],seq(.32,.37,N(2,1)),
             lambda x,z:endPoint(1,x,z,.004),GOLD,rev=s>0)


def raffHeadlamps():
    for s in (-1,1):
        def at(u,v,d=0.):
            x=.6+.19*u
            y=nose-.25+.07*v-.02*u
            return topPoint(s*x,y,d)
        U=seq(-1,1,N(16,4));V=seq(-1,1,N(6,2))
        grid('44 · Headlamp  /  housing',U,V,lambda u,v:at(u*1.04,v*1.08,.004),PIANO,rev=s<0)
        if not lod:
            border=rectangularBorder(U,V)
            grid('44 · Headlamp  /  surround',border,[(1.08,.002),(1.04,.006),(1.,.005)],
                 lambda uv,q:at(uv[0]*q[0],uv[1]*(1+(q[0]-1)*2),q[1]),PAINT,rev=s>0,closedU=True)
        for u0,u1 in ((-.92,-.06),(.06,.92)):
            def lamp(u,v,d):
                return at(mix(u0,u1,u),v*.78,d)
            grid('44 · Headlamp  /  reflector',seq(0,1,N(8,2)),seq(-1,1,N(4,2)),lambda u,v:lamp(u,v,.007),WHITE,rev=s<0)
            if lod:continue
            edge=rectangularBorder(seq(0,1,8),seq(-1,1,4))
            tube('44 · Headlamp  /  bezel',[lamp(u,v,.008) for u,v in edge],.003,CHROME,5,True)
            for u in seq(.15,.85,4):
                grid('44 · Headlamp  /  lens flute',[u-.02,u+.02],seq(-.95,.95,4),lambda a,v:lamp(a,v,.0085),SILVER,rev=s<0)


def raffTail():
    grid('21 · Lamp panel',seq(-.8,.8,N(40,8)),[.582,.698],lambda x,z:endPoint(-1,x,z,.003),PIANO)
    for s in (-1,1):
        def cell(name,x0,mat,inner=None):
            def at(u,v,d):
                return endPoint(-1,s*mix(x0,x0+.1,u),mix(.594,.686,v),d)
            grid('21 · '+name,seq(0,1,N(6,2)),seq(0,1,N(5,2)),lambda u,v:at(u,v,.008),mat,rev=s<0)
            if inner:
                grid('21 · '+name+'  /  inner',seq(.2,.8,N(4,2)),seq(.25,.75,N(3,1)),lambda u,v:at(u,v,.0095),inner,rev=s<0)
            if not lod:
                edge=rectangularBorder(seq(0,1,6),seq(0,1,5))
                tube('21 · '+name+'  /  frame',[at(u,v,.008) for u,v in edge],.0025,ALLOY,5,True)
                for u in seq(.1,.9,6):
                    grid('21 · '+name+'  /  rib',[u-.012,u+.012],seq(.05,.95,3),lambda a,v:at(a,v,.0098),mat,rev=s<0)
        cell('Indicator',.68,GOLD)
        cell('Tail lamp',.56,RUBY,LED)
        cell('Stop lamp',.44,RUBY,STOP)
        cell('Reversing lamp',.32,WHITE)
    raised=not lod
    legend('22 · Rear casting  /  Verona','VERONA',lambda x,z,d:endPoint(-1,x,z,.006+d),0,.64,.024,.04,.088,.0055,IVORY,raised=raised)
    legend('22 · Type designation  /  Raffica','RAFFICA',lambda x,z,d:endPoint(-1,x,z,.004+d),-.07,.52,.026,.03,.042,.0052,PIANO,.3,raised)
    legend('22 · Type designation  /  85','85',lambda x,z,d:endPoint(-1,x,z,.004+d),.14,.52,.03,.033,.046,.0062,PIANO,.3,raised)


def raffDiffuser():
    grid('26 · Lower valance',seq(-.8,.8,N(32,6)),seq(.19,.3,N(3,1)),lambda x,z:endPoint(-1,x,z,.004),PIANO)
    for s in (-1,1):
        for x in (.3,.4):
            o=endPoint(-1,s*x,.25,-.03)
            lathe('25 · Exhaust  /  tip',o,'y',[(0,.03),(.04,.03),(.044,.028),(.043,.024),(.01,.023)],STEEL,N(20,8))
            lathe('25 · Exhaust  /  bore',o,'y',[(.01,.023),(.0,.0005)],DARK,N(14,6))


def raffDeck():
    R_=axles[0]
    for s in (-1,1):
        def naca(u,v,d):
            # u along the car, v across; the inlet opens towards the rear.
            w=mix(.03,.11,u**1.6)
            return topPoint(s*(.26+w*v),mix(R_+.25,R_-.25,u),d)
        grid('23 · Engine cover  /  NACA inlet',seq(0,1,N(12,3)),seq(-1,1,N(4,2)),lambda u,v:naca(u,v,.002),DARK,rev=s<0)
        if lod:continue
        for v in (-1,1):
            tube('23 · Engine cover  /  inlet edge',[naca(u,v,.003) for u in seq(0,1,12)],.003,PIANO,5)


def raffWing():
    lead,chord,half=tail+.3,.22,curve(tail+.2,width)-.06
    z0=onTop(0,tail+.2)[2]+.14
    section=aerofoil(chord,.09)
    def foil(x,q):
        t,h=q
        return (x,lead-t,z0+.02*t/chord+h)
    grid('24 · Rear wing  /  plane',seq(-half,half,N(28,6)),section,foil,PAINT,closedV=True)
    for s in (-1,1):
        x=s*.5
        foot=onTop(x,lead-.11)[2]-.01
        pylon=[(lead-.03,foot),(lead-.19,foot),(lead-.17,z0),(lead-.05,z0)]
        plate('24 · Rear wing  /  pylon',pylon,lambda y,z,d:(x+s*(d+.008),y,z),PAINT,.016,.002,rev=s<0)


DESIGNS=(orbita,vela,raffica)
