/* ==========================================================
   阀门三维解剖图鉴 · Valve Anatomy
   基于 three.js 的交互式阀门结构演示
   ========================================================== */
(function () {
  'use strict';

  var boot = document.getElementById('boot');
  if (!window.THREE) {
    boot.innerHTML = '<p>three.js 资源加载失败</p>';
    return;
  }

  /* ============================================================
     一、渲染器 / 场景 / 相机
     ============================================================ */
  var stage = document.getElementById('stage');
  var renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.localClippingEnabled = true;
  stage.appendChild(renderer.domElement);
  var canvas = renderer.domElement;

  var scene = new THREE.Scene();
  var camera = new THREE.PerspectiveCamera(36, window.innerWidth / window.innerHeight, 0.1, 120);

  /* 轨道视角（自实现的轻量控制器） */
  var view = {
    theta: 0.68, phi: 1.10, dist: 9.8,
    tTheta: 0.68, tPhi: 1.10, tDist: 9.8,
    target: new THREE.Vector3(-0.1, 0.15, 0),
    tTarget: new THREE.Vector3(-0.1, 0.15, 0)
  };
  var _sph = new THREE.Spherical(9.8, 1.10, 0.68);

  var _camTarget = new THREE.Vector3();

  function syncCamera() {
    view.theta += (view.tTheta - view.theta) * 0.14;
    view.phi += (view.tPhi - view.phi) * 0.14;
    view.dist += (view.tDist - view.dist) * 0.12;
    view.target.lerp(view.tTarget, 0.12);
    _camTarget.copy(view.target);
    _camTarget.y += 0.55 * explodeCur;
    var effDist = view.dist * (1 + 0.26 * explodeCur + 0.03 * (sectionOn ? 1 : 0));
    _sph.set(effDist, view.phi, view.theta);
    camera.position.setFromSpherical(_sph).add(_camTarget);
    camera.lookAt(_camTarget);
    head.position.copy(camera.position);
    head.target.position.copy(_camTarget);
    head.target.updateMatrixWorld();
  }

  /* ============================================================
     二、环境贴图（程序化生成，无外部依赖）
     ============================================================ */
  function makeEnvTexture() {
    var c = document.createElement('canvas');
    c.width = 512; c.height = 256;
    var g = c.getContext('2d');
    var grd = g.createLinearGradient(0, 0, 0, 256);
    grd.addColorStop(0, '#31485c');
    grd.addColorStop(0.42, '#16232e');
    grd.addColorStop(0.52, '#0b1116');
    grd.addColorStop(1, '#070b10');
    g.fillStyle = grd;
    g.fillRect(0, 0, 512, 256);

    function blob(x, y, r, col) {
      var rg = g.createRadialGradient(x, y, 0, x, y, r);
      rg.addColorStop(0, col);
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = rg;
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
    blob(120, 42, 118, 'rgba(178,224,255,0.95)');
    blob(352, 30, 88, 'rgba(255,226,186,0.72)');
    blob(452, 96, 96, 'rgba(90,190,225,0.42)');
    blob(240, 150, 150, 'rgba(28,58,78,0.55)');

    var tex = new THREE.CanvasTexture(c);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  var pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  scene.environment = pmrem.fromEquirectangular(makeEnvTexture()).texture;

  /* ============================================================
     三、灯光
     ============================================================ */
  scene.add(new THREE.HemisphereLight(0xa8cbe0, 0x080d12, 1.05));

  var key = new THREE.DirectionalLight(0xffffff, 2.5);
  key.position.set(5.2, 8.5, 6.0);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 30;
  key.shadow.camera.left = -6; key.shadow.camera.right = 6;
  key.shadow.camera.top = 6; key.shadow.camera.bottom = -6;
  key.shadow.bias = -0.0012;
  key.shadow.normalBias = 0.02;
  scene.add(key);

  var rim = new THREE.DirectionalLight(0x74cfe8, 1.15);
  rim.position.set(-6.5, 3.5, -5.5);
  scene.add(rim);

  var fill = new THREE.DirectionalLight(0xffd0a0, 0.95);
  fill.position.set(3.0, -2.5, 4.5);
  scene.add(fill);

  /* 跟随相机的补光：保证剖切后内部结构清晰可读 */
  var head = new THREE.DirectionalLight(0xdcefff, 0.85);
  head.position.set(6, 3, 6);
  scene.add(head);
  scene.add(head.target);

  /* ============================================================
     四、地面
     ============================================================ */
  var floor = new THREE.Mesh(
    new THREE.CircleGeometry(9, 64),
    new THREE.MeshStandardMaterial({ color: 0x080d12, roughness: 0.94, metalness: 0.12 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -1.02;
  floor.receiveShadow = true;
  scene.add(floor);

  var grid = new THREE.GridHelper(18, 36, 0x1f5468, 0x123039);
  grid.position.y = -1.01;
  grid.material.transparent = true;
  grid.material.opacity = 0.42;
  grid.material.depthWrite = false;
  scene.add(grid);

  /* ============================================================
     五、剖切平面 & 材质工厂
     ============================================================ */
  var clipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 50);
  var materials = [];

  function mat(color, opt) {
    var m = new THREE.MeshStandardMaterial(Object.assign({
      color: color,
      metalness: 0.9,
      roughness: 0.3,
      side: THREE.DoubleSide,
      envMapIntensity: 1.0
    }, opt || {}));
    m.clippingPlanes = [clipPlane];
    m.clipShadows = true;
    materials.push(m);
    return m;
  }

  /* ============================================================
     六、几何辅助
     ============================================================ */
  function lathe(pts, seg) {
    var v = [];
    for (var i = 0; i < pts.length; i++) v.push(new THREE.Vector2(pts[i][0], pts[i][1]));
    return new THREE.LatheGeometry(v, seg || 56);
  }

  /* 沿 Y 轴的环形（rIn/rOut/高） */
  function ringY(rIn, rOut, h, seg) {
    return lathe([
      [rIn, -h / 2], [rOut, -h / 2], [rOut, h / 2], [rIn, h / 2], [rIn, -h / 2]
    ], seg || 48);
  }

  /* 沿 X 轴的环形 */
  function ringX(rIn, rOut, h, seg) {
    var g = ringY(rIn, rOut, h, seg);
    g.rotateZ(Math.PI / 2);
    return g;
  }

  /* ============================================================
     七、装配工厂
     ============================================================ */
  function createRig() {
    var rig = {
      group: new THREE.Group(),
      parts: [],
      explodes: [],
      labels: []
    };
    rig.add = function (mesh, meta, opt) {
      opt = opt || {};
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.meta = meta || null;
      rig.group.add(mesh);
      if (meta) rig.parts.push(mesh);
      if (opt.explode) {
        rig.explodes.push({ obj: mesh, base: mesh.position.clone(), off: opt.explode.clone() });
      }
      if (meta && opt.label !== false) {
        rig.labels.push({ mesh: mesh, text: meta.name, offset: opt.labelOffset || new THREE.Vector3() });
      }
      return mesh;
    };
    return rig;
  }

  /* ============================================================
     八、球阀模型
     ============================================================ */
  function buildBall() {
    var rig = createRig();
    var MB = mat(0x4f5b67, { metalness: 0.6, roughness: 0.42 });   // 阀体
    var MC = mat(0x6e7c88, { metalness: 0.62, roughness: 0.4 });   // 阀盖
    var MS = mat(0xcbd6de, { metalness: 0.88, roughness: 0.2 });   // 球芯
    var MT = mat(0xe7e3d5, { metalness: 0.04, roughness: 0.66 });  // 阀座 PTFE
    var MR = mat(0xb8c4cc, { metalness: 1.0, roughness: 0.22 });   // 阀杆
    var MG = mat(0x97a3ad, { metalness: 0.92, roughness: 0.3 });   // 压盖
    var MH = mat(0xd8503a, { metalness: 0.22, roughness: 0.52 });  // 手柄
    var MBolt = mat(0x9aa4ad, { metalness: 1.0, roughness: 0.26 }); // 螺栓

    /* --- 阀体 --- */
    var bodyPts = [
      [0.30, -1.52], [0.30, -0.62], [0.33, -0.56], [0.49, -0.47], [0.542, -0.24], [0.558, 0],
      [0.542, 0.24], [0.49, 0.47], [0.33, 0.56], [0.30, 0.62], [0.30, 1.52],
      [0.90, 1.52], [0.90, 1.41], [0.60, 1.37], [0.572, 1.10], [0.55, 0.80], [0.598, 0.63],
      [0.692, 0.45], [0.774, 0.24], [0.815, 0], [0.774, -0.24], [0.692, -0.45], [0.598, -0.63],
      [0.55, -0.80], [0.572, -1.10], [0.60, -1.37], [0.90, -1.41], [0.90, -1.52], [0.30, -1.52]
    ];
    var gBody = lathe(bodyPts, 64);
    gBody.rotateZ(-Math.PI / 2);
    var body = new THREE.Mesh(gBody, MB);
    rig.add(body, {
      name: '阀体', en: 'BODY',
      desc: '阀门的承压壳体，内部形成球腔与直通流道。两端的法兰盘用于与管道连接，整体承受介质压力并包裹所有内件。',
      tags: ['承压件', '铸钢 WCB', '法兰连接']
    }, { labelOffset: new THREE.Vector3(-1.15, -0.62, 0) });

    /* --- 法兰螺栓 --- */
    var boltGeo = new THREE.CylinderGeometry(0.036, 0.036, 0.24, 8);
    boltGeo.rotateZ(Math.PI / 2);
    var nutGeo = new THREE.CylinderGeometry(0.062, 0.062, 0.055, 6);
    nutGeo.rotateZ(Math.PI / 2);
    [-1, 1].forEach(function (sx) {
      for (var i = 0; i < 8; i++) {
        var a = (i / 8) * Math.PI * 2 + Math.PI / 8;
        var b = new THREE.Mesh(boltGeo, MBolt);
        b.position.set(sx * 1.46, Math.sin(a) * 0.755, Math.cos(a) * 0.755);
        b.castShadow = true;
        rig.group.add(b);
        var n = new THREE.Mesh(nutGeo, MBolt);
        n.position.set(sx * 1.58, Math.sin(a) * 0.755, Math.cos(a) * 0.755);
        n.castShadow = true;
        rig.group.add(n);
      }
    });

    /* --- 阀体加强环（铸造凸环） --- */
    [0.86, 1.18].forEach(function (x) {
      [-1, 1].forEach(function (s) {
        var rr = new THREE.Mesh(ringX(0.50, 0.612, 0.075, 48), MB);
        rr.position.x = x * s;
        rr.castShadow = true;
        rr.receiveShadow = true;
        rig.group.add(rr);
      });
    });

    /* --- 球芯 --- */
    var R = 0.52, rh = 0.30;
    var y0 = Math.sqrt(R * R - rh * rh);
    var ballPts = [[rh, -y0], [rh, y0]];
    for (var i = 1; i <= 18; i++) {
      var yy = y0 - (2 * y0 * i) / 18;
      ballPts.push([Math.sqrt(Math.max(0.0004, R * R - yy * yy)), yy]);
    }
    var gBall = lathe(ballPts, 56);
    gBall.rotateZ(-Math.PI / 2);
    var ball = new THREE.Mesh(gBall, MS);
    rig.add(ball, {
      name: '球芯', en: 'BALL',
      desc: '带圆形通孔的不锈钢球体，是球阀的启闭件。绕垂直轴线旋转 90°，通孔与流道对齐即全开；再转 90°，球面封死流道。表面经镜面研磨，粗糙度可达 Ra0.2。',
      tags: ['启闭件', '不锈钢 CF8M', '90° 旋转']
    }, {
      explode: new THREE.Vector3(0, 0.42, 1.05),
      labelOffset: new THREE.Vector3(0, 0.06, 0.05)
    });

    /* --- 阀座（左右） --- */
    [-1, 1].forEach(function (s) {
      var pts = [
        [0.327, 0.405 * s], [0.245, 0.468 * s], [0.52, 0.468 * s], [0.52, 0.405 * s], [0.327, 0.405 * s]
      ];
      var gSeat = lathe(pts, 48);
      gSeat.rotateZ(-Math.PI / 2);
      var seat = new THREE.Mesh(gSeat, MT);
      rig.add(seat, {
        name: '阀座', en: 'SEAT',
        desc: '聚四氟乙烯（PTFE）制成的弹性密封环，内表面为球面，紧贴球芯。介质压力把它压向球体，形成进出口双向密封，是球阀零泄漏的关键。',
        tags: ['软密封', 'PTFE', '双向密封']
      }, {
        explode: new THREE.Vector3(0.85 * s, 0, 0),
        labelOffset: new THREE.Vector3(0.42 * s, -0.3, 0),
        label: s > 0
      });
    });

    /* --- 阀杆 --- */
    var gStem = new THREE.CylinderGeometry(0.072, 0.072, 0.86, 24);
    var stem = new THREE.Mesh(gStem, MR);
    stem.position.y = 0.76;
    rig.add(stem, {
      name: '阀杆', en: 'STEM',
      desc: '连接手柄与球芯，传递操作扭矩。上端设有防吹出凸台（anti-blowout），防止阀腔异常升压时阀杆被顶出，属于安全设计。',
      tags: ['传力件', '2Cr13 / 304', '防吹出']
    }, {
      explode: new THREE.Vector3(0, 1.05, 0),
      labelOffset: new THREE.Vector3(0.32, 1.02, 0)
    });

    /* --- 阀盖 --- */
    var gBonnet = new THREE.CylinderGeometry(0.36, 0.545, 0.3, 36);
    var bonnet = new THREE.Mesh(gBonnet, MC);
    bonnet.position.y = 0.92;
    rig.add(bonnet, {
      name: '阀盖', en: 'BONNET',
      desc: '封闭阀体上部，与阀体之间通过螺栓法兰连接，内部构成填料函。检修时可拆下阀盖更换填料或阀杆密封圈。',
      tags: ['可拆卸', '含填料函']
    }, {
      explode: new THREE.Vector3(0, 0.72, 0),
      labelOffset: new THREE.Vector3(-0.45, 0.95, 0)
    });

    /* --- 填料压盖 --- */
    var gGland = new THREE.CylinderGeometry(0.235, 0.265, 0.15, 24);
    var gland = new THREE.Mesh(gGland, MG);
    gland.position.y = 1.11;
    rig.add(gland, {
      name: '填料压盖', en: 'GLAND',
      desc: '压紧填料（PTFE 或石墨盘根），使阀杆周围形成动密封。压得过松会外漏，过紧则会显著增大操作扭矩并加速阀杆磨损。',
      tags: ['动密封', '可调节预紧']
    }, {
      explode: new THREE.Vector3(0, 1.42, 0),
      labelOffset: new THREE.Vector3(0.44, 1.16, 0)
    });

    /* --- 手柄组 --- */
    var handleGroup = new THREE.Group();
    var MHub = mat(0x97a3ad, { metalness: 0.92, roughness: 0.3 });
    var hub = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.14, 24), MHub);
    hub.position.y = 1.2;
    hub.castShadow = true;
    handleGroup.add(hub);
    var bar = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.072, 0.124), MH);
    bar.position.y = 1.26;
    bar.castShadow = true;
    handleGroup.add(bar);
    [-0.78, 0.78].forEach(function (x) {
      var knob = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.088, 0.124, 18), MH);
      knob.position.set(x, 1.26, 0);
      knob.castShadow = true;
      handleGroup.add(knob);
    });
    rig.group.add(handleGroup);
    rig.explodes.push({ obj: handleGroup, base: new THREE.Vector3(0, 0, 0), off: new THREE.Vector3(0, 1.9, 0) });
    rig.labels.push({ mesh: handleGroup, text: '手柄', offset: new THREE.Vector3(0.82, 1.26, 0) });

    /* 注册手柄的可拾取代理（用一个不可见薄片） */
    var proxy = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.3, 0.3), MH);
    proxy.position.y = 1.26;
    proxy.visible = false;
    proxy.userData.meta = {
      name: '手柄', en: 'HANDLE',
      desc: '手动操作机构。手柄与流道平行表示全开，旋转 90° 与流道垂直即为全关。启闭只需 1/4 圈，是球阀响应最快的操作方式。',
      tags: ['手动', '1/4 圈', '带锁定孔']
    };
    proxy.userData.isProxy = true;
    proxy.userData.operable = true;
    handleGroup.add(proxy);
    rig.parts.push(proxy);

    rig.apply = function (open) {
      var ang = (1 - open) * Math.PI / 2;
      ball.rotation.y = ang;
      handleGroup.rotation.y = ang;
    };
    rig.hint = '球芯 90° 旋转 / 双向软密封';
    return rig;
  }

  /* ============================================================
     九、闸阀模型
     ============================================================ */
  function buildGate() {
    var rig = createRig();
    var MB = mat(0x5a6671, { metalness: 0.5, roughness: 0.46 });
    var MC = mat(0x6e7c88, { metalness: 0.62, roughness: 0.4 });
    var MGate = mat(0xc7d2da, { metalness: 1.0, roughness: 0.2 });
    var MR = mat(0xb8c4cc, { metalness: 1.0, roughness: 0.24 });
    var MHW = mat(0xd8503a, { metalness: 0.22, roughness: 0.52 });
    var MSeat = mat(0xcdd6dd, { metalness: 0.95, roughness: 0.34 });
    var MBolt = mat(0x9aa4ad, { metalness: 1.0, roughness: 0.26 });

    var bodyPts = [
      [0.30, -1.50], [0.30, -0.56], [0.395, -0.45], [0.42, 0], [0.395, 0.45], [0.30, 0.56], [0.30, 1.50],
      [0.86, 1.50], [0.86, 1.39], [0.54, 1.35], [0.52, 1.00], [0.50, 0.60], [0.56, 0.44],
      [0.60, 0.22], [0.62, 0], [0.60, -0.22], [0.56, -0.44], [0.50, -0.60], [0.52, -1.00],
      [0.54, -1.35], [0.86, -1.39], [0.86, -1.50], [0.30, -1.50]
    ];
    var gBody = lathe(bodyPts, 64);
    gBody.rotateZ(-Math.PI / 2);
    var body = new THREE.Mesh(gBody, MB);
    rig.add(body, {
      name: '阀体', en: 'BODY',
      desc: '直通式承压壳体，中部膨大形成闸板升降腔。介质在阀体内沿直线通过，全开时几乎没有方向改变，这是闸阀流阻极小的根本原因。',
      tags: ['直通式', '铸钢 WCB']
    }, { labelOffset: new THREE.Vector3(-1.2, -0.58, 0) });

    /* 法兰螺栓 */
    var boltGeo = new THREE.CylinderGeometry(0.036, 0.036, 0.24, 8);
    boltGeo.rotateZ(Math.PI / 2);
    var nutGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.05, 6);
    nutGeo.rotateZ(Math.PI / 2);
    [-1, 1].forEach(function (sx) {
      for (var i = 0; i < 8; i++) {
        var a = (i / 8) * Math.PI * 2 + Math.PI / 8;
        var b = new THREE.Mesh(boltGeo, MBolt);
        b.position.set(sx * 1.44, Math.sin(a) * 0.72, Math.cos(a) * 0.72);
        b.castShadow = true;
        rig.group.add(b);
        var n = new THREE.Mesh(nutGeo, MBolt);
        n.position.set(sx * 1.56, Math.sin(a) * 0.72, Math.cos(a) * 0.72);
        n.castShadow = true;
        rig.group.add(n);
      }
    });

    /* 阀座 */
    [-1, 1].forEach(function (s) {
      var seat = new THREE.Mesh(ringX(0.295, 0.40, 0.055, 48), MSeat);
      seat.position.x = 0.12 * s;
      rig.add(seat, {
        name: '阀座密封面', en: 'SEAT',
        desc: '闸板与阀体贴合的环形密封面，通常堆焊硬质合金（如司太立合金）以提高耐磨与抗冲蚀能力。',
        tags: ['金属密封', '堆焊硬质合金']
      }, { label: false });
    });

    /* 闸板 + 阀杆 组 */
    var gateGroup = new THREE.Group();
    var gateGeo = new THREE.CylinderGeometry(0.355, 0.355, 0.11, 48);
    gateGeo.rotateZ(Math.PI / 2);
    var gate = new THREE.Mesh(gateGeo, MGate);
    gate.castShadow = true;
    gateGroup.add(gate);
    gate.userData.meta = {
      name: '闸板', en: 'GATE',
      desc: '圆形（或楔形）启闭件，垂直于流道升降。全开时完全退出流道，介质形成直线通路；关闭时下压，外缘与阀座金属密封面贴合。半开状态下闸板会被高速介质冲刷，因此闸阀只作全开 / 全关使用。',
      tags: ['启闭件', '升降运动', '不宜节流']
    };
    gate.userData.isProxy = true;

    var stemGeo = new THREE.CylinderGeometry(0.055, 0.055, 2.0, 20);
    var stem = new THREE.Mesh(stemGeo, MR);
    stem.position.y = 0.95;
    stem.castShadow = true;
    gateGroup.add(stem);
    stem.userData.meta = {
      name: '阀杆', en: 'STEM',
      desc: '明杆闸阀的阀杆与闸板一同升降，露出的螺纹长度直接反映开度；暗杆闸阀的阀杆只旋转不升降，阀杆不占用外部空间，适合安装空间受限的场合。',
      tags: ['明杆 / 暗杆', '梯形螺纹', '不锈钢']
    };
    gateGroup.add(stem);
    rig.group.add(gateGroup);
    rig.parts.push(gate, stem);
    rig.labels.push({ mesh: gate, text: '闸板', offset: new THREE.Vector3(-0.02, 0.06, 0.16) });
    rig.labels.push({ mesh: stem, text: '阀杆', offset: new THREE.Vector3(0.24, 1.42, 0) });

    /* 阀体颈部（连接阀盖，空心以便闸板进入） */
    var neckPts = [
      [0.372, 0.36], [0.372, 0.96], [0.424, 0.96], [0.50, 0.36], [0.372, 0.36]
    ];
    var neck = new THREE.Mesh(lathe(neckPts, 48), MB);
    neck.castShadow = true;
    neck.receiveShadow = true;
    rig.group.add(neck);

    var neckFlange = new THREE.Mesh(new THREE.CylinderGeometry(0.60, 0.60, 0.08, 48), MC);
    neckFlange.position.y = 0.96;
    rig.group.add(neckFlange);

    /* 阀盖 */
    var bonnet = new THREE.Mesh(new THREE.CylinderGeometry(0.385, 0.46, 0.30, 40), MC);
    bonnet.position.y = 1.15;
    rig.add(bonnet, {
      name: '阀盖', en: 'BONNET',
      desc: '封闭阀体上部并构成填料函，通过螺栓法兰与阀体连接。拆卸阀盖后可取出闸板与阀杆进行检修。',
      tags: ['含填料函', '螺栓连接']
    }, {
      explode: new THREE.Vector3(0, 1.15, 0),
      labelOffset: new THREE.Vector3(-0.5, 1.18, 0)
    });

    /* 填料函 */
    var pack = new THREE.Mesh(ringY(0.062, 0.20, 0.20, 32), mat(0x2f3a42, { metalness: 0.3, roughness: 0.85 }));
    pack.position.y = 1.38;
    rig.add(pack, {
      name: '填料', en: 'PACKING',
      desc: '阀杆与阀盖之间的动密封件，多为石墨或 PTFE 编织盘根。由压盖压紧后阻止介质沿阀杆外泄；此处也是阀门最常见的泄漏点。',
      tags: ['动密封', '石墨盘根']
    }, { explode: new THREE.Vector3(0, 1.75, 0), label: false });

    var gland = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 0.1, 28), MGate);
    gland.position.y = 1.52;
    rig.group.add(gland);

    /* 支架（轭架） */
    var yokeL = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.52, 0.09), MC);
    yokeL.position.set(-0.27, 1.75, 0);
    yokeL.castShadow = true;
    rig.group.add(yokeL);
    var yokeR = yokeL.clone();
    yokeR.position.x = 0.27;
    rig.group.add(yokeR);

    /* 手轮 */
    var hwGroup = new THREE.Group();
    var rimT = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.042, 12, 40), MHW);
    rimT.rotation.x = Math.PI / 2;
    rimT.castShadow = true;
    hwGroup.add(rimT);
    for (var k = 0; k < 3; k++) {
      var spoke = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.028, 0.05), MHW);
      spoke.rotation.y = (k / 3) * Math.PI * 2;
      spoke.castShadow = true;
      hwGroup.add(spoke);
    }
    var hwHub = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.16, 20), MHW);
    hwHub.castShadow = true;
    hwGroup.add(hwHub);
    hwGroup.position.y = 2.02;
    rig.group.add(hwGroup);
    rig.explodes.push({ obj: hwGroup, base: new THREE.Vector3(0, 2.02, 0), off: new THREE.Vector3(0, 1.5, 0) });
    rig.labels.push({ mesh: hwGroup, text: '手轮', offset: new THREE.Vector3(0.46, 2.06, 0) });

    var hwProxy = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.44, 0.14, 24), MHW);
    hwProxy.visible = false;
    hwProxy.userData.meta = {
      name: '手轮', en: 'HANDWHEEL',
      desc: '手动操作机构，通过阀杆螺母把旋转转化为直线运动。闸阀全行程通常需要旋转 8~20 圈，启闭耗时长；在大口径场合常改用电动或伞齿轮驱动。',
      tags: ['多圈操作', '可换电动']
    };
    hwGroup.add(hwProxy);
    rig.parts.push(hwProxy);
    hwProxy.userData.isProxy = true;
    hwProxy.userData.operable = true;

    rig.apply = function (open) {
      gateGroup.position.y = open * 0.70;
      hwGroup.rotation.y = open * Math.PI * 4;
    };
    rig.hint = '闸板垂直升降 / 直线流道';
    return rig;
  }

  /* ============================================================
     十、蝶阀模型
     ============================================================ */
  function buildButterfly() {
    var rig = createRig();
    var MB = mat(0x5f6b76, { metalness: 0.5, roughness: 0.46 });
    var MD = mat(0xdae4ec, { metalness: 0.72, roughness: 0.28 });
    var MR = mat(0xb8c4cc, { metalness: 1.0, roughness: 0.24 });
    var MRub = mat(0x28323a, { metalness: 0.15, roughness: 0.82 });
    var MDrv = mat(0x3f4a54, { metalness: 0.6, roughness: 0.45 });
    var MLever = mat(0xd8503a, { metalness: 0.22, roughness: 0.52 });

    var bodyPts = [
      [0.30, -0.26], [0.30, 0.26], [0.80, 0.26], [0.80, 0.18], [0.62, 0.15],
      [0.62, -0.15], [0.80, -0.18], [0.80, -0.26], [0.30, -0.26]
    ];
    var gBody = lathe(bodyPts, 56);
    gBody.rotateZ(-Math.PI / 2);
    var body = new THREE.Mesh(gBody, MB);
    rig.add(body, {
      name: '阀体', en: 'BODY',
      desc: '短圆筒结构，长度仅为同口径闸阀的 1/3 左右。对夹式蝶阀靠管道法兰直接夹紧，无需自身法兰，重量轻、安装空间小。',
      tags: ['对夹 / 法兰', '结构长度短']
    }, { labelOffset: new THREE.Vector3(-0.75, -0.55, 0) });

    /* 橡胶密封圈 */
    var rubber = new THREE.Mesh(ringX(0.294, 0.345, 0.44, 48), MRub);
    rig.add(rubber, {
      name: '橡胶密封圈', en: 'SEAT LINER',
      desc: 'EPDM 或 NBR 橡胶衬里，与蝶板外缘挤压形成软密封。软密封可实现零泄漏，但受橡胶耐温限制（EPDM 约 -40~120 ℃），不适用于高温介质。',
      tags: ['软密封', 'EPDM / NBR', '零泄漏']
    }, {
      explode: new THREE.Vector3(1.0, 0, 0),
      labelOffset: new THREE.Vector3(0.4, 0.42, 0)
    });

    /* 蝶板 */
    var discGeo = new THREE.CylinderGeometry(0.30, 0.30, 0.085, 48);
    discGeo.rotateZ(Math.PI / 2);
    var disc = new THREE.Mesh(discGeo, MD);
    rig.add(disc, {
      name: '蝶板', en: 'DISC',
      desc: '圆盘形启闭件，绕自身轴线旋转 90°。垂直流向时阻断介质，平行流向时全开，此时仅剩板厚扰动流场，形成一定流阻。它是蝶阀唯一的运动部件。',
      tags: ['启闭件', '90° 旋转', '流阻中等']
    }, {
      explode: new THREE.Vector3(0, 0.25, 1.0),
      labelOffset: new THREE.Vector3(0, 0, 0.1)
    });

    /* 蝶板轴毂 */
    var hub = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.20, 20), MD);
    hub.position.y = 0.0;
    disc.add(hub);

    /* 阀杆 */
    var stem = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.92, 20), MR);
    stem.position.y = 0.30;
    rig.add(stem, {
      name: '阀杆', en: 'STEM',
      desc: '连接蝶板与驱动装置，下端插入蝶板轴毂传递扭矩。阀杆只旋转、不升降，是蝶阀结构紧凑的重要原因。',
      tags: ['传力件', '只旋转', '不锈钢']
    }, {
      explode: new THREE.Vector3(0, 1.05, 0),
      labelOffset: new THREE.Vector3(0.3, 0.72, 0)
    });

    /* 上部凸台 */
    var boss = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.22, 0.34, 32), MB);
    boss.position.y = 0.40;
    rig.group.add(boss);

    /* 两侧管道短节（表示安装管段，流体在其中流动） */
    var MPipe = mat(0x414c56, { metalness: 0.55, roughness: 0.5 });
    [-1, 1].forEach(function (s) {
      var p = new THREE.Mesh(ringX(0.295, 0.352, 0.52, 36), MPipe);
      p.position.x = s * 0.52;
      p.castShadow = true;
      p.receiveShadow = true;
      rig.group.add(p);

      var pf = new THREE.Mesh(ringX(0.295, 0.465, 0.07, 40), MPipe);
      pf.position.x = s * 0.755;
      pf.castShadow = true;
      pf.receiveShadow = true;
      rig.group.add(pf);
    });

    /* 蜗轮箱 */
    var drv = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.26, 0.30), MDrv);
    drv.position.y = 0.72;
    rig.add(drv, {
      name: '蜗轮箱', en: 'GEAR BOX',
      desc: '蜗轮蜗杆减速机构，把手柄的多圈旋转减速为蝶板的 90° 转动，同时具有自锁能力，防止介质压力反向推动蝶板。上方法兰可直接安装电动或气动执行器。',
      tags: ['减速自锁', '可装执行器']
    }, {
      explode: new THREE.Vector3(0, 1.7, 0),
      labelOffset: new THREE.Vector3(-0.5, 0.78, 0)
    });

    /* 手柄 */
    var lever = new THREE.Group();
    var arm = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.05, 0.065), MLever);
    arm.position.x = 0.38;
    arm.castShadow = true;
    lever.add(arm);
    var knob = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.14, 16), MLever);
    knob.position.set(0.60, 0, 0);
    knob.castShadow = true;
    lever.add(knob);
    lever.position.y = 0.86;

    /* 手柄拾取代理（与实体手柄重合） */
    var lvProxy = new THREE.Mesh(new THREE.BoxGeometry(0.70, 0.20, 0.20), MLever);
    lvProxy.position.set(0.35, 0, 0);
    lvProxy.visible = false;
    lvProxy.userData.meta = {
      name: '手柄', en: 'LEVER',
      desc: '手动操作手柄。转动 90° 即可完成全开或全关，配合蜗轮箱可实现多圈微调与自锁定位。',
      tags: ['手动', '90° 行程']
    };
    lvProxy.userData.isProxy = true;
    lvProxy.userData.operable = true;
    lever.add(lvProxy);
    rig.parts.push(lvProxy);

    rig.group.add(lever);
    rig.explodes.push({ obj: lever, base: new THREE.Vector3(0, 0.86, 0), off: new THREE.Vector3(0, 2.15, 0) });
    rig.labels.push({ mesh: lever, text: '手柄', offset: new THREE.Vector3(0.66, 0.88, 0) });

    rig.apply = function (open) {
      var a = open * Math.PI / 2;
      disc.rotation.y = a;
      lever.rotation.y = -a;
    };
    rig.hint = '蝶板 90° 旋转 / 软密封';
    return rig;
  }

  /* ============================================================
     十·一、截止阀模型（S 形流道）
     ============================================================ */
  function buildGlobe() {
    var rig = createRig();
    var MB = mat(0x54606b, { metalness: 0.6, roughness: 0.44 });
    var MC = mat(0x6b7884, { metalness: 0.62, roughness: 0.4 });
    var MD = mat(0xd6e0e8, { metalness: 0.82, roughness: 0.24 });
    var MR = mat(0xb8c4cc, { metalness: 1.0, roughness: 0.24 });
    var MSeat = mat(0xdfdbcd, { metalness: 0.08, roughness: 0.6 });
    var MHW = mat(0xd8503a, { metalness: 0.22, roughness: 0.52 });
    var MBolt = mat(0x9aa4ad, { metalness: 1.0, roughness: 0.26 });

    /* 中部球形阀体 */
    var shellPts = [
      [0.30, 0.60], [0.30, 0.42], [0.42, 0.26], [0.52, 0.06], [0.545, -0.14],
      [0.50, -0.34], [0.38, -0.46], [0.26, -0.52], [0.00, -0.52],
      [0.00, -0.60], [0.42, -0.62], [0.62, -0.50], [0.70, -0.24], [0.70, 0.14],
      [0.63, 0.44], [0.48, 0.58], [0.34, 0.60], [0.30, 0.60]
    ];
    var shell = new THREE.Mesh(lathe(shellPts, 56), MB);
    rig.add(shell, {
      name: '阀体', en: 'BODY',
      desc: '截止阀阀体内腔中间有一道水平隔板，介质被迫从隔板下方绕行、向上穿过阀座孔，再折向出口，形成典型的 S 形流道。这个转折正是截止阀流阻偏大的原因。',
      tags: ['S 形流道', '铸钢', '隔板结构']
    }, { labelOffset: new THREE.Vector3(0.62, -0.5, 0) });

    /* 左右接管（进出口略不同高，形成 S 形） */
    [-1, 1].forEach(function (s) {
      var tubeGeo = lathe([[0.30, -0.50], [0.30, 0.50], [0.44, 0.50], [0.44, -0.50], [0.30, -0.50]], 40);
      tubeGeo.rotateZ(-Math.PI / 2);
      var tube = new THREE.Mesh(tubeGeo, MB);
      tube.position.set(s * 0.80, s * 0.05, 0);
      tube.castShadow = true;
      tube.receiveShadow = true;
      rig.group.add(tube);

      var fl = new THREE.Mesh(ringX(0.30, 0.84, 0.12, 48), MB);
      fl.position.set(s * 1.28, s * 0.05, 0);
      fl.castShadow = true;
      fl.receiveShadow = true;
      rig.group.add(fl);

      for (var i = 0; i < 8; i++) {
        var a = (i / 8) * Math.PI * 2 + Math.PI / 8;
        var b = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.22, 8), MBolt);
        b.geometry.rotateZ(Math.PI / 2);
        b.position.set(s * 1.31, s * 0.05 + Math.sin(a) * 0.70, Math.cos(a) * 0.70);
        b.castShadow = true;
        rig.group.add(b);
      }
    });

    /* 隔板与阀座 */
    var plate = new THREE.Mesh(ringY(0.30, 0.56, 0.055, 48), MB);
    plate.castShadow = true;
    plate.receiveShadow = true;
    rig.group.add(plate);

    var seat = new THREE.Mesh(ringY(0.285, 0.40, 0.07, 48), MSeat);
    seat.position.y = 0.035;
    rig.add(seat, {
      name: '阀座', en: 'SEAT',
      desc: '位于隔板中心的水平密封面。阀瓣垂直落下压紧此处实现关闭，因密封面为锥面配合，截止阀的密封性优于闸阀，但流阻也更大。',
      tags: ['锥面密封', '可研磨修复']
    }, { label: false });

    /* 阀瓣组（可升降） */
    var discGroup = new THREE.Group();
    var cone = new THREE.Mesh(new THREE.CylinderGeometry(0.30, 0.19, 0.15, 32), MD);
    cone.position.y = 0.12;
    cone.castShadow = true;
    discGroup.add(cone);
    var dplate = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.09, 32), MD);
    dplate.position.y = 0.235;
    dplate.castShadow = true;
    discGroup.add(dplate);
    cone.userData.meta = {
      name: '阀瓣', en: 'DISC',
      desc: '截止阀的启闭件，下端为锥面，与阀座锥面配合形成线接触密封。升降由阀杆带动，因行程短，适合做流量调节；但介质始终冲刷密封面，故不适用于含颗粒的介质。',
      tags: ['启闭件', '锥面密封', '可调节流']
    };
    rig.group.add(discGroup);
    rig.parts.push(cone);
    rig.labels.push({ mesh: cone, text: '阀瓣', offset: new THREE.Vector3(0.34, 0.16, 0) });

    /* 阀杆（随阀瓣升降） */
    var stem = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 1.14, 20), MR);
    stem.position.y = 0.93;
    stem.castShadow = true;
    discGroup.add(stem);
    stem.userData.meta = {
      name: '阀杆', en: 'STEM',
      desc: '上端为梯形螺纹，与手轮内的阀杆螺母配合，把旋转运动变成直线升降。截止阀的阀杆通常只升降不旋转（暗杆型旋转不升降），螺纹部分需要定期润滑。',
      tags: ['传力件', '梯形螺纹']
    };
    rig.parts.push(stem);

    /* 阀盖 / 填料 / 支架 / 手轮 */
    var bonnet = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.50, 0.32, 40), MC);
    bonnet.position.y = 0.74;
    rig.add(bonnet, {
      name: '阀盖', en: 'BONNET',
      desc: '与阀体通过螺栓法兰连接，内部构成填料函。截止阀阀盖多为压力密封或法兰密封结构，检修阀瓣时需拆下阀盖。',
      tags: ['含填料函', '法兰连接']
    }, { explode: new THREE.Vector3(0, 0.85, 0), labelOffset: new THREE.Vector3(-0.46, 0.76, 0) });

    var packing = new THREE.Mesh(ringY(0.064, 0.19, 0.16, 32), mat(0x2f3a42, { metalness: 0.3, roughness: 0.85 }));
    packing.position.y = 0.94;
    rig.group.add(packing);

    var gland = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.26, 0.09, 28), MC);
    gland.position.y = 1.06;
    rig.group.add(gland);

    [-1, 1].forEach(function (s) {
      var post = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.42, 0.08), MC);
      post.position.set(s * 0.25, 1.26, 0);
      post.castShadow = true;
      rig.group.add(post);
    });

    var hwG = new THREE.Group();
    var hwRim = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.04, 12, 40), MHW);
    hwRim.rotation.x = Math.PI / 2;
    hwRim.castShadow = true;
    hwG.add(hwRim);
    for (var k = 0; k < 3; k++) {
      var sp = new THREE.Mesh(new THREE.BoxGeometry(0.70, 0.026, 0.048), MHW);
      sp.rotation.y = (k / 3) * Math.PI * 2;
      sp.castShadow = true;
      hwG.add(sp);
    }
    var hwHub = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.10, 0.15, 20), MHW);
    hwG.add(hwHub);
    hwG.position.y = 1.44;
    rig.group.add(hwG);
    rig.explodes.push({ obj: hwG, base: new THREE.Vector3(0, 1.44, 0), off: new THREE.Vector3(0, 1.45, 0) });
    rig.labels.push({ mesh: hwG, text: '手轮', offset: new THREE.Vector3(0.44, 1.46, 0) });

    var hwProxy = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.12, 24), MHW);
    hwProxy.visible = false;
    hwProxy.userData.meta = {
      name: '手轮', en: 'HANDWHEEL',
      desc: '手动操作机构。顺时针旋转为关闭、逆时针为开启。截止阀可停在任意中间开度用于调节流量，但长期在小开度下工作会冲刷阀瓣密封面。',
      tags: ['手动', '可节流', '多圈操作']
    };
    hwProxy.userData.operable = true;
    hwG.add(hwProxy);
    rig.parts.push(hwProxy);

    rig.apply = function (open) {
      discGroup.position.y = open * 0.28;
      hwG.rotation.y = open * Math.PI * 6;
    };
    rig.hint = '阀瓣升降 / S 形流道';
    return rig;
  }

  /* ============================================================
     十·二、旋启式止回阀
     ============================================================ */
  function buildCheck() {
    var rig = createRig();
    var MB = mat(0x54606b, { metalness: 0.6, roughness: 0.44 });
    var MC = mat(0x6b7884, { metalness: 0.62, roughness: 0.4 });
    var MD = mat(0xd2dde5, { metalness: 0.85, roughness: 0.22 });
    var MSeat = mat(0xb9c4cc, { metalness: 0.95, roughness: 0.3 });
    var MBolt = mat(0x9aa4ad, { metalness: 1.0, roughness: 0.26 });

    /* 直通阀体 */
    var bodyPts = [
      [0.30, -1.50], [0.30, -0.46], [0.36, -0.38], [0.40, 0], [0.36, 0.38], [0.30, 0.46], [0.30, 1.50],
      [0.86, 1.50], [0.86, 1.39], [0.54, 1.35], [0.52, 0.60], [0.52, -0.60],
      [0.54, -1.35], [0.86, -1.39], [0.86, -1.50], [0.30, -1.50]
    ];
    var gBody = lathe(bodyPts, 56);
    gBody.rotateZ(-Math.PI / 2);
    var body = new THREE.Mesh(gBody, MB);
    rig.add(body, {
      name: '阀体', en: 'BODY',
      desc: '直通式阀体，上部膨大形成容纳阀瓣翻转的腔室。止回阀没有外部操作机构，完全依靠介质流动的动能自动启闭，因此也称单向阀。',
      tags: ['直通式', '无外部操作']
    }, { labelOffset: new THREE.Vector3(-1.18, -0.58, 0) });

    /* 上部桶形腔 */
    var hoodPts = [
      [0.57, 0.10], [0.57, 0.62], [0.51, 0.76], [0.35, 0.88], [0.00, 0.90],
      [0.00, 0.84], [0.31, 0.82], [0.45, 0.72], [0.49, 0.62], [0.49, 0.10], [0.57, 0.10]
    ];
    var hood = new THREE.Mesh(lathe(hoodPts, 48), MB);
    hood.castShadow = true;
    hood.receiveShadow = true;
    rig.group.add(hood);

    /* 法兰螺栓 */
    var boltGeo = new THREE.CylinderGeometry(0.034, 0.034, 0.22, 8);
    boltGeo.rotateZ(Math.PI / 2);
    [-1, 1].forEach(function (sx) {
      for (var i = 0; i < 8; i++) {
        var a = (i / 8) * Math.PI * 2 + Math.PI / 8;
        var b = new THREE.Mesh(boltGeo, MBolt);
        b.position.set(sx * 1.44, Math.sin(a) * 0.72, Math.cos(a) * 0.72);
        b.castShadow = true;
        rig.group.add(b);
      }
    });

    /* 阀盖（顶部检修盖） */
    var cover = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.56, 0.08, 40), MC);
    cover.position.y = 0.93;
    rig.add(cover, {
      name: '阀盖', en: 'COVER',
      desc: '顶部检修盖，拆下后可直接检查或更换阀瓣、阀座与摇臂销。旋启式止回阀的阀瓣是易损件，检修通道必不可少。',
      tags: ['可拆卸', '检修通道']
    }, { explode: new THREE.Vector3(0, 1.25, 0), labelOffset: new THREE.Vector3(-0.5, 0.95, 0) });

    var coverBoss = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.12, 20), MC);
    coverBoss.position.y = 1.02;
    rig.group.add(coverBoss);

    for (var ci = 0; ci < 8; ci++) {
      var ca = (ci / 8) * Math.PI * 2 + Math.PI / 8;
      var cb = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.15, 8), MBolt);
      cb.position.set(Math.cos(ca) * 0.47, 0.96, Math.sin(ca) * 0.47);
      cb.castShadow = true;
      rig.group.add(cb);
    }

    /* 倾斜阀座 */
    var seat = new THREE.Mesh(ringX(0.285, 0.40, 0.07, 48), MSeat);
    seat.rotation.z = 0.36;
    seat.position.set(-0.09, -0.01, 0);
    rig.add(seat, {
      name: '阀座', en: 'SEAT',
      desc: '倾斜布置的环形密封面，与阀瓣一起构成防止倒流的密封副。倾斜安装使阀瓣能在正向流动时被流体自然推开，反向时靠自重与背压贴合。',
      tags: ['斜置密封面', '金属硬密封']
    }, { label: false });

    /* 阀瓣 + 摇臂（绕铰链销翻转） */
    var pivot = new THREE.Group();
    pivot.position.set(0.28, 0.42, 0);

    var disc = new THREE.Mesh(new THREE.CylinderGeometry(0.325, 0.325, 0.055, 44), MD);
    disc.geometry.rotateZ(Math.PI / 2);
    disc.rotation.z = 0.36;
    disc.position.set(-0.31, -0.42, 0);
    disc.castShadow = true;
    pivot.add(disc);
    disc.userData.meta = {
      name: '阀瓣', en: 'DISC',
      desc: '圆盘形启闭件，与摇臂连成一体，绕顶部铰链销翻转。正向流动时被介质推开约 60°，反向流动时靠自重和背压迅速贴合阀座，实现自动止回。可以拖动它模拟介质推动。',
      tags: ['启闭件', '自动止回', '可拖动']
    };
    disc.userData.operable = true;
    rig.parts.push(disc);
    rig.labels.push({ mesh: disc, text: '阀瓣', offset: new THREE.Vector3(-0.10, -0.10, 0.28) });

    var arm = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.062, 0.10), MD);
    arm.position.set(-0.14, -0.20, 0);
    arm.rotation.z = 1.02;
    arm.castShadow = true;
    pivot.add(arm);
    arm.userData.meta = {
      name: '摇臂', en: 'ARM',
      desc: '连接阀瓣与铰链销的力臂。摇臂长度决定了阀瓣开启时的抬起高度，也影响止回阀的开启压差与关闭时的水锤冲击。',
      tags: ['传力件', '影响水锤']
    };
    pivot.add(arm);
    rig.parts.push(arm);

    rig.group.add(pivot);

    /* 铰链销 */
    var hinge = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.54, 16), MSeat);
    hinge.geometry.rotateX(Math.PI / 2);
    hinge.position.set(0.28, 0.42, 0);
    hinge.castShadow = true;
    rig.group.add(hinge);

    rig.apply = function (open) {
      pivot.rotation.z = -open * 1.0;
    };
    rig.hint = '阀瓣自动翻转 / 防止倒流 · 可用开度滑块模拟流量';
    return rig;
  }

  /* ============================================================
     十·三、弹簧式安全阀
     ============================================================ */
  function buildSafety() {
    var rig = createRig();
    var MB = mat(0x57636e, { metalness: 0.6, roughness: 0.44 });
    var MC = mat(0x6d7a86, { metalness: 0.62, roughness: 0.4 });
    var MD = mat(0xd4dfe7, { metalness: 0.85, roughness: 0.22 });
    var MSpring = mat(0xb9c3cb, { metalness: 1.0, roughness: 0.26 });
    var MLever = mat(0xd8503a, { metalness: 0.22, roughness: 0.52 });
    var MBolt = mat(0x9aa4ad, { metalness: 1.0, roughness: 0.26 });

    /* 阀体（垂直） */
    var bodyPts = [
      [0.20, 0.38], [0.20, 0.12], [0.22, 0.04], [0.26, -0.06], [0.26, -0.42], [0.26, -0.96],
      [0.62, -0.96], [0.62, -0.84], [0.46, -0.80], [0.52, -0.48], [0.55, -0.14],
      [0.56, 0.12], [0.45, 0.32], [0.38, 0.38], [0.20, 0.38]
    ];
    var body = new THREE.Mesh(lathe(bodyPts, 56), MB);
    rig.add(body, {
      name: '阀体', en: 'BODY',
      desc: '竖直安装的承压壳体，底部为进口法兰，侧面为排放口。内部阀座上方装着阀瓣，当设备压力超过整定值时，介质把阀瓣顶起，从侧面排放口泄压。',
      tags: ['垂直安装', '进口 + 排放口']
    }, { labelOffset: new THREE.Vector3(-0.48, -0.62, 0) });

    /* 进口法兰螺栓 */
    for (var bi = 0; bi < 8; bi++) {
      var ba = (bi / 8) * Math.PI * 2 + Math.PI / 8;
      var bb = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.20, 8), MBolt);
      bb.position.set(Math.cos(ba) * 0.50, -0.90, Math.sin(ba) * 0.50);
      bb.castShadow = true;
      rig.group.add(bb);
    }

    /* 侧面排放口 */
    var outline = new THREE.Mesh(ringX(0.215, 0.295, 0.86, 40), MB);
    outline.position.set(0.63, -0.06, 0);
    outline.castShadow = true;
    outline.receiveShadow = true;
    rig.group.add(outline);
    var outletFl = new THREE.Mesh(ringX(0.215, 0.46, 0.09, 40), MB);
    outletFl.position.set(1.02, -0.06, 0);
    outletFl.castShadow = true;
    outletFl.receiveShadow = true;
    rig.group.add(outletFl);

    /* 阀座 */
    var seat = new THREE.Mesh(ringY(0.185, 0.30, 0.06, 48), mat(0xc9d2d9, { metalness: 0.9, roughness: 0.32 }));
    seat.position.y = 0.03;
    rig.add(seat, {
      name: '阀座', en: 'SEAT',
      desc: '阀瓣的密封面。安全阀采用金属硬密封，因为排放介质常为高温高压蒸汽或气体，软密封材料无法承受。',
      tags: ['金属硬密封', '耐高温']
    }, { label: false });

    /* 阀瓣组（可顶起） */
    var discGroup = new THREE.Group();
    var dCone = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.13, 0.07, 32), MD);
    dCone.position.y = 0.055;
    discGroup.add(dCone);
    var dPlate = new THREE.Mesh(new THREE.CylinderGeometry(0.235, 0.235, 0.06, 32), MD);
    dPlate.position.y = 0.115;
    discGroup.add(dPlate);
    var dHud = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.028, 32), MD);
    dHud.position.y = 0.155;
    discGroup.add(dHud);
    dCone.castShadow = true;

    /* 阀杆（含弹簧上座） */
    var stem = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 1.02, 16), MSpring);
    stem.position.y = 0.64;
    discGroup.add(stem);
    var upperSeat = new THREE.Mesh(new THREE.CylinderGeometry(0.215, 0.215, 0.05, 32), MC);
    upperSeat.position.y = 1.10;
    discGroup.add(upperSeat);

    rig.group.add(discGroup);
    rig.parts.push(dPlate);
    dPlate.userData.meta = {
      name: '阀瓣', en: 'DISC',
      desc: '被弹簧牢牢压在阀座上。当进口压力产生的推力超过弹簧预紧力时，阀瓣被顶起，介质从侧面排放口排出；压力回落后弹簧让它重新关闭。上方的反冲盘让排放时阀瓣被"吸"得更高，实现快速全开。',
      tags: ['启闭件', '整定压力', '反冲盘']
    };
    rig.labels.push({ mesh: dPlate, text: '阀瓣', offset: new THREE.Vector3(0.36, 0.12, 0) });

    /* 导向套 */
    var guide = new THREE.Mesh(ringY(0.238, 0.32, 0.24, 40), MC);
    guide.position.y = 0.30;
    guide.castShadow = true;
    rig.group.add(guide);

    /* 弹簧 */
    var spts = [];
    for (var si = 0; si <= 200; si++) {
      var t = si / 200;
      var ang = t * Math.PI * 2 * 8;
      spts.push(new THREE.Vector3(Math.cos(ang) * 0.155, 0.56 + t * 0.50, Math.sin(ang) * 0.155));
    }
    var springCurve = new THREE.CatmullRomCurve3(spts);
    var springGeo = new THREE.TubeGeometry(springCurve, 260, 0.025, 8, false);
    var spring = new THREE.Mesh(springGeo, MSpring);
    spring.castShadow = true;
    rig.add(spring, {
      name: '弹簧', en: 'SPRING',
      desc: '安全阀的核心元件。弹簧的预压缩量决定了阀门的整定压力：压缩越多，开启压力越高。因此安全阀必须在安装前由有资质的机构校验并铅封，用户不得随意调整。',
      tags: ['整定压力', '校验铅封', '圆柱螺旋弹簧']
    }, { explode: new THREE.Vector3(0, 0.35, 0), labelOffset: new THREE.Vector3(-0.32, 0.82, 0) });

    /* 调节螺杆 + 锁紧螺母 */
    var screw = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.36, 16), MSpring);
    screw.position.y = 1.28;
    screw.castShadow = true;
    rig.group.add(screw);
    var lockNut = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.075, 6), MBolt);
    lockNut.position.y = 1.15;
    lockNut.castShadow = true;
    rig.group.add(lockNut);

    /* 阀帽与三根支撑立柱 */
    var capCyl = new THREE.Mesh(new THREE.CylinderGeometry(0.205, 0.205, 0.10, 32), MC);
    capCyl.position.y = 1.48;
    capCyl.castShadow = true;
    rig.group.add(capCyl);
    var capDome = new THREE.Mesh(new THREE.SphereGeometry(0.205, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), MC);
    capDome.position.y = 1.53;
    capDome.castShadow = true;
    rig.group.add(capDome);

    for (var pi = 0; pi < 3; pi++) {
      var pa = (pi / 3) * Math.PI * 2 + Math.PI / 6;
      var post = new THREE.Mesh(new THREE.BoxGeometry(0.045, 1.02, 0.045), MC);
      post.position.set(Math.cos(pa) * 0.245, 0.94, Math.sin(pa) * 0.245);
      post.castShadow = true;
      rig.group.add(post);
    }

    /* 提升杠杆（可拖动） */
    var leverG = new THREE.Group();
    var arm = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.05, 0.07), MLever);
    arm.position.x = 0.26;
    arm.castShadow = true;
    leverG.add(arm);
    var knob = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.13, 16), MLever);
    knob.position.set(0.50, 0, 0);
    knob.castShadow = true;
    leverG.add(knob);
    leverG.position.y = 1.26;
    rig.group.add(leverG);
    rig.labels.push({ mesh: leverG, text: '提升杠杆', offset: new THREE.Vector3(0.54, 1.20, 0) });

    var leverProxy = new THREE.Mesh(new THREE.BoxGeometry(0.60, 0.18, 0.22), MLever);
    leverProxy.position.set(0.26, 0, 0);
    leverProxy.visible = false;
    leverProxy.userData.meta = {
      name: '提升杠杆', en: 'LIFTING LEVER',
      desc: '用于手动抬起阀瓣，定期检验安全阀是否卡阻（这是规程要求的动作）。注意：提升杠杆不是用来调压的，整定压力只能通过顶部调节螺杆改变并由铅封固定。可以左右拖动它来模拟手动排放。',
      tags: ['手动试验', '非调压件', '可拖动']
    };
    leverProxy.userData.operable = true;
    leverG.add(leverProxy);
    rig.parts.push(leverProxy);

    rig.apply = function (open) {
      discGroup.position.y = open * 0.22;
      leverG.rotation.y = -open * 0.5;
    };
    rig.hint = '弹簧压紧阀瓣 / 超压起跳';
    return rig;
  }

  /* ============================================================
     十一、流体粒子
     ============================================================ */
  var FLUID_N = 300;
  var fluidData = [];
  var fluidGeo = new THREE.BufferGeometry();
  var fluidPos = new Float32Array(FLUID_N * 3);
  var flowR = 0.245;
  var flowMin = -1.44, flowMax = 1.44, flowAxis = 'x', flowBlock = -0.46;
  var FLOW_CFG = {
    ball: { min: -1.44, max: 1.44, axis: 'x', r: 0.245, block: -0.46 },
    gate: { min: -1.44, max: 1.44, axis: 'x', r: 0.245, block: -0.46 },
    butterfly: { min: -0.76, max: 0.76, axis: 'x', r: 0.245, block: -0.46 },
    globe: { min: -1.30, max: 1.30, axis: 'x', r: 0.245, block: -0.50 },
    check: { min: -1.44, max: 1.44, axis: 'x', r: 0.245, block: -0.50 },
    safety: { min: -0.94, max: 0.28, axis: 'y', r: 0.16, block: -0.12 }
  };

  function dotTexture() {
    var c = document.createElement('canvas');
    c.width = c.height = 64;
    var g = c.getContext('2d');
    var rg = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    rg.addColorStop(0, 'rgba(255,255,255,1)');
    rg.addColorStop(0.35, 'rgba(160,245,255,0.9)');
    rg.addColorStop(1, 'rgba(60,200,230,0)');
    g.fillStyle = rg;
    g.fillRect(0, 0, 64, 64);
    var t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  for (var fi = 0; fi < FLUID_N; fi++) {
    var ang = Math.random() * Math.PI * 2;
    var rad = Math.sqrt(Math.random()) * flowR;
    fluidData.push({
      a: flowMin + Math.random() * (flowMax - flowMin),
      r1: Math.cos(ang) * rad,
      r2: Math.sin(ang) * rad,
      sp: 0.75 + Math.random() * 0.85
    });
  }
  fluidGeo.setAttribute('position', new THREE.BufferAttribute(fluidPos, 3));
  var fluidMat = new THREE.PointsMaterial({
    size: 0.048,
    map: dotTexture(),
    color: 0x66e8ff,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true
  });
  var fluid = new THREE.Points(fluidGeo, fluidMat);
  fluid.frustumCulled = false;
  scene.add(fluid);

  function updateFluid(dt, open) {
    var base = 1.45 * (0.18 + 0.82 * open);
    var blocked = open < 0.05;
    var isY = flowAxis === 'y';
    for (var i = 0; i < FLUID_N; i++) {
      var p = fluidData[i];
      p.a += base * p.sp * dt;
      if (blocked && p.a > flowBlock && p.a < flowBlock + 0.9) {
        p.a = flowBlock - Math.random() * 0.035;
      }
      if (p.a > flowMax) {
        p.a = flowMin;
        var a2 = Math.random() * Math.PI * 2;
        var r2 = Math.sqrt(Math.random()) * flowR;
        p.r1 = Math.cos(a2) * r2;
        p.r2 = Math.sin(a2) * r2;
      }
      if (isY) {
        fluidPos[i * 3] = p.r1;
        fluidPos[i * 3 + 1] = p.a;
        fluidPos[i * 3 + 2] = p.r2;
      } else {
        fluidPos[i * 3] = p.a;
        fluidPos[i * 3 + 1] = p.r1;
        fluidPos[i * 3 + 2] = p.r2;
      }
    }
    fluidGeo.attributes.position.needsUpdate = true;
    fluidMat.opacity = 0.30 + 0.62 * open;
  }

  /* ============================================================
     十二、构建三个模型
     ============================================================ */
  var rigs = {
    ball: buildBall(),
    gate: buildGate(),
    butterfly: buildButterfly(),
    globe: buildGlobe(),
    check: buildCheck(),
    safety: buildSafety()
  };
  Object.keys(rigs).forEach(function (k) {
    rigs[k].group.visible = false;
    scene.add(rigs[k].group);
  });

  /* ============================================================
     十三、知识数据
     ============================================================ */
  var DATA = {
    ball: {
      name: '球阀', en: 'BALL VALVE',
      overview: '球阀用带圆形通孔的球体作启闭件，绕垂直于流道的轴线旋转 90° 完成开闭。它是目前应用最广的快速切断阀，全通径结构下流阻几乎与直管相同。',
      specs: [
        ['公称通径', 'DN15 – DN300'],
        ['公称压力', 'PN10 – PN40'],
        ['阀体材质', 'WCB / CF8 / CF8M'],
        ['密封材料', 'PTFE / RPTFE'],
        ['工作温度', '-29 ~ 180 ℃'],
        ['连接方式', '法兰 / 螺纹 / 焊接'],
        ['操作方式', '手柄 90° 快开']
      ],
      principle:
        '<p><b>90° 旋转启闭。</b>球芯中央开有与管道同径的通孔。手柄转 90°，通孔与流道对齐即为全开；再转 90°，球面把流道完全封住。</p>' +
        '<p><b>四分之一圈操作。</b>启闭只需 1/4 圈，动作迅速；全开时流道直通，<b>流阻几乎为零</b>（全通径结构）。</p>' +
        '<p><b>双向密封。</b>介质压力把 PTFE 阀座压向球面，形成进出口双向密封。但半开状态高速介质会冲刷密封面，因此<b>不宜作节流调节</b>。</p>',
      tip: '适用：水、蒸汽、油品、天然气的快速切断'
    },
    gate: {
      name: '闸阀', en: 'GATE VALVE',
      overview: '闸阀通过闸板沿垂直于流道方向升降来启闭，全开时闸板完全退出流道，是流阻最小的阀门结构之一，广泛用于大口径主干管道。',
      specs: [
        ['公称通径', 'DN50 – DN1200'],
        ['公称压力', 'PN10 – PN100'],
        ['阀体材质', 'WCB / WC6 / CF8'],
        ['密封形式', '金属硬密封'],
        ['工作温度', '-29 ~ 425 ℃'],
        ['连接方式', '法兰 / 对焊'],
        ['操作方式', '手轮多圈 / 电动']
      ],
      principle:
        '<p><b>直线升降启闭。</b>手轮旋转，通过阀杆螺纹带动闸板沿垂直方向缓慢抽出或压入流道，全行程通常需要 8~20 圈。</p>' +
        '<p><b>流阻最小。</b>全开时闸板完全退出流道，介质沿直线通过，是各类阀门中流阻最小的结构，适合大口径输送干线。</p>' +
        '<p><b>只作全开全关。</b>半开时闸板受高速介质冲刷容易振动、磨损密封面，因此闸阀<b>不能用于节流调节</b>；启闭时间长也是它的固有缺点。</p>',
      tip: '适用：给排水、蒸汽、油品等大口径管路切断'
    },
    butterfly: {
      name: '蝶阀', en: 'BUTTERFLY VALVE',
      overview: '蝶阀以圆盘形蝶板绕自身轴线旋转 90° 来启闭，结构长度最短、重量最轻，是同口径下成本最低的阀门类型，特别适合大口径低压流体。',
      specs: [
        ['公称通径', 'DN50 – DN2000'],
        ['公称压力', 'PN6 – PN16'],
        ['阀体材质', '球墨铸铁 / 铸钢'],
        ['密封形式', 'EPDM / NBR 软密封'],
        ['工作温度', '-10 ~ 120 ℃'],
        ['连接方式', '对夹 / 法兰'],
        ['操作方式', '手柄 / 蜗轮 / 气动']
      ],
      principle:
        '<p><b>旋转的圆盘。</b>蝶板垂直于流向时封闭管道；转至与流向平行即全开，此时仅剩板厚扰动流场，形成一定流阻。</p>' +
        '<p><b>最短最轻。</b>结构长度仅为闸阀的 1/3，重量轻、启闭快，大口径时成本优势非常明显。</p>' +
        '<p><b>软密封为主。</b>橡胶衬里与蝶板外缘挤压形成密封，可达零泄漏，但受橡胶耐温限制，一般不超过 120 ℃，不适合高温高压工况。</p>',
      tip: '适用：水、污水、空气、烟气等大口径低压管路'
    },
    globe: {
      name: '截止阀', en: 'GLOBE VALVE',
      overview: '截止阀的阀体内有一道隔板，介质必须绕过隔板、向上穿过阀座孔再折向出口，形成 S 形流道。阀瓣垂直升降，是最常用的流量调节阀门之一。',
      specs: [
        ['公称通径', 'DN15 – DN400'],
        ['公称压力', 'PN16 – PN160'],
        ['阀体材质', 'WCB / CF8 / CF8M'],
        ['密封形式', '锥面金属密封'],
        ['工作温度', '-29 ~ 425 ℃'],
        ['连接方式', '法兰 / 螺纹 / 焊接'],
        ['操作方式', '手轮多圈 / 可节流']
      ],
      principle:
        '<p><b>阀瓣垂直升降。</b>阀体内有一道水平隔板，中央开孔即为阀座。阀瓣从上方落下压紧阀座，把介质完全切断。</p>' +
        '<p><b>S 形流道。</b>介质进入后必须绕过隔板、向上穿过阀座孔，再折向出口，方向改变两次，因此<b>流阻明显大于闸阀</b>，但也正因如此可以稳定节流。</p>' +
        '<p><b>适合调节流量。</b>阀瓣行程与流通面积近似线性，可停在任意开度；缺点是密封面长期受介质冲刷，不适用于含颗粒的介质。</p>',
      tip: '适用：蒸汽、水、油品等需要调节流量的中小口径管路'
    },
    check: {
      name: '止回阀', en: 'CHECK VALVE',
      overview: '旋启式止回阀靠介质自身流动推开阀瓣，介质一旦倒流，阀瓣靠自重和背压自动关闭，无需任何外部操作，因此也叫单向阀。',
      specs: [
        ['公称通径', 'DN50 – DN600'],
        ['公称压力', 'PN16 – PN100'],
        ['阀体材质', 'WCB / CF8 / CF8M'],
        ['密封形式', '金属硬密封'],
        ['工作温度', '-29 ~ 425 ℃'],
        ['连接方式', '法兰 / 对焊'],
        ['操作方式', '自动（无外部操作）']
      ],
      principle:
        '<p><b>只允许正向通过。</b>正向流动的介质把阀瓣推开约 60°，流道打开；流动停止或反向时，阀瓣在自重与背压作用下迅速回落贴紧阀座，阻止介质倒流。</p>' +
        '<p><b>不需要人操作。</b>整个阀门没有手柄和手轮，启闭完全由流体决定，常用于泵出口、锅炉给水等严禁倒流的场合。</p>' +
        '<p><b>注意水锤。</b>阀瓣突然关闭会产生水锤冲击，大口径场合需选用缓闭式结构或加装缓冲装置。</p>',
      tip: '适用：泵出口、必须防止介质倒流的管路'
    },
    safety: {
      name: '安全阀', en: 'SAFETY VALVE',
      overview: '弹簧式安全阀是压力容器的最后一道保护。设备压力超过弹簧整定值时阀瓣被顶起排放介质，压力回落后自动关闭，防止超压事故。',
      specs: [
        ['公称通径', 'DN15 – DN200'],
        ['公称压力', 'PN16 – PN320'],
        ['阀体材质', 'WCB / WC6 / CF8'],
        ['密封形式', '金属硬密封'],
        ['工作温度', '-29 ~ 540 ℃'],
        ['整定压力', '按设备设计压力校验'],
        ['操作方式', '自动起跳 + 手动提升试验']
      ],
      principle:
        '<p><b>弹簧力对抗介质压力。</b>弹簧通过阀杆把阀瓣压在阀座上。当进口压力产生的推力超过弹簧预紧力，阀瓣被顶起，介质从侧面排放口急速排出。</p>' +
        '<p><b>整定压力由弹簧决定。</b>旋紧顶部调节螺杆可压缩弹簧、提高开启压力。校验合格后必须铅封，<b>运行中严禁随意调整</b>。</p>' +
        '<p><b>反冲盘让阀门迅速全开。</b>排放时气流托起阀瓣上方的反冲盘，使阀门快速到达全开高度，排量更大、起跳更干脆；压力回落后自动回座。</p>',
      tip: '适用：锅炉、压力容器、蒸汽管道的超压保护'
    }
  };

  /* ============================================================
     十四、状态与 UI
     ============================================================ */
  var CAMS = {
    ball: [-0.1, 0.2, 9.8],
    gate: [-0.1, 0.58, 10.6],
    butterfly: [-0.1, 0.28, 7.8],
    globe: [-0.1, 0.42, 9.4],
    check: [-0.1, 0.30, 9.2],
    safety: [-0.1, 0.28, 9.6]
  };

  var currentKey = 'ball';
  var currentRig = rigs.ball;
  var openTarget = 1.0;
  var openCur = 1.0;
  var sectionOn = false;
  var explodeTarget = 0;
  var explodeCur = 0;
  var showLabels = false;
  var spinning = false;
  var hoverMesh = null;
  var selectedMesh = null;
  var needPick = false;
  var pointer = { x: 0, y: 0 };

  var els = {
    list: document.getElementById('valveList'),
    specs: document.getElementById('specs'),
    partName: document.getElementById('partName'),
    partEn: document.getElementById('partEn'),
    partDesc: document.getElementById('partDesc'),
    partTags: document.getElementById('partTags'),
    principles: document.getElementById('principles'),
    range: document.getElementById('openRange'),
    openVal: document.getElementById('openVal'),
    hint: document.getElementById('hint'),
    labels: document.getElementById('labels')
  };

  var buttons = {
    close: document.getElementById('btnClose'),
    open: document.getElementById('btnOpen'),
    section: document.getElementById('btnSection'),
    explode: document.getElementById('btnExplode'),
    labels: document.getElementById('btnLabels'),
    spin: document.getElementById('btnSpin'),
    reset: document.getElementById('btnReset')
  };

  function el(tag, cls, txt) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (txt !== undefined) e.textContent = txt;
    return e;
  }

  function renderOverview() {
    var d = DATA[currentKey];
    els.partName.textContent = d.name + ' · 整体结构';
    els.partEn.textContent = d.en;
    els.partDesc.textContent = d.overview;
    els.partTags.innerHTML = '';
    els.partTags.appendChild(el('span', 'tag', d.tip));
  }

  function renderPart(mesh) {
    var meta = mesh.userData.meta;
    if (!meta) { renderOverview(); return; }
    els.partName.textContent = meta.name;
    els.partEn.textContent = meta.en;
    els.partDesc.textContent = meta.desc;
    els.partTags.innerHTML = '';
    (meta.tags || []).forEach(function (t) {
      els.partTags.appendChild(el('span', 'tag', t));
    });
  }

  function renderSpecs() {
    els.specs.innerHTML = '';
    DATA[currentKey].specs.forEach(function (row) {
      var r = el('div', 'spec-row');
      r.appendChild(el('span', null, row[0]));
      r.appendChild(el('b', null, row[1]));
      els.specs.appendChild(r);
    });
  }

  function renderPrinciple() {
    els.principles.innerHTML = DATA[currentKey].principle;
  }

  /* 标签 */
  function buildLabels() {
    els.labels.innerHTML = '';
    currentRig.labels.forEach(function (item) {
      var e = el('div', 'lbl', item.text);
      els.labels.appendChild(e);
      item.el = e;
    });
  }

  var _lv = new THREE.Vector3();

  function updateLabels() {
    if (!showLabels) return;
    var w = window.innerWidth, h = window.innerHeight;
    currentRig.labels.forEach(function (item) {
      if (!item.el) return;
      item.mesh.getWorldPosition(_lv).add(item.offset);
      _lv.project(camera);
      if (_lv.z > 1) { item.el.style.opacity = '0'; return; }
      var sx = (_lv.x * 0.5 + 0.5) * w;
      var sy = (-_lv.y * 0.5 + 0.5) * h;
      item.el.style.left = sx + 'px';
      item.el.style.top = sy + 'px';
      item.el.style.opacity = '1';
    });
  }

  /* 高亮 */
  function refreshHighlight() {
    for (var i = 0; i < currentRig.parts.length; i++) {
      var p = currentRig.parts[i];
      var m = p.material;
      if (!m || !m.emissive) continue;
      if (p === selectedMesh) {
        m.emissive.setHex(0x1c95a8);
        m.emissiveIntensity = 1.0;
      } else if (p === hoverMesh) {
        m.emissive.setHex(0x1c95a8);
        m.emissiveIntensity = 0.42;
      } else {
        m.emissive.setHex(0x000000);
        m.emissiveIntensity = 1.0;
      }
    }
  }

  /* 拾取 */
  var raycaster = new THREE.Raycaster();
  var ndc = new THREE.Vector2();

  function visibleParts() {
    return currentRig.parts;
  }

  function rayFirst(cx, cy) {
    var rect = canvas.getBoundingClientRect();
    ndc.x = ((cx - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((cy - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);
    var hits = raycaster.intersectObjects(visibleParts(), false);
    for (var i = 0; i < hits.length; i++) {
      if (sectionOn && clipPlane.distanceToPoint(hits[i].point) < -0.001) continue;
      return hits[i].object;
    }
    return null;
  }

  function isOperable(m) {
    return !!(m && m.userData && m.userData.operable);
  }

  function pickAt(cx, cy, forHover) {
    var found = rayFirst(cx, cy);
    if (forHover) {
      if (hoverMesh !== found) {
        hoverMesh = found;
        canvas.classList.toggle('hovering', !!found && !isOperable(found));
        canvas.classList.toggle('operable', isOperable(found));
        if (!operating) {
          els.hint.textContent = isOperable(found)
            ? '按住并左右拖动，即可开关阀门'
            : currentRig.hint + ' · 拖动操作件开关 / 点击部件说明';
        }
        refreshHighlight();
      }
      return;
    }
    selectedMesh = found;
    refreshHighlight();
    if (found) renderPart(found); else renderOverview();
  }

  /* 场景切换 */
  function setValve(key) {
    if (!rigs[key]) return;
    currentRig.group.visible = false;
    currentKey = key;
    currentRig = rigs[key];
    currentRig.group.visible = true;
    selectedMesh = null;
    hoverMesh = null;
    refreshHighlight();

    Array.prototype.forEach.call(els.list.children, function (b) {
      b.classList.toggle('active', b.getAttribute('data-valve') === key);
    });

    var cam = CAMS[key] || CAMS.ball;
    view.tTarget.set(cam[0], cam[1], 0);
    view.tDist = cam[2];

    /* 流体范围与流向随阀门变化 */
    var fc = FLOW_CFG[key] || FLOW_CFG.ball;
    flowMin = fc.min;
    flowMax = fc.max;
    flowAxis = fc.axis;
    flowR = fc.r;
    flowBlock = fc.block;
    for (var fi2 = 0; fi2 < FLUID_N; fi2++) {
      fluidData[fi2].a = flowMin + Math.random() * (flowMax - flowMin);
    }

    /* 切换阀门时退出拆解状态 */
    if (explodeTarget) {
      explodeTarget = 0;
      buttons.explode.classList.remove('on');
    }

    renderSpecs();
    renderPrinciple();
    renderOverview();
    buildLabels();
    els.labels.style.display = showLabels ? 'block' : 'none';
    els.hint.textContent = currentRig.hint + ' · 拖动操作件开关 / 点击部件说明';
    currentRig.apply(openCur);
  }

  /* 交互事件 */
  els.list.addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('.valve-tab') : null;
    if (btn) setValve(btn.getAttribute('data-valve'));
  });

  var dragging = false, movedPx = 0, lastX = 0, lastY = 0;
  var operating = false, opStartX = 0, opStartOpen = 0, opMesh = null;

  canvas.addEventListener('pointerdown', function (e) {
    movedPx = 0;
    lastX = e.clientX;
    lastY = e.clientY;
    var hit = rayFirst(e.clientX, e.clientY);
    if (isOperable(hit)) {
      operating = true;
      opMesh = hit;
      opStartX = e.clientX;
      opStartOpen = openTarget;
      canvas.classList.add('operating');
      canvas.classList.remove('operable');
      els.hint.textContent = '左右拖动 · 松开完成操作';
    } else {
      dragging = true;
      canvas.classList.add('dragging');
    }
    if (canvas.setPointerCapture) canvas.setPointerCapture(e.pointerId);
  });

  canvas.addEventListener('pointermove', function (e) {
    if (operating) {
      var odx = e.clientX - opStartX;
      movedPx += Math.abs(odx);
      setOpen(opStartOpen + odx * 0.0045);
      return;
    }
    if (dragging) {
      var dx = e.clientX - lastX;
      var dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      movedPx += Math.abs(dx) + Math.abs(dy);
      view.tTheta -= dx * 0.0062;
      view.tPhi -= dy * 0.005;
      view.tPhi = Math.max(0.24, Math.min(1.50, view.tPhi));
    } else {
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      needPick = true;
    }
  });

  canvas.addEventListener('pointerup', function (e) {
    if (operating) {
      operating = false;
      canvas.classList.remove('operating');
      if (movedPx < 5 && opMesh) {
        selectedMesh = opMesh;
        refreshHighlight();
        renderPart(opMesh);
      }
      els.hint.textContent = currentRig.hint + ' · 拖动操作件开关 / 点击部件说明';
      opMesh = null;
      return;
    }
    dragging = false;
    canvas.classList.remove('dragging');
    if (movedPx < 6) pickAt(e.clientX, e.clientY, false);
  });

  canvas.addEventListener('pointerleave', function () {
    if (hoverMesh) {
      hoverMesh = null;
      canvas.classList.remove('hovering');
      refreshHighlight();
    }
  });

  canvas.addEventListener('wheel', function (e) {
    e.preventDefault();
    view.tDist *= (1 + e.deltaY * 0.0009);
    view.tDist = Math.max(4.2, Math.min(17, view.tDist));
  }, { passive: false });

  /* 双指缩放 */
  var pinchDist = 0;
  function touchSpan(t) {
    var dx = t[0].clientX - t[1].clientX;
    var dy = t[0].clientY - t[1].clientY;
    return Math.sqrt(dx * dx + dy * dy);
  }
  canvas.addEventListener('touchstart', function (e) {
    if (e.touches.length === 2) pinchDist = touchSpan(e.touches);
  }, { passive: true });
  canvas.addEventListener('touchmove', function (e) {
    if (e.touches.length === 2 && pinchDist > 0) {
      var d = touchSpan(e.touches);
      view.tDist *= pinchDist / d;
      view.tDist = Math.max(4.2, Math.min(17, view.tDist));
      pinchDist = d;
    }
  }, { passive: true });
  canvas.addEventListener('touchend', function () { pinchDist = 0; }, { passive: true });

  /* 控制条 */
  function setOpen(v, fromUI) {
    openTarget = Math.max(0, Math.min(1, v));
    if (!fromUI) els.range.value = Math.round(openTarget * 100);
    els.openVal.textContent = Math.round(openTarget * 100) + '%';
  }

  els.range.addEventListener('input', function () {
    setOpen(parseInt(els.range.value, 10) / 100, true);
  });
  buttons.close.addEventListener('click', function () { setOpen(0); });
  buttons.open.addEventListener('click', function () { setOpen(1); });

  buttons.section.addEventListener('click', function () {
    sectionOn = !sectionOn;
    buttons.section.classList.toggle('on', sectionOn);
  });

  buttons.explode.addEventListener('click', function () {
    explodeTarget = explodeTarget ? 0 : 1;
    buttons.explode.classList.toggle('on', !!explodeTarget);
  });

  buttons.labels.addEventListener('click', function () {
    showLabels = !showLabels;
    buttons.labels.classList.toggle('on', showLabels);
    els.labels.style.display = showLabels ? 'block' : 'none';
  });

  buttons.spin.addEventListener('click', function () {
    spinning = !spinning;
    buttons.spin.classList.toggle('on', spinning);
  });

  buttons.reset.addEventListener('click', function () {
    var c = CAMS[currentKey] || CAMS.ball;
    view.tTheta = 0.68;
    view.tPhi = 1.08;
    view.tDist = c[2];
    view.tTarget.set(c[0], c[1], 0);
  });

  /* ============================================================
     十五、动画循环
     ============================================================ */
  var clock = new THREE.Clock();
  var _dir = new THREE.Vector3();
  var _tmp = new THREE.Vector3();

  function animate() {
    requestAnimationFrame(animate);
    var dt = Math.min(0.05, clock.getDelta());

    /* 自动旋转 */
    if (spinning) view.tTheta += dt * 0.42;

    /* 开度平滑 */
    openCur += (openTarget - openCur) * Math.min(1, dt * 7.5);
    currentRig.apply(openCur);

    /* 爆炸图 */
    explodeCur += (explodeTarget - explodeCur) * Math.min(1, dt * 5.5);
    if (Math.abs(explodeCur - explodeTarget) < 0.0015) explodeCur = explodeTarget;
    for (var i = 0; i < currentRig.explodes.length; i++) {
      var ex = currentRig.explodes[i];
      ex.obj.position.copy(ex.base).addScaledVector(ex.off, explodeCur);
    }

    /* 剖切平面朝向相机 */
    if (sectionOn) {
      _dir.subVectors(view.target, camera.position);
      _dir.y = 0;
      if (_dir.lengthSq() < 1e-5) _dir.set(0, 0, -1);
      _dir.normalize();
      clipPlane.normal.copy(_dir);
      clipPlane.constant = 0.02;
    } else {
      clipPlane.normal.set(0, 1, 0);
      clipPlane.constant = 50;
    }

    /* 流体 */
    updateFluid(dt, openCur);

    /* 悬停拾取 */
    if (needPick && !dragging) {
      needPick = false;
      pickAt(pointer.x, pointer.y, true);
    }

    /* 相机与标签 */
    syncCamera();
    updateLabels();

    /* 网格随视角轻微旋转 */
    grid.rotation.y = view.theta * 0.06;

    renderer.render(scene, camera);
  }

  /* ============================================================
     十六、启动
     ============================================================ */
  function onResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  }
  window.addEventListener('resize', onResize);

  currentRig = rigs.ball;
  currentRig.group.visible = true;
  currentRig.apply(1);
  renderSpecs();
  renderPrinciple();
  renderOverview();
  buildLabels();
  els.labels.style.display = 'none';
  els.hint.textContent = currentRig.hint + ' · 拖动操作件开关 / 点击部件说明';
  syncCamera();

  /* 缓慢入场的镜头 */
  view.dist = 12.5;
  view.theta = 0.95;
  view.phi = 0.82;
  view.tDist = 8.8;
  view.tTheta = 0.68;
  view.tPhi = 1.10;

  animate();

  setTimeout(function () {
    boot.classList.add('done');
    setTimeout(function () { boot.style.display = 'none'; }, 600);
  }, 420);

  /* 首次提示淡出 */
  setTimeout(function () {
    if (els.hint) els.hint.style.opacity = '0.32';
  }, 9000);

})();
