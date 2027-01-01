import * as T from "three";
// GP drum staff positions E, D and A map to three distinct toms.
export const tomKeys = {
  upperLeft: [50],
  upperRight: [48, 47],
  floor: [45, 43, 41],
};
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
// Lathe UVs wrap around the cymbal. Bake narrow machining rings and alternating
// brushed reflections into one small texture shared by the kit.
function brass() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext("2d");
  const pixels = ctx.createImageData(512, 512);
  for (let y = 0; y < 512; y++) {
    const ring = Math.sin(y * 2.8) * 0.065 + Math.sin(y * 0.77) * 0.045;
    for (let x = 0; x < 512; x++) {
      const i = 4 * (y * 512 + x),
        a = (x * Math.PI) / 256;
      const light =
        0.52 +
        0.45 * Math.pow(Math.sin(a * 3 + 0.4), 6) +
        0.1 * Math.cos(a * 2) +
        ring +
        0.07 * Math.sin(x * 79 + y * 5);
      pixels.data.set([255 * light, 210 * light, 146 * light, 255], i);
    }
  }
  ctx.putImageData(pixels, 0, 0);
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}
export function kit(host: HTMLElement) {
  let renderer: T.WebGLRenderer;
  try { renderer = new T.WebGLRenderer({ antialias: true, alpha: true }); }
  catch { return flatKit(host); }
  host.append(renderer.domElement);
  const scene = new T.Scene(),
    cam = new T.OrthographicCamera(-6, 6, 2, -2, 0.1, 60);
  cam.position.set(0.55, 5.99, 12);
  cam.lookAt(0.55, -0.51, 0);
  const pm = new T.PMREMGenerator(renderer),
    room = new RoomEnvironment(),
    target = pm.fromScene(room);
  scene.environment = target.texture;
  room.dispose();
  pm.dispose();
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.76;
  const light = new T.DirectionalLight(0xffedd6, 1.35);
  light.position.set(2, 6, 4);
  scene.add(light);
  const mat = (color, metalness = 0.65, roughness = 0.27) =>
    new T.MeshStandardMaterial({ color, metalness, roughness });
  const metal = mat(0x9195a1, 1, 0.15),
    blue = mat(0x122549, 0.75, 0.22),
    gold = mat(0xffffff, 0.78, 0.34),
    rubber = mat(0x141619, 0.1),
    skin = mat(0xaba396, 0.24, 0.46);
  gold.map = brass();
  // Reflections on the lacquer and chrome follow the shell circumference.
  function finish(head: boolean) {
    const surface = document.createElement("canvas");
    surface.width = surface.height = 256;
    const brush = surface.getContext("2d");
    const gradient = head
      ? brush.createRadialGradient(128, 128, 0, 128, 128, 128)
      : brush.createLinearGradient(0, 0, 256, 0);
    const stops = head
      ? [
          [0, "#fff"],
          [0.77, "#ececec"],
          [0.95, "#ccc"],
          [1, "#999"],
        ]
      : [
          [0, "#adadad"],
          [0.055, "#777"],
          [0.115, "#eee"],
          [0.14, "#888"],
          [0.25, "#444"],
          [0.75, "#444"],
          [0.83, "#aaa"],
          [0.86, "#fff"],
          [0.9, "#ddd"],
          [0.96, "#aaa"],
          [1, "#adadad"],
        ];
    for (const [t, col] of stops) gradient.addColorStop(+t, String(col));
    brush.fillStyle = gradient;
    brush.fillRect(0, 0, 256, 256);
    const texture = new T.CanvasTexture(surface);
    texture.colorSpace = T.SRGBColorSpace;
    return texture;
  }
  const shellMap = finish(false),
    headMap = finish(true),
    chrome = metal.clone();
  chrome.map = blue.map = shellMap;
  gold.map.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  metal.roughness = 0.27;
  const tomSkin = mat(0x89786d, 0.3, 0.46);
  skin.map = tomSkin.map = headMap;
  let night: boolean;
  function setTheme(dark: boolean) {
    if (night === dark) return;
    night = dark;
    blue.color.setHex(dark ? 0x122549 : 0x237f82);
    metal.color.setHex(dark ? 0x9195a1 : 0xa8adb1);
    gold.color.setHex(dark ? 0xf6e4d1 : 0xfff7e9);
    tomSkin.color.setHex(dark ? 0x89786d : 0xc2b9a8);
    skin.color.setHex(dark ? 0xaba396 : 0xe0dcce);
    renderer.toneMappingExposure = dark ? 0.76 : 0.94;
    render();
  }
  function mesh(parent, geo, material, x = 0, y = 0, z = 0) {
    const m = new T.Mesh(geo, material);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }
  const cylinder = (p, r, h, m, x = 0, y = 0, z = 0) =>
    mesh(p, new T.CylinderGeometry(r, r, h, 64), m, x, y, z);
  const ring = (p, r, y, m, t = 0.03) => {
    const a = mesh(p, new T.TorusGeometry(r, t, 8, 96), m, 0, y);
    a.rotation.x = Math.PI / 2;
    return a;
  };
  const ground = -2.24;
  const up = new T.Vector3(0, 1, 0);
  function rod(a: number[], b: number[], radius = 0.045, material = metal) {
    const start = new T.Vector3(...a),
      end = new T.Vector3(...b);
    const bar = mesh(
      scene,
      new T.CylinderGeometry(radius, radius, start.distanceTo(end), 12),
      material,
    );
    bar.position.lerpVectors(start, end, 0.5);
    bar.quaternion.setFromUnitVectors(up, end.sub(start).normalize());
  }
  const shade = document.createElement("canvas");
  shade.width = shade.height = 128;
  const ctx = shade.getContext("2d"),
    fade = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  fade.addColorStop(0, "#0009");
  fade.addColorStop(1, "#0000");
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 128, 128);
  const shadowMap = new T.CanvasTexture(shade);
  const shadow = new T.MeshBasicMaterial({
    map: shadowMap,
    transparent: true,
    depthWrite: false,
  });
  function contact(x, z, size) {
    mesh(
      scene,
      new T.PlaneGeometry(size, size * 0.72),
      shadow,
      x,
      ground - 0.01,
      z,
    ).rotation.x = -Math.PI / 2;
  }
  function foot(x, z) {
    cylinder(scene, 0.087, 0.14, rubber, x, ground + 0.07, z);
    contact(x, z, 0.57);
  }
  function tripod(x, y, z, r) {
    const joint = ground + 0.68;
    rod([x, ground + 0.25, z], [x, y, z], 0.05);
    cylinder(scene, 0.094, 0.18, metal, x, joint, z);
    for (let i = 0; i < 3; i++) {
      const a = (i * 2 * Math.PI) / 3 + 0.36,
        dx = Math.cos(a) * r,
        dz = Math.sin(a) * r;
      rod([x, joint, z], [x + dx, ground + 0.08, z + dz]);
      rod(
        [x, ground + 0.29, z],
        [x + dx * 0.64, ground + 0.3, z + dz * 0.64],
        0.025,
      );
      foot(x + dx, z + dz);
    }
  }
  contact(0, 0.55, 4.4);
  for (const sign of [-1, 1]) {
    rod([sign * 0.92, -1.4, 0.76], [sign * 1.29, ground + 0.08, 1.14], 0.059);
    foot(sign * 1.29, 1.14);
    rod([0, -1.2, -0.43], [sign * 0.85, -0.42, -0.88], 0.065);
  }
  mesh(
    scene,
    new T.BoxGeometry(0.34, 0.09, 0.82),
    rubber,
    0,
    ground + 0.07,
    1.6,
  );
  mesh(
    scene,
    new T.BoxGeometry(0.27, 0.07, 0.7),
    metal,
    0,
    ground + 0.16,
    1.6,
  ).rotation.x = 0.18;
  const items = [];
  function part(keys: number[], x, y, z, r, kind = "drum") {
    const root = new T.Group();
    scene.add(root);
    root.position.set(x, y, z);
    const china = kind === "china";
    const cym = china || kind === "cym" || kind === "hat";
    let head, stick;
    if (cym) {
      tripod(x, y, z, 0.76);
      for (const offset of [0.66, 1.25, 1.8]) {
        cylinder(scene, 0.076, 0.16, metal, x, y - offset, z);
        cylinder(scene, 0.042, 0.21, metal, x + 0.1, y - offset, z).rotation.z =
          Math.PI / 2;
      }
      // The squared bell and reverse flange need a matching underside.
      const profile = china ? [
        [0, .19], [r*.15, .19], [r*.18, .17], [r*.21, .04],
        [r*.26, .02], [r*.52, -.06], [r*.69, -.09],
        [r*.74, -.085], [r*.79, -.06], [r*.94, .105], [r, .14],
      ] : [
          [0, 0.19],
          [r * 0.14, 0.18],
          [r * 0.23, 0.095],
          [r * 0.42, 0.068],
          [r, 0.002],
        ];
      const underside = china
        ? profile.slice().reverse().map(([x,y]) => [x, y-.019])
        : [[r, -.017], [0, .13]];
      const dish = new T.LatheGeometry(
        [...profile, ...underside].map(([x, y]) => new T.Vector2(x, y)),
        china ? 160 : 96,
      );
      gold.side = T.DoubleSide;
      head = mesh(root, dish, gold);
      cylinder(root, 0.028, kind === "hat" ? 0.75 : 0.3, metal, 0, 0.26);
      cylinder(root, 0.092, 0.105, rubber, 0, 0.22);
      if (kind === "hat") mesh(scene, dish, gold, x, y - 0.11, z);
    } else {
      if (kind === "snare") tripod(x, y - r, z, 0.86);
      if (kind === "drum" && z > 0) {
        for (const angle of [0.52, 2.53, 4.7]) {
          const dx = Math.cos(angle) * r,
            dz = Math.sin(angle) * r;
          rod(
            [x + dx, y - r * 0.38, z + dz],
            [x + dx * 1.16, ground + 0.08, z + dz * 1.16],
            0.052,
          );
          foot(x + dx * 1.16, z + dz * 1.16);
        }
      }
      if (z > 0) contact(x, z, 3 * r);
      cylinder(root, r, r, kind === "snare" ? chrome : blue, 0, -r / 2);
      head = cylinder(
        root,
        r * 0.97,
        0.038,
        kind === "kick" ? rubber : kind === "snare" ? skin : tomSkin,
        0,
        0.022,
      );
      ring(root, r * 0.89, 0.044, metal, 0.009);
      for (let i = 0; i < 10; i++) {
        const a = (i * Math.PI) / 5,
          X = Math.cos(a) * r,
          Z = Math.sin(a) * r;
        cylinder(root, 0.032, r * 0.95, metal, X, -r * 0.4, Z);
        cylinder(root, 0.052, 0.27, metal, X, -r * 0.43, Z);
      }
      for (const k of [0.064, 0, -r]) ring(root, r, k, metal, 0.04);
      if (kind === "kick") {
        root.rotation.x = Math.PI / 2;
        stick = new T.Group();
        root.add(stick);
        stick.position.set(0, 0.38, r * 0.84);
        cylinder(stick, 0.023, r, metal, 0, 0, -r * 0.5).rotation.x =
          Math.PI / 2;
        mesh(stick, new T.SphereGeometry(0.13), skin, 0, 0, -r);
      }
    }
    const glow = ring(
      root,
      r * (china ? 0.98 : 0.93),
      china ? 0.153 : 0.092,
      new T.MeshBasicMaterial({
        color: cym ? 0xffcb72 : kind==="kick" ? 0xbf98ff : 0x51f5e3,
        depthWrite: false, toneMapped: false,
        transparent: true,
        opacity: 0,
      }),
      0.063,
    );
    const pulse = mesh(root, new T.CircleGeometry(r*.89,64),
      new T.MeshBasicMaterial({color:glow.material.color,transparent:true,depthWrite:false,
        side:T.DoubleSide,opacity:0,toneMapped:false}),0,cym?.17:.08);
    pulse.rotation.x=Math.PI/2;
    items.push({
      pulse, keys,
      root,
      head,
      stick,
      glow,
      cym,
      y,
      kind,
      age: 10,
      power: 0,
    });
  }
  part([35, 36], 0, -1.07, 1.12, 1.12, "kick");
  part(tomKeys.upperLeft, -0.87, 0.16, -0.9, 0.79);
  part(tomKeys.upperRight, 0.93, 0.13, -0.9, 0.88);
  part(tomKeys.floor, 2.24, -0.21, 0.88, 1.05);
  part([37, 38, 39, 40], -1.71, 0.01, 1.05, 1, "snare");
  part([42, 44, 46], -3.58, 0.38, 0.56, 0.96, "hat");
  // GP's default drum map gives each cymbal its own MIDI key and decay.
  part([49], -3.12, 0.75, -1.27, 1.24, "cym"); // Crash High
  part([57], 2.92, 0.78, -1.26, 1.2, "cym"); // Crash Medium
  part([55], 0, 0.82, -1.74, 0.64, "cym"); // Splash
  part([52], 4.98, 0.98, -1.55, 0.98, "china");
  part([51, 53, 59], 4.28, 0.38, 0.42, 1.19, "cym");
  let frame = 0,
    last = 0,
    dirty = true,
    prior = new Set<string>();
  function draw(now) {
    frame = 0;
    let moving = false;
    const dt = Math.min(0.04, (now - last) / 1000);
    last = now;
    for (const p of items) {
      if (p.age > 2) continue;
      moving = true;
      p.age += dt;
      const k = Math.exp(-p.age * (p.decay ?? (p.cym ? 3 : 15))) * p.power;
      p.glow.material.opacity = Math.min(1, Math.exp(-p.age * 9) * p.power * 3);
      p.pulse.material.opacity=Math.min(.55,Math.exp(-p.age*12)*p.power*.91);
      if (p.cym)
        p.root.rotation.z = Math.sin(p.age * 25) * k * (p.pedal ? 0.018 : 0.16);
      else p.head.position.y = 0.022 + Math.sin(p.age * 75) * k * 0.018;
      if (p.kind === "hat")
        p.root.position.y = p.y + (p.open ? 0.16 : p.pedal ? -k * 0.08 : 0);
      if (p.stick) p.stick.rotation.x = 0.24 - Math.min(1, k) * 0.43;
    }
    if (dirty || moving) renderer.render(scene, cam);
    dirty = false;
    if (moving) frame = requestAnimationFrame(draw);
  }
  function render() {
    dirty = true;
    if (!frame) frame = requestAnimationFrame(draw);
  }
  const observer = new ResizeObserver(() => {
    const w = host.clientWidth,
      h = host.clientHeight;
    if (!h || !w) return;
    renderer.setPixelRatio(
      Math.min(Math.max(2, devicePixelRatio), 3, Math.sqrt(3200000 / (w * h))),
    );
    const x = Math.max(5.55, (2.83 * w) / h);
    cam.left = -x;
    cam.right = x;
    cam.top = (x * h) / w;
    cam.bottom = -cam.top;
    cam.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    render();
  });
  observer.observe(host);
  return {
    update(notes, hit, barStart, dark) {
      setTheme(dark);
      const previous = prior;
      if(!hit){prior.clear();return;}
      prior = new Set(notes.map((n) => barStart + "-" + n.id));
      for (const n of notes) {
        if (previous.has(barStart + "-" + n.id)) continue;
        const id = n.realValue,
          p = items.find((a) => a.keys.includes(id));
        if (!p) continue;
        p.age = 0;
        const dynamics = n.dynamics ?? n.beat?.dynamics ?? 4;
        p.power = n.isGhost ? 0.28 : Math.min(1.2, (dynamics + 2) / 6);
        p.open = id === 46;
        p.pedal = id === 44;
        p.decay =
          n.isStaccato && p.cym
            ? 42
            : p.kind === "hat" && !p.open
              ? 20
              : id === 55
                ? 6
                : null;
        render();
      }
    },
    dispose() {
      observer.disconnect();
      cancelAnimationFrame(frame);
      scene.traverse((o: any) => {
        o.geometry?.dispose();
        o.material?.dispose();
      });
      gold.map.dispose();
      shadowMap.dispose();
      shellMap.dispose();
      headMap.dispose();
      target.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}


// A hardware-independent pad view keeps hit feedback on PCs without WebGL.
function flatKit(host:HTMLElement){
  const grid=document.createElement("div");
  grid.className="drumPads";
  const groups:[string,number[]][]=[
    ["左 Crash",[49]],["Splash",[55]],["右 Crash",[57]],["China",[52]],
    ["踩镲",[42,44,46]],["高嗵",tomKeys.upperLeft],["中嗵",tomKeys.upperRight],
    ["叮叮镲",[51,53,59]],["军鼓",[37,38,39,40]],["底鼓",[35,36]],["落地嗵",tomKeys.floor],
  ];
  const pads=groups.map(([label,keys])=>{
    const el=document.createElement("span");el.textContent=label;grid.append(el);
    return {el,keys};
  });
  host.append(grid);
  let prior=new Set<string>();
  return {
    update(notes,hit,start){
      const next=new Set<string>();
      if(hit)for(const note of notes){
        const key=start+"-"+note.id;next.add(key);
        if(prior.has(key))continue;
        const pad=pads.find(x=>x.keys.includes(note.realValue));
        if(pad)pad.el.animate([{background:"#67e4da",color:"#15182f"},{background:"var(--panel)",color:"var(--ink)"}],250);
      }
      prior=next;
    },
    dispose(){grid.remove()}
  };
}
