import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

const CHAR_A_URL = './assets/car_a.glb';

const ACTIVITIES = ['walk', 'patrol', 'jog', 'wait'];
const OUTFIT_STYLES = [
  { top: 0x2563eb, bottom: 0x0f172a, scale: 0.96, stride: 0.96 },
  { top: 0xf59e0b, bottom: 0x1e293b, scale: 1.02, stride: 1.04 },
  { top: 0x10b981, bottom: 0x064e3b, scale: 0.94, stride: 1.00 },
  { top: 0xa855f7, bottom: 0x1f2937, scale: 1.04, stride: 0.95 },
  { top: 0xef4444, bottom: 0x111827, scale: 0.98, stride: 1.06 },
  { top: 0xe2e8f0, bottom: 0x334155, scale: 1.00, stride: 0.98 },
  { top: 0xec4899, bottom: 0x312e81, scale: 0.95, stride: 1.02 }
];

function createFallbackHuman(style) {
  const g = new THREE.Group();
  const topMat = new THREE.MeshStandardMaterial({ color: style.top, roughness: 0.62 });
  const botMat = new THREE.MeshStandardMaterial({ color: style.bottom, roughness: 0.78 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xe0ac69, roughness: 0.68 });

  const hips = new THREE.Group();
  hips.position.y = 0.98;
  g.add(hips);

  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.18, 0.24), botMat);
  hips.add(pelvis);

  const spine = new THREE.Group();
  spine.position.y = 0.09;
  hips.add(spine);

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.19, 0.44, 4, 8), topMat);
  torso.position.y = 0.34;
  spine.add(torso);

  const head = new THREE.Group();
  head.position.set(0, 0.72, 0);
  const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 12), skinMat);
  headMesh.position.y = 0.12;
  head.add(headMesh);
  spine.add(head);

  function makeLeg(side) {
    const hip = new THREE.Group();
    hip.position.set(side * 0.12, -0.04, 0);
    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.36, 3, 6), botMat);
    thigh.position.y = -0.22;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.y = -0.44;
    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.062, 0.36, 3, 6), botMat);
    shin.position.y = -0.22;
    knee.add(shin);

    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.08, 0.26), botMat);
    foot.position.set(0, -0.44, 0.06);
    knee.add(foot);

    hip.add(knee);
    hips.add(hip);
    return { hip, knee };
  }

  function makeArm(side) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.27, 0.56, 0);
    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.26, 3, 6), topMat);
    upper.position.y = -0.16;
    shoulder.add(upper);

    const elbow = new THREE.Group();
    elbow.position.y = -0.32;
    const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.046, 0.24, 3, 6), skinMat);
    forearm.position.y = -0.15;
    elbow.add(forearm);

    shoulder.add(elbow);
    spine.add(shoulder);
    return { shoulder, elbow };
  }

  return {
    scene: g,
    proceduralRig: {
      hips,
      spine,
      head,
      leftLeg: makeLeg(-1),
      rightLeg: makeLeg(1),
      leftArm: makeArm(-1),
      rightArm: makeArm(1)
    }
  };
}

function findBoneRig(root) {
  const rig = { leftLeg: [], rightLeg: [], leftArm: [], rightArm: [], spine: [] };
  root.traverse((obj) => {
    const n = (obj.name || '').toLowerCase();
    if (!n) return;
    const isLeft = /\b(l|left|gauche)\b|[_.-]l$/i.test(n);
    const isRight = /\b(r|right|droite)\b|[_.-]r$/i.test(n);

    if (/leg|thigh|shin|calf|foot|upleg/.test(n)) {
      if (isLeft) rig.leftLeg.push(obj);
      else if (isRight) rig.rightLeg.push(obj);
    } else if (/arm|forearm|shoulder|hand|upperarm/.test(n)) {
      if (isLeft) rig.leftArm.push(obj);
      else if (isRight) rig.rightArm.push(obj);
    } else if (/spine|hips|pelvis|chest|torso/.test(n)) {
      rig.spine.push(obj);
    }
  });
  return rig;
}

function normalizeCharacterTemplate(gltf) {
  const raw = gltf.scene || gltf;
  const holder = new THREE.Group();

  const box0 = new THREE.Box3().setFromObject(raw);
  const size0 = new THREE.Vector3();
  box0.getSize(size0);
  if (size0.y < size0.x * 0.65 && size0.x >= size0.y) {
    raw.rotation.z = Math.PI / 2;
  } else if (size0.y < size0.z * 0.65 && size0.z >= size0.y) {
    raw.rotation.x = -Math.PI / 2;
  }
  raw.updateMatrixWorld(true);

  const box1 = new THREE.Box3().setFromObject(raw);
  const size1 = new THREE.Vector3();
  box1.getSize(size1);
  raw.scale.multiplyScalar(1.78 / Math.max(0.4, size1.y || 1.78));
  raw.updateMatrixWorld(true);

  const box2 = new THREE.Box3().setFromObject(raw);
  const center2 = new THREE.Vector3();
  box2.getCenter(center2);
  raw.position.set(-center2.x, -box2.min.y, -center2.z);
  holder.add(raw);

  const clips = Array.isArray(gltf.animations) ? gltf.animations : [];
  const walkClip =
    clips.find((c) => /walk|run|move|locomotion/i.test(c.name)) ||
    clips[0] ||
    null;

  return { holder, walkClip, boneRig: findBoneRig(holder) };
}

function applyOutfitStyle(root, style) {
  const topCol = new THREE.Color(style.top);
  const botCol = new THREE.Color(style.bottom);
  const cache = new Map();

  root.traverse((obj) => {
    if (!obj.isMesh || !obj.material) return;
    const tintOne = (mat) => {
      const key = `${mat.uuid}_${style.top}_${style.bottom}`;
      if (cache.has(key)) return cache.get(key);
      const next = mat.clone();
      const name = (obj.name || next.name || '').toLowerCase();
      if (/skin|face|head|hair|eye|teeth|brow/.test(name)) return next;
      if (next.color) {
        const isLower = /leg|pant|trouser|skirt|shoe|boot|foot/.test(name);
        next.color.lerp(isLower ? botCol : topCol, 0.62);
      }
      cache.set(key, next);
      return next;
    };
    obj.material = Array.isArray(obj.material) ? obj.material.map(tintOne) : tintOne(obj.material);
  });
}

export function createCharactersManager({
  scene,
  step = 76,
  halfRoad = 9,
  count = 20,
  trafficCars = [],
  playerRadius = 2.4,
  onPedestrianHit = null
}) {
  const root = new THREE.Group();
  scene.add(root);

  const sidewalkOffset = halfRoad + 2.5;
  let template = null;
  const actors = [];

  function pickSidewalkSpot(px, pz, minR = 24, maxR = 195) {
    const angle = Math.random() * Math.PI * 2;
    const dist = minR + Math.random() * (maxR - minR);
    const rawX = px + Math.cos(angle) * dist;
    const rawZ = pz + Math.sin(angle) * dist;
    const axisX = Math.round(rawX / step) * step;
    const axisZ = Math.round(rawZ / step) * step;
    const horiz = Math.random() < 0.5;
    const side = Math.random() < 0.5 ? 1 : -1;
    const dir = Math.random() < 0.5 ? 1 : -1;
    const axis = horiz ? axisZ : axisX;

    return {
      x: horiz ? rawX : axis + side * sidewalkOffset,
      z: horiz ? axis + side * sidewalkOffset : rawZ,
      horiz,
      side,
      axis,
      dir
    };
  }

  function createActor(index, px, pz) {
    const style = OUTFIT_STYLES[index % OUTFIT_STYLES.length];
    const activity = ACTIVITIES[index % ACTIVITIES.length];
    const wrapper = new THREE.Group();

    let mixer = null;
    let action = null;
    let boneRig = { leftLeg: [], rightLeg: [], leftArm: [], rightArm: [], spine: [] };
    let procRig = null;

    if (template) {
      const cloned = SkeletonUtils.clone(template.holder);
      applyOutfitStyle(cloned, style);
      cloned.scale.multiplyScalar(style.scale);
      wrapper.add(cloned);
      boneRig = findBoneRig(cloned);

      if (template.walkClip) {
        mixer = new THREE.AnimationMixer(cloned);
        action = mixer.clipAction(template.walkClip);
        action.enabled = true;
        action.setLoop(THREE.LoopRepeat, Infinity);
        action.play();
      }
    } else {
      const fb = createFallbackHuman(style);
      fb.scene.scale.setScalar(style.scale);
      wrapper.add(fb.scene);
      procRig = fb.proceduralRig;
    }

    const spot = pickSidewalkSpot(px, pz, 20, 185);
    wrapper.position.set(spot.x, 0, spot.z);
    root.add(wrapper);

    const baseSpeed =
      activity === 'wait' ? 0.35 :
      activity === 'jog' ? 3.5 :
      activity === 'patrol' ? 2.15 : 1.75;

    return {
      wrapper,
      mixer,
      action,
      boneRig,
      procRig,
      style,
      activity,
      horiz: spot.horiz,
      side: spot.side,
      axis: spot.axis,
      dir: spot.dir,
      x: spot.x,
      z: spot.z,
      vx: 0,
      vz: 0,
      yaw: spot.horiz ? (spot.dir > 0 ? Math.PI / 2 : -Math.PI / 2) : (spot.dir > 0 ? 0 : Math.PI),
      speed: baseSpeed * style.stride,
      phase: Math.random() * Math.PI * 2,
      gaitPhase: Math.random() * Math.PI * 2,
      stateTimer: 4 + Math.random() * 7,
      panicTimer: 0,
      hitCooldown: 0,
      missionLocked: false,
      radius: 0.72,
      groundY: 0
    };
  }

  function rebuildActors(px = 0, pz = 0) {
    actors.forEach((a) => {
      if (a.mixer) a.mixer.stopAllAction();
      root.remove(a.wrapper);
    });
    actors.length = 0;
    for (let i = 0; i < count; i++) actors.push(createActor(i, px, pz));
  }

  function loadAll(px = 0, pz = 0) {
    const loader = new GLTFLoader();
    loader.load(
      CHAR_A_URL,
      (gltf) => {
        template = normalizeCharacterTemplate(gltf);
        rebuildActors(px, pz);
      },
      undefined,
      () => {
        template = null;
        rebuildActors(px, pz);
      }
    );
    setTimeout(() => {
      if (!actors.length) rebuildActors(px, pz);
    }, 800);
  }

  function animateProceduralRig(actor, isSprint) {
    const r = actor.procRig;
    if (!r) return;
    const g = actor.gaitPhase;
    const s = Math.sin(g);
    const c = Math.cos(g);
    const legAmp = isSprint ? 0.95 : 0.62;
    const armAmp = isSprint ? 0.88 : 0.54;

    r.leftLeg.hip.rotation.x = s * legAmp;
    r.rightLeg.hip.rotation.x = -s * legAmp;
    r.leftLeg.knee.rotation.x = -(0.12 + Math.max(0, -c) * (isSprint ? 1.2 : 0.75));
    r.rightLeg.knee.rotation.x = -(0.12 + Math.max(0, c) * (isSprint ? 1.2 : 0.75));

    r.leftArm.shoulder.rotation.x = -s * armAmp;
    r.rightArm.shoulder.rotation.x = s * armAmp;
    r.leftArm.elbow.rotation.x = -(0.2 + Math.max(0, s) * 0.5);
    r.rightArm.elbow.rotation.x = -(0.2 + Math.max(0, -s) * 0.5);

    r.hips.position.y = 0.98 + Math.abs(s) * (isSprint ? 0.13 : 0.065);
    r.hips.rotation.z = c * 0.045;
    r.spine.rotation.y = -s * 0.14;
    r.spine.rotation.x = isSprint ? 0.16 : 0.05;
    r.head.rotation.y = s * 0.08;
  }

  function update(dt, nowMs, playerState) {
    const nowSec = nowMs * 0.001;

    for (let i = 0; i < actors.length; i++) {
      const a = actors[i];
      a.hitCooldown = Math.max(0, a.hitCooldown - dt);
      a.panicTimer = Math.max(0, a.panicTimer - dt);
      a.stateTimer -= dt;

      if (!a.missionLocked && Math.hypot(a.x - playerState.x, a.z - playerState.z) > step * 3.4) {
        const spot = pickSidewalkSpot(playerState.x, playerState.z, 35, 185);
        Object.assign(a, spot);
        a.vx = 0;
        a.vz = 0;
        a.panicTimer = 0;
      }

      if (a.panicTimer > 0) {
        a.x += a.vx * dt;
        a.z += a.vz * dt;
        a.vx *= Math.pow(0.08, dt);
        a.vz *= Math.pow(0.08, dt);
      } else if (!a.missionLocked && a.speed > 0.05) {
        const targetSide = a.axis + a.side * sidewalkOffset;
        if (a.horiz) {
          a.z += (targetSide - a.z) * Math.min(1, dt * 6);
          a.x += a.dir * a.speed * dt;
          a.yaw = a.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
          if (Math.abs(a.x - playerState.x) > step * 3.1) a.dir *= -1;
        } else {
          a.x += (targetSide - a.x) * Math.min(1, dt * 6);
          a.z += a.dir * a.speed * dt;
          a.yaw = a.dir > 0 ? 0 : Math.PI;
          if (Math.abs(a.z - playerState.z) > step * 3.1) a.dir *= -1;
        }
        if (a.stateTimer <= 0) {
          a.stateTimer = 5 + Math.random() * 7;
          if (Math.random() < 0.35) a.dir *= -1;
        }
      }

      // Collision avec la voiture joueur
      const dxP = a.x - playerState.x;
      const dzP = a.z - playerState.z;
      const minDP = (playerState.radius || playerRadius) + a.radius;
      const d2P = dxP * dxP + dzP * dzP;
      if (d2P < minDP * minDP && d2P > 0.0001) {
        const d = Math.sqrt(d2P);
        const nx = dxP / d;
        const nz = dzP / d;
        a.x += nx * (minDP - d + 0.75);
        a.z += nz * (minDP - d + 0.75);
        a.vx = nx * (9 + Math.abs(playerState.speed || 0) * 0.45);
        a.vz = nz * (9 + Math.abs(playerState.speed || 0) * 0.45);
        a.panicTimer = 1.1;
        playerState.speed *= 0.65;
        if (a.hitCooldown <= 0 && typeof onPedestrianHit === 'function') {
          a.hitCooldown = 1.25;
          onPedestrianHit(a);
        }
      }

      // Collision avec le trafic
      for (let j = 0; j < trafficCars.length; j++) {
        const tc = trafficCars[j];
        const dx = a.x - tc.x;
        const dz = a.z - tc.z;
        const minD = (tc.radius || 2.35) + a.radius;
        const d2 = dx * dx + dz * dz;
        if (d2 < minD * minD && d2 > 0.0001) {
          const d = Math.sqrt(d2);
          const nx = dx / d;
          const nz = dz / d;
          a.x += nx * (minD - d + 0.55);
          a.z += nz * (minD - d + 0.55);
          a.vx = nx * 7.5;
          a.vz = nz * 7.5;
          a.panicTimer = 0.85;
          tc.speed *= 0.55;
        }
      }

      const isSprint = a.panicTimer > 0 || a.activity === 'jog';
      const effectiveSpeed = a.panicTimer > 0 ? 5.5 : (a.missionLocked ? 0 : a.speed);
      const stepFreq = effectiveSpeed > 0.1
        ? (isSprint ? 4.4 : 3.9) * Math.max(0.65, effectiveSpeed / 1.75)
        : 1.4;
      a.gaitPhase += dt * stepFreq;

      const hop = a.panicTimer > 0 ? Math.abs(Math.sin(nowSec * 16 + a.phase)) * 0.42 : 0;
      a.wrapper.position.set(a.x, a.groundY + hop, a.z);
      a.wrapper.rotation.y = a.yaw;

      if (a.mixer && a.action) {
        const clipDur = Math.max(0.4, template?.walkClip?.duration || 1);
        a.action.timeScale = effectiveSpeed > 0.1
          ? THREE.MathUtils.clamp((stepFreq / (Math.PI * 2)) * clipDur, 0.85, 2.0)
          : 0.45;
        a.mixer.update(dt);
      } else if (a.procRig) {
        animateProceduralRig(a, isSprint);
      } else {
        const swing = Math.sin(a.gaitPhase) * (effectiveSpeed > 0.1 ? (isSprint ? 0.72 : 0.48) : 0.08);
        a.boneRig.leftLeg.forEach((b) => { b.rotation.x = swing * 0.65; });
        a.boneRig.rightLeg.forEach((b) => { b.rotation.x = -swing * 0.65; });
        a.boneRig.leftArm.forEach((b) => { b.rotation.x = -swing * 0.5; });
        a.boneRig.rightArm.forEach((b) => { b.rotation.x = swing * 0.5; });
      }
    }
  }

  function getActors() {
    return actors;
  }

  return { loadAll, update, getActors };
}
