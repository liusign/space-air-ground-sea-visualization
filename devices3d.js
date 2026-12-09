import * as THREE from './vendor/three.module.js';

// True, closed-volume mesh reconstruction from the five supplied illustrations.
// No device photographs, sprites or view-facing image planes are used here.
// Hidden surfaces are inferred; these are visual reconstructions, not CAD data.
export function createDevice(role, options = {}) {
  const group=new THREE.Group(); group.name=role.toUpperCase();
  const animations=[];
  const mat=(color,metalness=.15,roughness=.34)=>new THREE.MeshStandardMaterial({color,metalness,roughness});
  const white=mat(0xf1f3f5,.18,.31), silver=mat(0xa9b3c0,.58,.27), bright=mat(0xd6dce4,.45,.25);
  const blue=mat(0x0753b5,.18,.29), navy=mat(0x0c1956,.28,.29), glass=mat(0x008bc8,.26,.2);
  const black=mat(0x121820,.23,.32), yellow=mat(0xe4d400,.2,.28), red=mat(0xe21912,.18,.28);
  const v=(x,y,z)=>new THREE.Vector3(x,y,z);
  function mesh(geometry,material,x=0,y=0,z=0,parent=group,name=''){
    const m=new THREE.Mesh(geometry,material);m.position.set(x,y,z);m.name=name;parent.add(m);return m;
  }
  function box(w,h,d,m,x=0,y=0,z=0,p=group){return mesh(new THREE.BoxGeometry(w,h,d),m,x,y,z,p);}
  function ball(rx,ry,rz,m,x=0,y=0,z=0,p=group){const o=mesh(new THREE.SphereGeometry(1,24,16),m,x,y,z,p);o.scale.set(rx,ry,rz);return o;}
  function cyl(rt,rb,h,m,x=0,y=0,z=0,p=group){return mesh(new THREE.CylinderGeometry(rt,rb,h,40),m,x,y,z,p);}
  function ring(r,t,m,x,y,z,p=group){return mesh(new THREE.TorusGeometry(r,t,8,48),m,x,y,z,p);}
  function rod(a,b,r,m,p=group){const d=b.clone().sub(a),o=cyl(r,r,d.length(),m,0,0,0,p);o.position.copy(a).add(b).multiplyScalar(.5);o.quaternion.setFromUnitVectors(v(0,1,0),d.normalize());return o;}
  function plate(points,depth,m,x=0,y=0,z=0,p=group,bevel=.008){
    const shape=new THREE.Shape();points.forEach(([a,b],i)=>i?shape.lineTo(a,b):shape.moveTo(a,b));shape.closePath();
    return mesh(new THREE.ExtrudeGeometry(shape,{depth,steps:1,bevelEnabled:bevel>0,bevelSize:bevel,bevelThickness:bevel,bevelSegments:2}),m,x,y,z,p);
  }
  function rounded(w,h,d,r,m,x=0,y=0,z=0,p=group){
    r=Math.min(r,w/3,h/3,d/3);const a=w/2-r,b=h/2-r;
    const o=plate([[-a,-b],[a,-b],[a,b],[-a,b]],d-2*r,m,x,y,z-d/2+r,p,r);return o;
  }
  function lathe(profile,m,p=group){return mesh(new THREE.LatheGeometry(profile.map(([r,y])=>new THREE.Vector2(r,y)),64),m,0,0,0,p);}
  function bolt(x,y,z,p=group){return ball(.012,.012,.012,bright,x,y,z,p);}
  function dish(radius,x,y,z,p=group,tilt=.72){
    const g=new THREE.Group();g.position.set(x,y,z);g.rotation.x=tilt;p.add(g);
    const depth=radius*.34,pts=[];
    // Cross-section returns along the outer skin, giving the bowl real thickness.
    for(let i=0;i<=24;i++){const r=radius*i/24;pts.push([r,depth*(r/radius)**2]);}
    for(let i=24;i>=0;i--){const r=radius*i/24;pts.push([r,depth*(r/radius)**2-.022]);}
    lathe(pts,white,g);const edge=ring(radius,.012,bright,0,depth,0,g);edge.rotation.x=Math.PI/2;
    for(const angle of [0,2*Math.PI/3,4*Math.PI/3]){
      rod(v(Math.cos(angle)*radius*.84,depth*.72,Math.sin(angle)*radius*.84),v(0,radius*.92,0),.012,silver,g);
    }
    cyl(radius*.095,radius*.12,.11,blue,0,radius*.94,0,g);cyl(radius*.11,radius*.11,.045,white,0,radius*1.04,0,g);
    return g;
  }
  if(role==='auv'){
    // Slender yellow pressure hull, blue ellipsoidal nose, tapered stern.
    const body=lathe([[0,-1.53],[.07,-1.48],[.13,-1.29],[.21,-1.02],[.25,-.73],[.25,.95],[.235,1.13],[0,1.13]],yellow);body.rotation.z=-Math.PI/2;
    const nosePts=[[0,1.1],[.235,1.1]];
    for(let i=1;i<=24;i++){const a=i*Math.PI/48;nosePts.push([.235*Math.cos(a),1.1+.39*Math.sin(a)]);}
    const nose=lathe(nosePts,navy);nose.rotation.z=-Math.PI/2;
    for(const x of [-.75,-.07,.69]){
      const seam=ring(.251,.009,silver,x,0,0);seam.rotation.y=Math.PI/2;
      for(let i=0;i<10;i++){const a=i*Math.PI/5;bolt(x,Math.cos(a)*.256,Math.sin(a)*.256);}
    }
    // Trapezoidal cruciform fins, including the prominent red upper fin.
    const fin=[[-1.43,0],[-.93,0],[-1.03,.48],[-1.36,.51]];
    plate(fin,.028,red,0,0,-.014);
    const bottom=plate(fin,.028,red,0,0,.014);bottom.rotation.x=Math.PI;
    for(const side of [-1,1]){const f=plate(fin,.03,red);f.rotation.x=side*Math.PI/2;}
    cyl(.028,.036,.055,black,-1.18,.54,0);ball(.028,.03,.028,black,-1.18,.57,0);
    for(const x of [.64,.83]){cyl(.042,.049,.06,black,x,.274,0);ball(.042,.04,.042,black,x,.304,0);}
    const loop=ring(.076,.021,red,.18,.33,0);box(.15,.025,.095,silver,.18,.256,0);
    for(const z of [-.239,.239])for(const x of [-.83,-.22,.03,.49,.78,1.0]){
      rounded(.13,.038,.018,.014,navy,x,-.064,z);
    }
    const prop=new THREE.Group();prop.name='tail_propeller';prop.position.x=-1.58;group.add(prop);
    const hub=cyl(.04,.045,.13,bright,0,0,0,prop);hub.rotation.z=Math.PI/2;
    for(let i=0;i<3;i++){
      const blade=plate([[.015,.015],[.045,.18],[.1,.24],[.15,.19],[.11,.045]],.016,yellow,0,0,0,prop,.01);
      blade.rotation.y=Math.PI/2;blade.rotation.x=i*Math.PI*2/3;
    }
    animations.push({object:prop,axis:'x',speed:5});
    group.rotation.y=.36;group.userData.labelHeight=.93;
  }else if(role==='usv'){
    // Hull sections are lofted so the bow/keel slope, rather than a vertical slab.
    const outline=[[-1.51,0],[-1.23,-.31],[-.97,-.48],[.94,-.48],[1.30,-.34],[1.34,.34],[.94,.48],[-.97,.48],[-1.23,.31]];
    function hullSegment(y0,y1,s0,s1,m){
      const positions=[],indices=[],n=outline.length;
      for(const [y,s] of [[y0,s0],[y1,s1]])for(const [x,z]of outline)positions.push(x*s,y,z*s);
      for(let i=0;i<n;i++){const j=(i+1)%n;indices.push(i,j,n+j,i,n+j,n+i);}
      for(let i=1;i<n-1;i++)indices.push(0,i+1,i,n,n+i,n+i+1);
      const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geo.setIndex(indices);geo.computeVertexNormals();return mesh(geo,m);
    }
    hullSegment(-.32,-.13,.72,.92,silver);hullSegment(-.13,.04,.92,1,white);hullSegment(.04,.18,1,1.025,glass);hullSegment(.18,.225,1.025,1.03,white);
    function deck(front,back,y,h,w){
      const shape=[[front,y],[back,y],[back,y+h],[front+.15,y+h]];
      plate(shape,w,white,0,0,-w/2,group,.012);
      box(back-front-.14,.03,w+.06,white,(front+.14+back)/2,y+h+.02,0);
    }
    deck(-.96,1.06,.23,.3,.80);deck(-.61,.74,.56,.26,.68);deck(-.27,.40,.85,.25,.55);
    for(const [y,xs,z] of [[.40,[-.72,-.40,-.08,.24,.56,.88],.407],[.70,[-.36,-.06,.24,.54],.347],[.98,[-.08,.12,.31],.282]]){
      for(const side of [-1,1])for(const x of xs){
        plate([[-.078,-.045],[.072,-.045],[.092,.045],[-.058,.045]],.012,glass,x,y,z*side,group,.002);
      }
    }
    const bridge=box(.012,.11,.41,glass,-.205,1.0,0);bridge.rotation.z=-.5;
    const funnel=new THREE.Group();funnel.position.set(.86,.79,0);funnel.rotation.z=-.12;group.add(funnel);
    cyl(.15,.19,.42,white,0,0,0,funnel);cyl(.157,.169,.105,red,0,.145,0,funnel);
    cyl(.159,.159,.025,bright,0,.215,0,funnel);cyl(.117,.117,.01,black,0,.231,0,funnel);
    const mast=plate([[-.05,0],[.07,0],[.27,.47],[.19,.47]],.045,white,0,1.12,-.023);
    rod(v(-.23,1.27,0),v(.38,1.27,0),.018,bright);box(.06,.055,.06,yellow,-.23,1.27,0);
    box(.16,.025,.09,white,.20,1.59,0);
    // Low rails preserve the rounded, compact silhouette of the reference ship.
    for(const side of [-1,1]){
      for(const x of [-.95,-.55,-.15,.25,.65,1.05])rod(v(x,.23,side*.47),v(x,.32,side*.47),.006,bright);
      rod(v(-.97,.32,side*.47),v(1.06,.32,side*.47),.007,bright);
    }
    group.rotation.y=-.32;group.userData.labelHeight=1.94;
  }else if(role==='uav'){
    // A faceted, chamfered canopy rather than an oval primitive.
    function canopy(y0,y1,w0,w1,d0,d1,m){
      const poly=(w,d)=>[[-w*.65,-d], [w*.65,-d],[w,-d*.55],[w,d*.55],[w*.65,d],[-w*.65,d],[-w,d*.55],[-w,-d*.55]];
      const p=[...poly(w0,d0).map(([x,z])=>[x,y0,z]),...poly(w1,d1).map(([x,z])=>[x,y1,z])];
      const idx=[];for(let i=0;i<8;i++){const j=(i+1)%8;idx.push(i,j,8+j,i,8+j,8+i);}for(let i=1;i<7;i++)idx.push(0,i+1,i,8,8+i,8+i+1);
      const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(p.flat(),3));geo.setIndex(idx);geo.computeVertexNormals();mesh(geo,m);
    }
    canopy(-.12,-.055,.32,.39,.40,.49,white);canopy(-.055,.005,.39,.40,.49,.50,blue);canopy(.005,.20,.40,.30,.50,.40,white);
    canopy(.20,.245,.30,.21,.40,.28,white);rounded(.19,.095,.21,.022,white,0,.28,-.12);rounded(.16,.022,.17,.008,navy,0,.333,-.12);
    for(const x of [-.80,.80])for(const z of [-.68,.68]){
      const arm=new THREE.Group();const dir=Math.atan2(z,x);arm.rotation.y=-dir;group.add(arm);
      const length=Math.hypot(x,z);
      const armMesh=plate([[.19,-.12],[length,-.12],[length,.12],[.36,.17]],.075,white,0,.06,0,arm,.02);armMesh.rotation.x=Math.PI/2;
      const stripe=box(.28,.012,.085,blue,length*.67,.083,0,arm);
      cyl(.116,.135,.17,silver,x,.08,z);cyl(.102,.107,.065,black,x,.198,z);cyl(.09,.105,.048,bright,x,.25,z);
      const rotor=new THREE.Group();rotor.position.set(x,.27,z);rotor.name='rotor';group.add(rotor);
      for(const angle of [0,Math.PI]){
        const blade=plate([[.03,-.037],[.18,-.075],[.49,-.065],[.59,-.02],[.57,.025],[.23,.063],[.10,.05]],.012,navy,0,0,0,rotor,.008);
        blade.rotation.x=Math.PI/2;blade.rotation.z=angle;
      }
      cyl(.083,.083,.045,bright,x,.306,z);animations.push({object:rotor,axis:'y',speed:8});
    }
    for(const side of [-1,1]){
      for(const z of [-.29,.29]){
        const points=[];for(let i=0;i<=14;i++){const t=i/14;points.push(v(side*(.23+.18*Math.sin(t*Math.PI/2)),-.1-.48*t,z*(.9+.4*t)));}
        mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points),20,.028,8,false),white);
      }
      rod(v(side*.41,-.60,-.51),v(side*.41,-.60,.51),.036,bright);
    }
    cyl(.115,.10,.10,black,0,-.19,.20);rod(v(0,-.23,.20),v(0,-.35,.23),.035,silver);
    rounded(.25,.22,.23,.035,navy,0,-.38,.25);const lens=cyl(.083,.083,.045,black,0,-.38,.384);lens.rotation.x=Math.PI/2;
    const rim=ring(.072,.012,silver,0,-.38,.409);const lg=cyl(.053,.053,.01,black,0,-.38,.416);lg.rotation.x=Math.PI/2;ball(.018,.018,.008,glass,-.018,-.36,.425);
    for(const side of [-1,1])for(const z of [-.14,-.04,.06]){const vent=box(.012,.072,.025,black,side*.375,.054,z);vent.rotation.z=side*-.22;}
    group.rotation.y=-.42;group.userData.labelHeight=.86;
  }else if(role==='leo'){
    // Long layered telescope body, exposed silver framework, large blue wings.
    cyl(.245,.275,1.34,black,0,.13,0);cyl(.34,.38,.61,white,0,-.82,0);
    cyl(.275,.30,.34,silver,0,.86,0);cyl(.31,.31,.06,white,0,1.065,0);
    cyl(.052,.052,.011,black,0,1.103,0);const cap=ring(.068,.012,bright,0,1.108,0);cap.rotation.x=Math.PI/2;
    for(const y of [-1.15,-1.05,-.77,-.50,-.35,-.02,.31,.63,.79,.98]){
      const radius=y<-.4?.36:y>.7?.286:.27;cyl(radius,radius,.035,bright,0,y,0);
    }
    for(let i=0;i<12;i++){
      const a=i*Math.PI/6,co=Math.cos(a),si=Math.sin(a);
      rod(v(.283*co,-.43,.283*si),v(.283*co,.73,.283*si),.012,bright);
      for(const y of [-.2,.18,.53]){const eq=box(.085,.15,.035,silver,.253*co,y,.253*si);eq.rotation.y=Math.PI/2-a;}
      if(i%2===0){rod(v(.375*co,-1.12,.375*si),v(.375*co,-.51,.375*si),.021,silver);}
      bolt(.286*co,1.104,.286*si);
    }
    rod(v(-1.65,.2,0),v(1.65,.2,0),.025,silver);
    const cells=mat(0x102a78,.33,.34),cells2=mat(0x142f80,.33,.34),grid=mat(0x7a8cb0,.48,.36);
    for(const side of [-1,1]){
      const wing=new THREE.Group();wing.position.set(side*1.15,.30,0);wing.rotation.x=.18;group.add(wing);
      box(1.45,.026,.95,silver,0,0,0,wing);box(1.40,.015,.91,navy,0,.021,0,wing);
      // Both faces are modelled; rotating behind the satellite exposes cells too.
      for(const face of [-1,1]){
        for(let col=0;col<12;col++)for(let row=0;row<6;row++)box(.105,.007,.139,(col+row)%4===0?cells2:cells,-.637+col*.116,face*.033,-.372+row*.149,wing);
        for(const x of [-.705,-.235,.235,.705])box(.012,.008,.93,bright,x,face*.042,0,wing);
        for(let col=0;col<12;col++)box(.002,.007,.9,grid,-.64+col*.116,face*.042,0,wing);
      }
      rod(v(side*.29,-.34,.06),v(side*.60,-.14,.11),.017,silver);dish(.145,side*.61,-.12,.12,group,.1);
    }
    group.rotation.z=-.30;group.rotation.y=.28;group.userData.labelHeight=1.62;
  }else if(role==='shore'){
    // Exposed coastal ground. The station slab rests on the grass terrace;
    // the sloped sandy bank and stone toe continue below the water plane.
    if (options.coastalBase !== false) {
    const earth=mat(0x897454,.02,.95), sand=mat(0xc6ad77,.02,.92);
    const grass=mat(0x638550,.01,.95), stone=mat(0x7c8990,.05,.9);
    const coast=[[-2.25,-.95],[-1.83,-1.65],[.75,-1.78],[2.38,-1.45],[2.55,.64],[1.65,1.48],[-.35,1.62],[-1.92,.92]];
    function groundLayer(top,bottom,upperScale,lowerScale,material){
      const positions=[],indices=[],n=coast.length;
      for(const [y,s] of [[bottom,lowerScale],[top,upperScale]])for(const [x,z] of coast)positions.push(x*s,y,z*s);
      for(let i=0;i<n;i++){const j=(i+1)%n;indices.push(i,n+j,j,i,n+i,n+j);}
      for(let i=1;i<n-1;i++)indices.push(0,i,i+1,n,n+i+1,n+i);
      const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.setIndex(indices);geometry.computeVertexNormals();
      mesh(geometry,material,0,0,0,group,'coastal_ground');
    }
    groundLayer(-.40,-1.12,1.04,1.15,earth);
    groundLayer(-.065,-.40,.88,1.04,sand);
    groundLayer(-.032,-.065,.87,.88,grass);
    // Walkway on land from the front door to the coastal edge.
    box(.55,.018,.59,sand,-.24,-.022,1.02);
    for(let i=0;i<12;i++){
      const t=i/11,x=-1.8+t*3.65,z=1.12+.26*Math.sin(t*Math.PI);
      const rock=mesh(new THREE.DodecahedronGeometry(.19+(i%3)*.025,0),stone,x,-.35,z);
      rock.scale.set(1.15,.85,.8);rock.rotation.set(i*.37,i*.61,i*.19);
    }
    }
    // Small white station, cobalt stripe, roof dish and separate open lattice mast.
    rounded(2.55,.09,1.38,.025,silver,0,.015,0);
    rounded(1.72,.87,1.08,.025,white,.30,.49,0);
    box(1.733,.075,1.093,blue,.30,.25,0);rounded(1.84,.075,1.19,.022,bright,.30,.975,0);
    box(1.70,.018,1.05,white,.30,1.02,0);
    rounded(.38,.65,.028,.012,silver,-.24,.385,.558);box(.32,.60,.015,white,-.24,.388,.58);
    box(.44,.04,.10,bright,-.24,.74,.60);box(.13,.048,.03,bright,-.24,.83,.56);
    rod(v(-.11,.37,.604),v(-.11,.41,.604),.009,silver);ball(.017,.012,.012,silver,-.11,.405,.615);
    for(const x of [.24,.65,1.04]){
      box(.32,.33,.025,silver,x,.64,.555);box(.272,.282,.014,glass,x,.64,.575);
      plate([[-.13,-.14],[-.07,-.14],[.13,.14],[.065,.14]],.002,mat(0x70b7e4,.1,.25),x,.64,.585,group,0);
    }
    for(const z of [-.23,.20]){box(.012,.23,.21,silver,-.57,.59,z);for(let i=0;i<5;i++)box(.014,.015,.17,black,-.58,.51+i*.035,z);}
    rounded(.35,.25,.29,.014,bright,-.24,1.17,-.05);for(let i=0;i<5;i++)box(.25,.018,.01,black,-.24,1.09+i*.036,.103);
    cyl(.22,.26,.24,silver,.68,1.15,0);cyl(.224,.23,.065,blue,.68,1.18,0);cyl(.29,.29,.025,bright,.68,1.035,0);
    for(let i=0;i<8;i++){const a=i*Math.PI/4;cyl(.018,.018,.025,silver,.68+Math.cos(a)*.255,1.06,Math.sin(a)*.255);}
    const mount=plate([[-.13,0],[.14,0],[.19,.28],[.05,.32],[-.06,.24]],.15,silver,.68,1.25,-.075);
    dish(.51,.68,1.56,0,group,.85);
    const tx=-.96;
    for(const dx of [-.135,.135])for(const z of [-.135,.135]){
      box(.11,.09,.11,bright,tx+dx,.11,z);rod(v(tx+dx,.13,z),v(tx+dx,2.34,z),.021,bright);
    }
    for(let k=0;k<4;k++){
      const y=.16+k*.53;box(.36,.035,.36,silver,tx,y,0);
      for(const side of [-1,1]){
        rod(v(tx-.135,y,side*.135),v(tx+.135,y+.53,side*.135),.013,bright);rod(v(tx+.135,y,side*.135),v(tx-.135,y+.53,side*.135),.013,bright);
        rod(v(tx+side*.135,y,-.135),v(tx+side*.135,y+.53,.135),.013,bright);
      }
    }
    for(const x of [tx-.23,tx+.23]){
      rod(v(tx,2.0,.02),v(x,2.0,.13),.024,silver);rounded(.135,.44,.10,.025,white,x,2.04,.16);
    }
    box(.36,.035,.36,bright,tx,2.37,0);cyl(.083,.11,.11,white,tx,2.44,0);cyl(.087,.087,.05,blue,tx,2.43,0);
    rod(v(tx,2.48,0),v(tx,2.87,0),.018,bright);ball(.037,.037,.037,bright,tx,2.89,0);
    group.rotation.y=-.32;group.userData.labelHeight=3.12;
  }else{throw new Error(`Unknown device role: ${role}`);}
  group.userData.animations=animations;
  group.userData.reference=`assets/${role}-cutout.png`;
  group.userData.reconstruction='solid-mesh-reference-v2';
  batchStaticMeshes(group,animations);
  return group;
}

// Merge stationary parts by material to keep 14 detailed models responsive.
// Moving propellers keep independent transforms and export as separate meshes.
function batchStaticMeshes(root,animations){
  root.updateMatrixWorld(true);const inverse=root.matrixWorld.clone().invert();
  const moving=new Set(animations.map(a=>a.object)),bins=new Map(),original=[];
  function collect(o){
    if(moving.has(o))return;
    if(o.isMesh){
      const g=o.geometry.clone().applyMatrix4(inverse.clone().multiply(o.matrixWorld));
      const key=o.material.uuid;if(!bins.has(key))bins.set(key,{material:o.material,positions:[],normals:[],indices:[]});
      const bin=bins.get(key),offset=bin.positions.length/3;
      for(const value of g.attributes.position.array)bin.positions.push(value);
      for(const value of g.attributes.normal.array)bin.normals.push(value);
      if(g.index)for(const value of g.index.array)bin.indices.push(offset+value);
      else for(let i=0;i<g.attributes.position.count;i++)bin.indices.push(offset+i);
      g.dispose();original.push(o);
    }
    for(const child of o.children)collect(child);
  }
  for(const child of root.children)collect(child);
  for(const o of original){o.parent.remove(o);o.geometry.dispose();}
  for(const child of [...root.children])if(!moving.has(child))root.remove(child);
  for(const b of bins.values()){
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(b.positions,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(b.normals,3));g.setIndex(b.indices);g.computeBoundingSphere();
    const m=new THREE.Mesh(g,b.material);m.name=`${root.name}_structure`;root.add(m);
  }
}
