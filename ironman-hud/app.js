/* ================= MARK LX — HUD controller ================= */
(() => {
  const stage = document.getElementById('stage');
  const suit = document.getElementById('suit');
  const suit3d = document.getElementById('suit3d');
  const suitScan = document.getElementById('suitScan');
  const scanTarget = document.getElementById('scanTarget');
  const toastEl = document.getElementById('toast');
  const coreTemp = document.getElementById('coreTemp');

  /* ---------- 舞台自适应 ---------- */
  function fitStage() {
    const s = Math.min(window.innerWidth / 1600, window.innerHeight / 900);
    stage.style.transform = `translate(-50%,-50%) scale(${s})`;
  }
  window.addEventListener('resize', fitStage);
  fitStage();

  /* ---------- 左侧 SN 标注 ---------- */
  const snCol = document.getElementById('snCol');
  for (let i = 1; i <= 7; i++) {
    const s = document.createElement('span');
    s.textContent = `SN-0${i}`;
    snCol.appendChild(s);
  }

  /* ---------- 罗盘 ---------- */
  const compass = document.getElementById('compass');
  const NS = 'http://www.w3.org/2000/svg';
  const el = (name, attrs) => {
    const n = document.createElementNS(NS, name);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    return n;
  };

  (function buildCompass() {
    const g = el('g', {});
    compass.appendChild(g);

    g.appendChild(el('circle', { cx: 100, cy: 100, r: 95, fill: 'none', stroke: 'rgba(190,205,220,.18)', 'stroke-width': 1 }));

    // 外圈刻度
    for (let i = 0; i < 72; i++) {
      const a = (i * 360) / 72 - 90;
      const rad = (a * Math.PI) / 180;
      const long = i % 6 === 0;
      const r1 = long ? 79 : 84;
      const r2 = 90;
      g.appendChild(el('line', {
        x1: 100 + Math.cos(rad) * r1, y1: 100 + Math.sin(rad) * r1,
        x2: 100 + Math.cos(rad) * r2, y2: 100 + Math.sin(rad) * r2,
        stroke: long ? 'rgba(220,230,240,.75)' : 'rgba(200,215,230,.4)',
        'stroke-width': long ? 1.4 : 0.8
      }));
    }

    // 红色刻度带
    for (let i = 0; i < 96; i++) {
      const a = (i * 360) / 96 - 90;
      const rad = (a * Math.PI) / 180;
      const long = i % 8 === 0;
      g.appendChild(el('line', {
        x1: 100 + Math.cos(rad) * (long ? 64 : 68), y1: 100 + Math.sin(rad) * (long ? 64 : 68),
        x2: 100 + Math.cos(rad) * 73, y2: 100 + Math.sin(rad) * 73,
        stroke: i % 3 === 0 ? '#ff3b30' : 'rgba(255,59,48,.45)',
        'stroke-width': long ? 1.5 : 1
      }));
    }

    g.appendChild(el('circle', { cx: 100, cy: 100, r: 58, fill: 'none', stroke: 'rgba(220,230,240,.55)', 'stroke-width': 0.9 }));

    // 数字
    for (let i = 1; i <= 9; i++) {
      const a = ((i * 40) - 90) * Math.PI / 180;
      const t = el('text', {
        x: 100 + Math.cos(a) * 44, y: 100 + Math.sin(a) * 44 + 3.2,
        fill: 'rgba(226,234,242,.85)', 'font-size': 9, 'text-anchor': 'middle',
        'font-family': 'Consolas, monospace'
      });
      t.textContent = i;
      g.appendChild(t);
    }

    // 指针
    const needle = el('g', { id: 'needle' });
    needle.appendChild(el('path', {
      d: 'M100 100 L94 96 L100 50 L106 96 Z',
      fill: '#ffb066', stroke: '#ff8b3a', 'stroke-width': 0.8
    }));
    needle.appendChild(el('path', { d: 'M100 100 L97 104 L100 122 L103 104 Z', fill: 'rgba(255,140,60,.45)' }));
    g.appendChild(needle);
    g.appendChild(el('circle', { cx: 100, cy: 100, r: 4.2, fill: '#f4f7fb' }));
    g.appendChild(el('circle', { cx: 100, cy: 100, r: 8, fill: 'none', stroke: 'rgba(244,247,251,.35)', 'stroke-width': 0.8 }));

    // 右侧白色标记
    const mk = el('g', { transform: 'rotate(28 100 100)' });
    mk.appendChild(el('path', { d: 'M100 4 L96 14 L104 14 Z', fill: '#e8eef5' }));
    g.appendChild(mk);
  })();

  const needle = document.getElementById('needle');

  /* ---------- 诊断条 ---------- */
  const diagnostics = [
    ['ARMOR INTEGRITY', 100],
    ['POWER EFFICIENCY', 98],
    ['THERMAL MANAGEMENT', 97],
    ['MOBILITY SYSTEMS', 93],
    ['LIFE SUPPORT', 100],
    ['WEAPON SYSTEMS', 98],
    ['AI INTERFACE', 100]
  ];
  const diagRows = document.getElementById('diagRows');
  const diagEls = diagnostics.map(([label, val]) => {
    const row = document.createElement('div');
    row.className = 'diag-row';
    row.innerHTML = `<span class="dl">${label}</span><span class="dbar segbar"><i></i></span><em>${val}%</em>`;
    diagRows.appendChild(row);
    return { bar: row.querySelector('i'), num: row.querySelector('em'), base: val };
  });

  /* ---------- 功率分配 ---------- */
  const dist = [
    ['HEAD', 12, 18],
    ['TORSO', 34, 52],
    ['L. ARM', 11, 17],
    ['R. ARM', 11, 17],
    ['L. LEG', 16, 24],
    ['R. LEG', 16, 24]
  ];
  const distList = document.getElementById('distList');
  dist.forEach(([label, val, w]) => {
    const li = document.createElement('li');
    li.innerHTML = `<span>${label}</span><i style="width:${w * 2}px"></i><em>${val}%</em>`;
    distList.appendChild(li);
  });

  /* ---------- 交互：拖拽旋转 / 缩放 ---------- */
  let yaw = 0, targetYaw = 0, zoom = 1, dragging = false, lastX = 0, fullBody = false;
  let idlePhase = Math.random() * 6;

  suit.addEventListener('pointerdown', e => {
    if (e.target.closest('.hotspot')) return;
    dragging = true;
    lastX = e.clientX;
    suit.classList.add('dragging');
    suit.setPointerCapture(e.pointerId);
  });
  suit.addEventListener('pointermove', e => {
    if (!dragging) return;
    targetYaw += (e.clientX - lastX) * 0.22;
    targetYaw = Math.max(-26, Math.min(26, targetYaw));
    lastX = e.clientX;
    idlePhase = 0;
  });
  const endDrag = () => {
    dragging = false;
    suit.classList.remove('dragging');
    idlePhase = 0;
  };
  suit.addEventListener('pointerup', endDrag);
  suit.addEventListener('pointercancel', endDrag);
  suit.addEventListener('pointerleave', () => { if (dragging) endDrag(); });

  stage.addEventListener('wheel', e => {
    e.preventDefault();
    zoom = Math.max(0.8, Math.min(1.34, zoom - Math.sign(e.deltaY) * 0.04));
  }, { passive: false });

  /* ---------- 快捷键 ---------- */
  const layers = ['faceplate', 'shoulder-r', 'chest'];

  function setLayer(part, force) {
    const node = document.getElementById('part-' + part);
    if (!node) return;
    const on = force !== undefined ? force : !node.classList.contains('detached');
    node.classList.toggle('detached', on);
    document.querySelectorAll(`.asm-chip[data-layer="${part}"]`).forEach(c => c.classList.toggle('on', on));
    showToast(`${part.replace('-r', '').toUpperCase()} ${on ? 'DETACHED' : 'SECURED'}`);
  }

  function resetView() {
    targetYaw = 0; yaw = 0; zoom = 1; fullBody = false;
    layers.forEach(p => setLayer(p, false));
    document.querySelectorAll('.hotspot').forEach(h => h.classList.remove('active'));
    scanTarget.textContent = 'SN-03 / FACEPLATE';
    showToast('VIEW RESET');
  }

  document.addEventListener('keydown', e => {
    const k = e.key.toLowerCase();
    if (k === 'h') {
      document.body.classList.toggle('hud-hidden');
      showToast(document.body.classList.contains('hud-hidden') ? 'HUD HIDDEN' : 'HUD ONLINE');
    } else if (k === 'r') {
      resetView();
    } else if (k === '1') setLayer('faceplate');
    else if (k === '2') setLayer('shoulder-r');
    else if (k === '3') setLayer('chest');
    else if (k === '4' || k === '0') layers.forEach(p => setLayer(p, false));
    else if (k === 'f') {
      fullBody = !fullBody;
      showToast(fullBody ? 'FULL BODY FRAME' : 'STANDARD FRAME');
    }
  });

  /* ---------- 组件热点 ---------- */
  const hotspotInfo = {
    faceplate: 'SN-03 / FACEPLATE',
    chest: 'SN-01 / CHEST PLATE',
    'shoulder-r': 'SN-05 / R. SHOULDER'
  };
  document.querySelectorAll('.hotspot').forEach(h => {
    h.addEventListener('click', e => {
      e.stopPropagation();
      const part = h.dataset.part;
      document.querySelectorAll('.hotspot').forEach(o => o.classList.remove('active'));
      h.classList.add('active');
      scanTarget.textContent = hotspotInfo[part];
      showToast(`${hotspotInfo[part]} · SCANNING`);
    });
  });

  /* ---------- 装配层按钮 ---------- */
  document.querySelectorAll('.asm-chip').forEach(c => {
    c.addEventListener('click', () => setLayer(c.dataset.layer));
  });

  /* ---------- 菜单 ---------- */
  document.querySelectorAll('.menu a').forEach(a => {
    a.addEventListener('click', () => {
      document.querySelectorAll('.menu a').forEach(o => o.classList.remove('active'));
      a.classList.add('active');
      showToast(`MODE · ${a.textContent.trim()}`);
    });
  });

  /* ---------- 标签页 ---------- */
  const tabData = {
    comms: ['ONLINE', 'ALL SYSTEMS NOMINAL'],
    int: ['LINKED', 'INTEGRATION BUS · 4 CHANNELS'],
    med: ['CLEAR', 'PILOT VITALS · STABLE'],
    util: ['READY', 'UTILITY BUS · STANDBY']
  };
  document.getElementById('tabs').addEventListener('click', e => {
    const btn = e.target.closest('button');
    if (!btn) return;
    document.querySelectorAll('.tabs button').forEach(b => b.classList.remove('on'));
    btn.classList.add('on');
    const [state, msg] = tabData[btn.dataset.tab];
    document.getElementById('sysState').textContent = state;
    document.getElementById('sysMsg').textContent = msg;
  });

  /* ---------- 提示浮层 ---------- */
  let toastTimer;
  function showToast(text) {
    toastEl.textContent = text;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 1400);
  }

  /* ---------- 数据跳动 ---------- */
  let tick = 0;
  setInterval(() => {
    tick++;
    diagEls.forEach((d, i) => {
      const jitter = Math.round(Math.sin(tick * 0.7 + i) * 1.4);
      const v = Math.max(0, Math.min(100, d.base + jitter));
      d.bar.style.width = v + '%';
      d.num.textContent = v + '%';
    });
    const temp = 342 + Math.round(Math.sin(tick * 0.9) * 3);
    coreTemp.textContent = temp + '°C';
    document.querySelectorAll('.coords b')[0].textContent = (37.7751 + Math.sin(tick * 0.13) * 0.0004).toFixed(4) + '°N';
    document.querySelectorAll('.coords b')[1].textContent = (122.4194 + Math.cos(tick * 0.11) * 0.0004).toFixed(4) + '°W';
  }, 1200);

  /* ---------- 渲染循环 ---------- */
  let t0 = performance.now();
  function loop(now) {
    const t = (now - t0) / 1000;

    if (!dragging) {
      idlePhase += 0.008;
      targetYaw = Math.sin(idlePhase) * 5;
      targetYaw += 0;
    }
    yaw += (targetYaw - yaw) * 0.07;

    const scale = zoom * (fullBody ? 0.82 : 1);
    suit3d.style.transform =
      `perspective(1500px) rotateY(${yaw.toFixed(2)}deg) rotateX(${(Math.sin(t * 0.5) * 0.8).toFixed(2)}deg) scale(${scale.toFixed(3)}) translateY(${fullBody ? -14 : 0}px)`;

    // 扫描线
    const y = 300 + ((t * 90) % 680);
    suitScan.setAttribute('y', y.toFixed(0));
    suitScan.setAttribute('opacity', (0.18 + Math.abs(Math.sin(t * 1.4)) * 0.2).toFixed(2));

    // 指针微抖
    needle.setAttribute('transform', `rotate(${(26 + Math.sin(t * 0.9) * 4).toFixed(2)} 100 100)`);

    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  /* ---------- 初始化 ---------- */
  document.getElementById('lastBoot').textContent = '2025-03-14 14:28:04';
  setTimeout(() => showToast('MARK LX · SUIT ONLINE'), 500);
})();
