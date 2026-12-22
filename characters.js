import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

const CHAR_URLS = [
  './assets/car_a.glb',
  './assets/car_b.glb',
  './assets/car_c.glb'
];

const ACTIVITIES = ['walk', 'patrol', 'jog', 'wait'];
const OUTFIT_TINTS = [0x38bdf8, 0xf59e0b, 0x10b981, 0xa855f7, 0xef4444, 0xf472b6, 0xe2e8f0, 0x22c55e];

function createFallbackHuman(colorHex = 0x38bdf8) {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.6 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xe0ac69, roughness: 0.72 });

  const hips = new THREE.Group();
  hips.position.y = 0.96;
  g.add(hips);

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.56, 4, 8), bodyMat);
  torso.position.y = 0.36;
  hips.add(torso);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 10), skinMat);
  head.position.y = 0.86;
  hips.add(head);

  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.12, 0, 0);
  const lMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.72, 3, 6), bodyMat);
  lMesh.position.y = -0.46;
  leftLeg.add(lMesh);
  hips.add(leftLeg);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.12, 0, 0);
  const rMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.72, 3, 6), bodyMat);
  rMesh.position.y = -0.46;
  rightLeg.add(rMesh);
  hips.add(rightLeg);

  const leftArm = new THREE.Group();
  leftArm.position.set(-0.3, 0.62, 0);
  const laMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.5, 3, 6), skinMat);
  laMesh.position.y = -0.28;
  leftArm.add(laMesh);
  hips.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.3, 0.62, 0);
  const raMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.5, 3, 6), skinMat);
  raMesh.position.y = -0.28;
  rightArm.add(raMesh);
  hips.add(rightArm);

  return {
    scene: g,
    animations: [],
    proceduralRig: { hips, leftLeg, rightLeg, leftArm, rightArm, torso }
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

  // Correction automatique si le personnage est couché
  const box0 = new THREE.Box3().setFromObject(raw);
  const size0 = new THREE.Vector3();
  box0.getSize(size0);
  if (size0.y < size0.x * 0.65 && size0.x >= size0.y) {
    raw.rotation.z = Math.PI / 2;
  } else if (size0.y < size0.z * 0.65 && size0.z >= size0.y) {
    raw.rotation.x = -Math.PI / 2;
  }
  raw.updateMatrixWorld(true);

  // Mise à l'échelle (~1.78 m) et pose des pieds sur y = 0
  const box1 = new THREE.Box3().setFromObject(raw);
  const size1 = new THREE.Vector3();
  box1.getSize(size1);

  const height = Math.max(0.4, size1.y || 1.78);
  raw.scale.multiplyScalar(1.78 / height);
  raw.updateMatrixWorld(true);

  const box2 = new THREE.Box3().setFromObject(raw);
  const center2 = new THREE.Vector3();
  box2.getCenter(center2);
  raw.position.x -= center2.x;
  raw.position.z -= center2.z;
  raw.position.y -= box2.min.y;
  holder.add(raw);

  const clips = Array.isArray(gltf.animations) ? gltf.animations : [];
  const walkClip =
    clips.find((c) => /walk|run|move|locomotion/i.test(c.name)) ||
    clips[0] ||
    null;

  return {
    holder,
    walkClip,
    boneRig: findBoneRig(holder),
    proceduralRig: gltf.proceduralRig || null
  };
}

function applyOutfitTint(root, colorHex) {
  const tint = new THREE.Color(colorHex);
  const cache = new Map();
  root.traverse((obj) => {
    if (!obj.isMesh || !obj.material) return;
    const tintOne = (mat) => {
      const key = mat.uuid + '_' + colorHex;
      if (cache.has(key)) return cache.get(key);
      const next = mat.clone();
      const name = (obj.name || next.name || '').toLowerCase();
      if (!/skin|face|head|hair|eye|teeth|brow/.test(name) && next.color) {
        next.color.lerp(tint, 0.55);
      }
      cache.set(key, next);
      return next;
    };
    obj.material = Array.isArray(obj.material) ? obj.material.map(tintOne) : tintOne(obj.material);
  });
}

export function createCharactersManager({ scene, step = 76, halfRoad = 9, count = 18 }) {
  const root = new THREE.Group();
  scene.add(root);

  const templates = [];
  const actors = [];
  let loadedCount = 0;

  function pickSidewalkSpot(px, pz, minR = 20, maxR = 210) {
    const angle = Math.random() * Math.PI * 2;
    const dist = minR + Math.random() * (maxR - minR);
    const rawX = px + Math.cos(angle) * dist;
    const rawZ = pz + Math.sin(angle) * dist;
    const axisX = Math.round(rawX / step) * step;
    const axisZ = Math.round(rawZ / step) * step;
    const horiz = Math.random() < 0.5;
    const side = Math.random() < 0.5 ? 1 : -1;
    const offset = halfRoad + 2.8;
    return {
      x: horiz ? rawX : axisX + side * offset,
      z: horiz ? axisZ + side * offset : rawZ,
      horiz,
      dir: side
    };
  }

  function createActor(index, px, pz) {
    const tplIdx = index % Math.max(1, templates.length);
    const tpl = templates[tplIdx];
    const activity = ACTIVITIES[index % ACTIVITIES.length];
    const tint = OUTFIT_TINTS[index % OUTFIT_TINTS.length];

    const wrapper = new THREE.Group();
    let mixer = null;
    let boneRig = { leftLeg: [], rightLeg: [], leftArm: [], rightArm: [], spine: [] };
    let procRig = null;

    if (tpl) {
      const cloned = SkeletonUtils.clone(tpl.holder);
      applyOutfitTint(cloned, tint);
      const scaleJitter = 0.94 + (index % 4) * 0.04;
      cloned.scale.multiplyScalar(scaleJitter);
      wrapper.add(cloned);
      boneRig = findBoneRig(cloned);

      if (tpl.walkClip) {
        mixer = new THREE.AnimationMixer(cloned);
        const action = mixer.clipAction(tpl.walkClip);
        action.enabled = true;
        action.setLoop(THREE.LoopRepeat, Infinity);
        action.timeScale = activity === 'jog' ? 1.35 : activity === 'wait' ? 0.15 : 1.0;
        action.play();
      }
    } else {
      const fb = createFallbackHuman(tint);
      wrapper.add(fb.scene);
      procRig = fb.proceduralRig;
    }

    const spot = pickSidewalkSpot(px, pz, 18, 195);
    wrapper.position.set(spot.x, 0, spot.z);
    root.add(wrapper);

    const speed =
      activity === 'wait' ? 0 :
      activity === 'jog' ? 3.2 :
      activity === 'patrol' ? 1.9 : 1.45;

    return {
      wrapper,
      mixer,
      boneRig,
      procRig,
      activity,
      x: spot.x,
      z: spot.z,
      yaw: spot.horiz ? (spot.dir > 0 ? Math.PI / 2 : -Math.PI / 2) : (spot.dir > 0 ? 0 : Math.PI),
      speed,
      phase: Math.random() * Math.PI * 2,
      stateTimer: 3 + Math.random() * 6,
      groundY: 0
    };
  }

  function rebuildActors(px = 0, pz = 0) {
    actors.forEach((a) => {
      if (a.mixer) a.mixer.stopAllAction();
      root.remove(a.wrapper);
    });
    actors.length = 0;

    for (let i = 0; i < count; i++) {
      actors.push(createActor(i, px, pz));
    }
  }

  function loadAll(px = 0, pz = 0) {
    const loader = new GLTFLoader();
    CHAR_URLS.forEach((url, idx) => {
      loader.load(
        url,
        (gltf) => {
          templates[idx] = normalizeCharacterTemplate(gltf);
          loadedCount++;
          if (loadedCount === CHAR_URLS.length) rebuildActors(px, pz);
        },
        undefined,
        () => {
          loadedCount++;
          if (loadedCount === CHAR_URLS.length && !actors.length) rebuildActors(px, pz);
        }
      );
    });

    setTimeout(() => {
      if (!actors.length) rebuildActors(px, pz);
    }, 900);
  }

  function animateProceduralOrAssist(actor, _dt, nowSec) {
    const freq = actor.activity === 'jog' ? 10.5 : actor.activity === 'wait' ? 2.0 : 6.6;
    const amp = actor.activity === 'wait' ? 0.05 : actor.activity === 'jog' ? 0.72 : 0.48;
    const swing = Math.sin(nowSec * freq + actor.phase) * amp;
    const musclePulse = Math.abs(Math.cos(nowSec * freq + actor.phase));

    if (actor.procRig) {
      const { hips, leftLeg, rightLeg, leftArm, rightArm, torso } = actor.procRig;
      leftLeg.rotation.x = swing;
      rightLeg.rotation.x = -swing;
      leftArm.rotation.x = -swing * 0.75;
      rightArm.rotation.x = swing * 0.75;
      torso.rotation.y = Math.sin(nowSec * freq * 0.5 + actor.phase) * 0.14;
      hips.position.y = 0.96 + musclePulse * 0.05;
      return;
    }

    if (!actor.mixer) {
      actor.boneRig.leftLeg.forEach((b) => { b.rotation.x = swing * 0.65; });
      actor.boneRig.rightLeg.forEach((b) => { b.rotation.x = -swing * 0.65; });
      actor.boneRig.leftArm.forEach((b) => { b.rotation.x = -swing * 0.5; });
      actor.boneRig.rightArm.forEach((b) => { b.rotation.x = swing * 0.5; });
      actor.wrapper.position.y = actor.groundY + musclePulse * 0.04;
    }
  }

  function update(dt, nowMs, playerState) {
    const nowSec = nowMs * 0.001;

    for (let i = 0; i < actors.length; i++) {
      const a = actors[i];
      a.stateTimer -= dt;

      if (a.stateTimer <= 0) {
        a.stateTimer = 4 + Math.random() * 6;
        if (a.activity === 'wait') {
          a.yaw += (Math.random() - 0.5) * 1.4;
        } else {
          const turn = Math.random() < 0.25 ? Math.PI / 2 : (Math.random() - 0.5) * 0.6;
          a.yaw += turn;
        }
      }

      if (a.speed > 0.05) {
        a.x += Math.sin(a.yaw) * a.speed * dt;
        a.z += Math.cos(a.yaw) * a.speed * dt;
      }

      if (Math.hypot(a.x - playerState.x, a.z - playerState.z) > 230) {
        const spot = pickSidewalkSpot(playerState.x, playerState.z, 35, 185);
        a.x = spot.x;
        a.z = spot.z;
        a.yaw = spot.horiz ? (spot.dir > 0 ? Math.PI / 2 : -Math.PI / 2) : (spot.dir > 0 ? 0 : Math.PI);
      }

      a.wrapper.position.x = a.x;
      a.wrapper.position.z = a.z;
      a.wrapper.rotation.y = a.yaw;

      if (a.mixer) {
        a.mixer.update(dt);
        a.wrapper.position.y = a.groundY;
      } else {
        animateProceduralOrAssist(a, dt, nowSec);
      }
    }
  }

  function getActors() {
    return actors;
  }

  return { loadAll, update, getActors };
}
