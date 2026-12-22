import * as THREE from 'three';

export function createMissionsSystem({
  scene,
  step = 76,
  halfRoad = 9,
  trafficCars = [],
  charactersManager = null,
  onHudUpdate
}) {
  const root = new THREE.Group();
  scene.add(root);

  const missionDefs = [
    { id: 'pickup', title: 'Prise en charge', reward: 250, duration: 75, kind: 'pickup' },
    { id: 'delivery', title: 'Livraison express', reward: 400, duration: 90, kind: 'delivery' },
    { id: 'escort', title: 'Escorte urbaine', reward: 550, duration: 110, kind: 'escort' }
  ];

  let missionIndex = 0;
  let activeMission = null;
  let completedCount = 0;
  let score = 0;
  let elapsedInMission = 0;
  let targetActor = null;
  let passengerOnBoard = false;

  const markerGeo = new THREE.RingGeometry(2.6, 3.4, 28);
  const markerMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.8
  });
  const markerMesh = new THREE.Mesh(markerGeo, markerMat);
  markerMesh.rotation.x = -Math.PI / 2;
  markerMesh.position.y = 0.08;
  root.add(markerMesh);

  function pickRoadsidePoint(playerX, playerZ, minDist = 65, maxDist = 175) {
    const angle = Math.random() * Math.PI * 2;
    const dist = minDist + Math.random() * (maxDist - minDist);
    const rawX = playerX + Math.cos(angle) * dist;
    const rawZ = playerZ + Math.sin(angle) * dist;
    const axisX = Math.round(rawX / step) * step;
    const axisZ = Math.round(rawZ / step) * step;
    const onHoriz = Math.random() < 0.5;
    const side = Math.random() < 0.5 ? 1 : -1;
    return {
      x: onHoriz ? rawX : axisX + side * (halfRoad + 3.0),
      z: onHoriz ? axisZ + side * (halfRoad + 3.0) : rawZ
    };
  }

  function releaseTargetActor() {
    if (targetActor) {
      targetActor.wrapper.visible = true;
      targetActor.speed = targetActor.activity === 'wait' ? 0 : 1.45;
      targetActor = null;
    }
    passengerOnBoard = false;
  }

  function bindActorToPoint(x, z, playerX, playerZ) {
    releaseTargetActor();
    const actors = charactersManager?.getActors?.() || [];
    if (!actors.length) return;

    const candidates = actors.filter((a) => Math.hypot(a.x - playerX, a.z - playerZ) > 25);
    targetActor = candidates[missionIndex % candidates.length] || actors[0];

    targetActor.x = x;
    targetActor.z = z;
    targetActor.speed = 0;
    targetActor.wrapper.visible = true;
    targetActor.wrapper.position.set(x, 0, z);
  }

  function startMission(playerX, playerZ) {
    const def = missionDefs[missionIndex % missionDefs.length];
    const target = pickRoadsidePoint(playerX, playerZ, 65, 165);

    activeMission = {
      ...def,
      targetX: target.x,
      targetZ: target.z,
      phase: def.kind === 'pickup' ? 'to_client' : 'to_target'
    };
    elapsedInMission = 0;

    bindActorToPoint(target.x, target.z, playerX, playerZ);
    markerMesh.position.set(target.x, 0.08, target.z);
    markerMat.color.setHex(activeMission.phase === 'to_client' ? 0xf59e0b : 0x22c55e);
  }

  function emitHud() {
    if (!onHudUpdate || !activeMission) return;
    const remaining = Math.max(0, Math.ceil(activeMission.duration - elapsedInMission));
    const suffix =
      activeMission.kind === 'pickup'
        ? passengerOnBoard
          ? 'Dépose'
          : 'Client'
        : 'Zone';

    onHudUpdate({
      mission: `${activeMission.title} (${suffix})`,
      timer: remaining,
      score,
      completed: completedCount
    });
  }

  function update(dt, _nowMs, playerState) {
    if (!activeMission) startMission(playerState.x, playerState.z);

    elapsedInMission += dt;
    markerMesh.rotation.z += dt * 1.4;

    if (targetActor && !passengerOnBoard) {
      targetActor.yaw = Math.atan2(playerState.x - targetActor.x, playerState.z - targetActor.z);
    }

    if (trafficCars.length > 0 && activeMission.kind === 'escort') {
      const leadCar = trafficCars[missionIndex % trafficCars.length];
      if (leadCar) {
        leadCar.targetSpeed = Math.max(14, Math.min(24, Math.abs(playerState.speed) + 4));
      }
    }

    const distToTarget = Math.hypot(
      playerState.x - activeMission.targetX,
      playerState.z - activeMission.targetZ
    );

    if (distToTarget < 6.5) {
      if (activeMission.kind === 'pickup' && activeMission.phase === 'to_client') {
        activeMission.phase = 'to_target';
        passengerOnBoard = true;
        if (targetActor) targetActor.wrapper.visible = false;

        const dest = pickRoadsidePoint(playerState.x, playerState.z, 75, 175);
        activeMission.targetX = dest.x;
        activeMission.targetZ = dest.z;
        markerMesh.position.set(dest.x, 0.08, dest.z);
        markerMat.color.setHex(0x22c55e);
      } else {
        completedCount++;
        score += activeMission.reward;
        missionIndex++;
        releaseTargetActor();
        startMission(playerState.x, playerState.z);
      }
    } else if (elapsedInMission >= activeMission.duration) {
      missionIndex++;
      releaseTargetActor();
      startMission(playerState.x, playerState.z);
    }

    emitHud();
  }

  function reset(playerX = 0, playerZ = 0) {
    missionIndex = 0;
    completedCount = 0;
    score = 0;
    releaseTargetActor();
    startMission(playerX, playerZ);
    emitHud();
  }

  return { update, reset };
}
