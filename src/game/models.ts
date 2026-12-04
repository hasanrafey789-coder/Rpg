import * as THREE from 'three';
import type { ElementType, EnemyArchetype } from './types';

export const ELEMENT_COLORS: Record<ElementType, number> = {
  anemo: 0x38d9a9,
  pyro: 0xff6b4a,
  cryo: 0x63d2ff,
};

export interface HeroModelRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  cape: THREE.Mesh;
  weaponPivot: THREE.Group;
  gliderGroup: THREE.Group;
  visionGem: THREE.Mesh;
  materialsToFlash: THREE.MeshStandardMaterial[];
}

export function buildHeroRig(
  charId: string,
  element: ElementType,
  contactShadowTex: THREE.Texture
): HeroModelRig {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const materialsToFlash: THREE.MeshStandardMaterial[] = [];

  const primaryColor =
    charId === 'kaelen' ? 0x226860 : charId === 'lyra' ? 0x992b24 : 0x245682;
  const trimColor =
    charId === 'kaelen' ? 0xe5c16c : charId === 'lyra' ? 0xf2b84b : 0xbbe8ff;
  const hairColor =
    charId === 'kaelen' ? 0xd9ceb8 : charId === 'lyra' ? 0x4b1d1b : 0xbad6eb;
  const elementColor = ELEMENT_COLORS[element];

  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xf7d7c4,
    roughness: 0.72,
    metalness: 0.02,
  });
  const clothMat = new THREE.MeshStandardMaterial({
    color: primaryColor,
    roughness: 0.78,
    metalness: 0.08,
  });
  const metalMat = new THREE.MeshStandardMaterial({
    color: trimColor,
    roughness: 0.24,
    metalness: 0.82,
  });
  const darkBootMat = new THREE.MeshStandardMaterial({
    color: 0x222633,
    roughness: 0.65,
    metalness: 0.15,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: hairColor,
    roughness: 0.55,
    metalness: 0.05,
  });
  const visionMat = new THREE.MeshStandardMaterial({
    color: elementColor,
    emissive: elementColor,
    emissiveIntensity: 1.4,
    roughness: 0.15,
    metalness: 0.2,
  });
  materialsToFlash.push(skinMat, clothMat, metalMat, darkBootMat, hairMat);

  // Ground contact shadow
  const shadowDisc = new THREE.Mesh(
    new THREE.CircleGeometry(0.65, 24),
    new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    })
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.02;
  root.add(shadowDisc);

  // Legs (bottom-center grounded at y = 0)
  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.14, 0.68, 0);
  const legGeo = new THREE.CapsuleGeometry(0.085, 0.36, 4, 8);
  const bootGeo = new THREE.BoxGeometry(0.18, 0.28, 0.24);
  const lThigh = new THREE.Mesh(legGeo, darkBootMat);
  lThigh.position.y = -0.22;
  lThigh.castShadow = true;
  const lBoot = new THREE.Mesh(bootGeo, darkBootMat);
  lBoot.position.set(0, -0.52, 0.03);
  lBoot.castShadow = true;
  leftLeg.add(lThigh, lBoot);
  bodyPivot.add(leftLeg);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.14, 0.68, 0);
  const rThigh = new THREE.Mesh(legGeo, darkBootMat);
  rThigh.position.y = -0.22;
  rThigh.castShadow = true;
  const rBoot = new THREE.Mesh(bootGeo, darkBootMat);
  rBoot.position.set(0, -0.52, 0.03);
  rBoot.castShadow = true;
  rightLeg.add(rThigh, rBoot);
  bodyPivot.add(rightLeg);

  // Torso tunic + gold belt + Vision gem
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.62, 10), clothMat);
  torso.position.y = 0.98;
  torso.castShadow = true;
  bodyPivot.add(torso);

  const chestPlate = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.23, 0.26, 10), metalMat);
  chestPlate.position.y = 1.12;
  chestPlate.castShadow = true;
  bodyPivot.add(chestPlate);

  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.08, 10), metalMat);
  belt.position.y = 0.74;
  bodyPivot.add(belt);

  // Vision gem mounted on the back/waist with golden Vision bezel
  const visionBezel = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.025, 6, 14), metalMat);
  visionBezel.position.set(0, 0.84, -0.27);
  bodyPivot.add(visionBezel);

  const visionGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.105, 0), visionMat);
  visionGem.position.set(0, 0.84, -0.27);
  bodyPivot.add(visionGem);

  // Ornamental Collar / Scarf
  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.065, 8, 16), metalMat);
  scarf.rotation.x = Math.PI / 2;
  scarf.position.y = 1.29;
  bodyPivot.add(scarf);

  // Flowing Cape / Mantle
  const capeShape = new THREE.Shape();
  capeShape.moveTo(-0.24, 0);
  capeShape.lineTo(0.24, 0);
  capeShape.lineTo(0.36, -0.85);
  capeShape.lineTo(0, -0.98);
  capeShape.lineTo(-0.36, -0.85);
  capeShape.closePath();
  const capeGeo = new THREE.ExtrudeGeometry(capeShape, {
    depth: 0.03,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.01,
    bevelSegments: 2,
  });
  const cape = new THREE.Mesh(capeGeo, clothMat);
  cape.position.set(0, 1.26, -0.22);
  cape.rotation.x = 0.16;
  cape.castShadow = true;
  bodyPivot.add(cape);

  // Head & stylized anime hair locks
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.5, 0);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 12), skinMat);
  head.castShadow = true;
  headGroup.add(head);

  const hairCrown = new THREE.Mesh(
    new THREE.SphereGeometry(0.248, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.64),
    hairMat
  );
  hairCrown.position.y = 0.03;
  hairCrown.rotation.x = -0.15;
  headGroup.add(hairCrown);

  // Sculpted side hair locks + flowing back ponytail
  const sideLockGeo = new THREE.ConeGeometry(0.065, 0.34, 6);
  const leftLock = new THREE.Mesh(sideLockGeo, hairMat);
  leftLock.position.set(-0.2, -0.06, 0.06);
  leftLock.rotation.z = -0.15;
  leftLock.rotation.x = Math.PI;
  const rightLock = new THREE.Mesh(sideLockGeo, hairMat);
  rightLock.position.set(0.2, -0.06, 0.06);
  rightLock.rotation.z = 0.15;
  rightLock.rotation.x = Math.PI;
  headGroup.add(leftLock, rightLock);

  const hairTail = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.48, 6), hairMat);
  hairTail.position.set(0, -0.05, -0.22);
  hairTail.rotation.x = -0.48;
  headGroup.add(hairTail);

  // Shoulder pauldrons
  const pauldronGeo = new THREE.SphereGeometry(0.13, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55);
  const leftPauldron = new THREE.Mesh(pauldronGeo, metalMat);
  leftPauldron.position.set(-0.31, 1.26, 0);
  leftPauldron.rotation.z = 0.35;
  const rightPauldron = new THREE.Mesh(pauldronGeo, metalMat);
  rightPauldron.position.set(0.31, 1.26, 0);
  rightPauldron.rotation.z = -0.35;
  bodyPivot.add(leftPauldron, rightPauldron);

  bodyPivot.add(headGroup);

  // Arms
  const armGeo = new THREE.CapsuleGeometry(0.068, 0.36, 4, 8);
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.32, 1.22, 0);
  const lArmMesh = new THREE.Mesh(armGeo, clothMat);
  lArmMesh.position.y = -0.2;
  lArmMesh.castShadow = true;
  leftArm.add(lArmMesh);
  bodyPivot.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.32, 1.22, 0);
  const rArmMesh = new THREE.Mesh(armGeo, clothMat);
  rArmMesh.position.y = -0.2;
  rArmMesh.castShadow = true;
  rightArm.add(rArmMesh);

  // Weapon attached to right hand
  const weaponPivot = new THREE.Group();
  weaponPivot.position.set(0, -0.42, 0.08);
  rightArm.add(weaponPivot);

  if (charId === 'kaelen') {
    // Windblade Sword
    const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.24, 8), metalMat);
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.05, 0.07), metalMat);
    guard.position.y = 0.12;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.95, 0.025), visionMat);
    blade.position.y = 0.6;
    weaponPivot.add(hilt, guard, blade);
    weaponPivot.rotation.x = Math.PI * 0.45;
  } else if (charId === 'lyra') {
    // Ember Polearm
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 1.55, 8), darkBootMat);
    shaft.position.y = 0.35;
    const spearHead = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.38, 6), visionMat);
    spearHead.position.y = 1.22;
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.02, 6, 12), metalMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 1.02;
    weaponPivot.add(shaft, spearHead, collar);
    weaponPivot.rotation.x = Math.PI * 0.42;
  } else {
    // Frost Catalyst floating tome/crystal
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), visionMat);
    core.position.set(0.1, 0.15, 0.28);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.02, 6, 16), metalMat);
    ring.position.copy(core.position);
    weaponPivot.add(core, ring);
  }
  bodyPivot.add(rightArm);

  // Wind Glider Wings (visible when gliding!)
  const gliderGroup = new THREE.Group();
  gliderGroup.position.set(0, 1.25, -0.25);
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, 0);
  wingShape.lineTo(1.15, 0.35);
  wingShape.lineTo(1.35, -0.15);
  wingShape.lineTo(0.75, -0.45);
  wingShape.lineTo(0.12, -0.22);
  wingShape.closePath();

  const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
    depth: 0.025,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.01,
    bevelSegments: 1,
  });
  const wingMat = new THREE.MeshStandardMaterial({
    color: 0x2675a8,
    emissive: 0x1e6b99,
    emissiveIntensity: 0.45,
    roughness: 0.3,
    metalness: 0.4,
  });
  const wingTrimMat = new THREE.MeshStandardMaterial({
    color: 0xf4cf76,
    roughness: 0.25,
    metalness: 0.85,
  });

  const rightWing = new THREE.Mesh(wingGeo, wingMat);
  rightWing.position.x = 0.08;
  const leftWing = new THREE.Mesh(wingGeo, wingMat);
  leftWing.scale.x = -1;
  leftWing.position.x = -0.08;
  const gliderSpine = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), wingTrimMat);
  gliderGroup.add(leftWing, rightWing, gliderSpine);
  gliderGroup.visible = false;
  bodyPivot.add(gliderGroup);

  return {
    root,
    bodyPivot,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    cape,
    weaponPivot,
    gliderGroup,
    visionGem,
    materialsToFlash,
  };
}

export interface EnemyModelRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  leftArm?: THREE.Group;
  rightArm?: THREE.Group;
  auraRing: THREE.Mesh;
  materialsToFlash: THREE.MeshStandardMaterial[];
}

export function buildEnemyRig(
  archetype: EnemyArchetype,
  element: ElementType | null,
  contactShadowTex: THREE.Texture
): EnemyModelRig {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const materialsToFlash: THREE.MeshStandardMaterial[] = [];
  const shadowScale = archetype === 'ruin_sentinel' ? 2.4 : archetype.startsWith('hilichurl') ? 0.78 : 0.65;

  const shadowDisc = new THREE.Mesh(
    new THREE.CircleGeometry(shadowScale, 24),
    new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    })
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.02;
  root.add(shadowDisc);

  // Elemental aura indicator ring on ground
  const auraColor = element ? ELEMENT_COLORS[element] : 0xffb347;
  const auraRing = new THREE.Mesh(
    new THREE.RingGeometry(shadowScale * 0.75, shadowScale * 0.92, 24),
    new THREE.MeshBasicMaterial({
      color: auraColor,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: element ? 0.65 : 0,
      depthWrite: false,
    })
  );
  auraRing.rotation.x = -Math.PI / 2;
  auraRing.position.y = 0.035;
  root.add(auraRing);

  if (archetype.startsWith('slime')) {
    const baseColor =
      archetype === 'slime_pyro' ? 0xf25238 : archetype === 'slime_cryo' ? 0x56c8f5 : 0x3bd4a2;
    const slimeMat = new THREE.MeshPhysicalMaterial({
      color: baseColor,
      emissive: baseColor,
      emissiveIntensity: 0.28,
      roughness: 0.18,
      metalness: 0.05,
      clearcoat: 0.85,
      clearcoatRoughness: 0.15,
    });
    const crestMat = new THREE.MeshStandardMaterial({
      color: 0xffe8a3,
      roughness: 0.3,
      metalness: 0.6,
    });
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xfff8d6 });
    materialsToFlash.push(slimeMat, crestMat);

    // Squashed droplet dome
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.55, 16, 12), slimeMat);
    body.scale.set(1.15, 0.82, 1.15);
    body.position.y = 0.44;
    body.castShadow = true;
    bodyPivot.add(body);

    // Eyes
    const lEye = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 8), eyeMat);
    lEye.position.set(-0.18, 0.5, 0.52);
    const rEye = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 8), eyeMat);
    rEye.position.set(0.18, 0.5, 0.52);
    bodyPivot.add(lEye, rEye);

    // Elemental horns/wings on top
    const hornL = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.34, 6), crestMat);
    hornL.position.set(-0.24, 0.92, 0);
    hornL.rotation.z = 0.35;
    const hornR = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.34, 6), crestMat);
    hornR.position.set(0.24, 0.92, 0);
    hornR.rotation.z = -0.35;
    bodyPivot.add(hornL, hornR);

    return { root, bodyPivot, auraRing, materialsToFlash };
  }

  if (archetype === 'hilichurl_melee' || archetype === 'hilichurl_archer') {
    const isArcher = archetype === 'hilichurl_archer';
    const skinMat = new THREE.MeshStandardMaterial({
      color: 0x2d2a32,
      roughness: 0.8,
      metalness: 0.05,
    });
    const maskMat = new THREE.MeshStandardMaterial({
      color: 0xebe4d1,
      roughness: 0.55,
      metalness: 0.1,
    });
    const furMat = new THREE.MeshStandardMaterial({
      color: isArcher ? 0x9c3d2d : 0x5c4738,
      roughness: 0.9,
      metalness: 0.0,
    });
    const woodMat = new THREE.MeshStandardMaterial({
      color: 0x6e4728,
      roughness: 0.78,
      metalness: 0.05,
    });
    materialsToFlash.push(skinMat, maskMat, furMat, woodMat);

    // Legs
    const legGeo = new THREE.CapsuleGeometry(0.08, 0.4, 4, 8);
    const lLeg = new THREE.Mesh(legGeo, skinMat);
    lLeg.position.set(-0.15, 0.32, 0);
    const rLeg = new THREE.Mesh(legGeo, skinMat);
    rLeg.position.set(0.15, 0.32, 0);
    bodyPivot.add(lLeg, rLeg);

    // Torso & fur ruff
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.2, 0.62, 8), skinMat);
    torso.position.y = 0.92;
    torso.castShadow = true;
    const ruff = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.09, 6, 12), furMat);
    ruff.rotation.x = Math.PI / 2;
    ruff.position.y = 1.2;
    bodyPivot.add(torso, ruff);

    // Head + iconic white Hilichurl mask & horns
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), skinMat);
    head.position.set(0, 1.44, 0);
    const mask = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.18, 0.14, 6), maskMat);
    mask.rotation.x = Math.PI / 2;
    mask.position.set(0, 1.44, 0.15);
    const hornL = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.32, 6), maskMat);
    hornL.position.set(-0.18, 1.66, 0);
    hornL.rotation.z = 0.38;
    const hornR = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.32, 6), maskMat);
    hornR.position.set(0.18, 1.66, 0);
    hornR.rotation.z = -0.38;
    bodyPivot.add(head, mask, hornL, hornR);

    // Arms + weapon
    const leftArm = new THREE.Group();
    leftArm.position.set(-0.3, 1.18, 0);
    const lArmMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.36, 4, 8), skinMat);
    lArmMesh.position.y = -0.18;
    leftArm.add(lArmMesh);

    const rightArm = new THREE.Group();
    rightArm.position.set(0.3, 1.18, 0);
    const rArmMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.36, 4, 8), skinMat);
    rArmMesh.position.y = -0.18;
    rightArm.add(rArmMesh);

    if (isArcher) {
      const bow = new THREE.Mesh(
        new THREE.TorusGeometry(0.32, 0.03, 6, 14, Math.PI),
        woodMat
      );
      bow.position.set(0, -0.35, 0.15);
      bow.rotation.y = Math.PI / 2;
      rightArm.add(bow);
    } else {
      const club = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.05, 0.85, 7), woodMat);
      club.position.set(0, -0.45, 0.25);
      club.rotation.x = Math.PI * 0.42;
      rightArm.add(club);
    }

    bodyPivot.add(leftArm, rightArm);
    return { root, bodyPivot, leftArm, rightArm, auraRing, materialsToFlash };
  }

  // Ruin Sentinel Boss (Towering ancient stone-and-bronze automaton)
  const stoneArmorMat = new THREE.MeshStandardMaterial({
    color: 0x4c4d52,
    roughness: 0.78,
    metalness: 0.22,
  });
  const bronzeMat = new THREE.MeshStandardMaterial({
    color: 0xb68b44,
    roughness: 0.28,
    metalness: 0.82,
  });
  const coreMat = new THREE.MeshStandardMaterial({
    color: 0xff8c2b,
    emissive: 0xff6a00,
    emissiveIntensity: 1.8,
    roughness: 0.15,
    metalness: 0.2,
  });
  materialsToFlash.push(stoneArmorMat, bronzeMat);

  // Heavy bipedal legs
  const legMeshGeo = new THREE.BoxGeometry(0.55, 1.45, 0.65);
  const footGeo = new THREE.BoxGeometry(0.75, 0.3, 0.95);
  const lLeg = new THREE.Mesh(legMeshGeo, stoneArmorMat);
  lLeg.position.set(-0.72, 0.85, 0);
  lLeg.castShadow = true;
  const lFoot = new THREE.Mesh(footGeo, bronzeMat);
  lFoot.position.set(-0.72, 0.15, 0.1);
  const rLeg = new THREE.Mesh(legMeshGeo, stoneArmorMat);
  rLeg.position.set(0.72, 0.85, 0);
  rLeg.castShadow = true;
  const rFoot = new THREE.Mesh(footGeo, bronzeMat);
  rFoot.position.set(0.72, 0.15, 0.1);
  bodyPivot.add(lLeg, lFoot, rLeg, rFoot);

  // Hulking Chest Chassis + Glowing Cyclops Core
  const chassis = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 0.85, 1.55, 8), stoneArmorMat);
  chassis.position.y = 2.35;
  chassis.castShadow = true;
  const collarRing = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.14, 8, 16), bronzeMat);
  collarRing.rotation.x = Math.PI / 2;
  collarRing.position.y = 3.05;
  const coreEye = new THREE.Mesh(new THREE.SphereGeometry(0.36, 14, 12), coreMat);
  coreEye.position.set(0, 2.48, 0.88);
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.72, 0.45, 8), bronzeMat);
  crown.position.y = 3.35;
  bodyPivot.add(chassis, collarRing, coreEye, crown);

  // Articulated Massive Arms
  const leftArm = new THREE.Group();
  leftArm.position.set(-1.35, 2.7, 0);
  const lPauldron = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.7, 0.85), bronzeMat);
  const lForearm = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.28, 1.45, 8), stoneArmorMat);
  lForearm.position.y = -0.85;
  lForearm.castShadow = true;
  leftArm.add(lPauldron, lForearm);

  const rightArm = new THREE.Group();
  rightArm.position.set(1.35, 2.7, 0);
  const rPauldron = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.7, 0.85), bronzeMat);
  const rForearm = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.28, 1.45, 8), stoneArmorMat);
  rForearm.position.y = -0.85;
  rForearm.castShadow = true;
  rightArm.add(rPauldron, rForearm);

  bodyPivot.add(leftArm, rightArm);

  // Floating Ancient Bronze Back Halo behind Ruin Sentinel
  const backRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.45, 0.08, 8, 24),
    bronzeMat
  );
  backRing.position.set(0, 2.65, -0.95);
  const backCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), coreMat);
  backCore.position.set(0, 2.65, -0.95);
  bodyPivot.add(backRing, backCore);

  return { root, bodyPivot, leftArm, rightArm, auraRing, materialsToFlash };
}

export function buildSanctuaryMonument(stoneTex: THREE.Texture, stoneBump: THREE.Texture): THREE.Group {
  const group = new THREE.Group();

  const stoneMat = new THREE.MeshStandardMaterial({
    map: stoneTex,
    bumpMap: stoneBump,
    bumpScale: 0.06,
    color: 0xe6decb,
    roughness: 0.86,
    metalness: 0.06,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0xd9b35b,
    roughness: 0.24,
    metalness: 0.86,
  });
  const orbMat = new THREE.MeshStandardMaterial({
    color: 0x4ef2c8,
    emissive: 0x26c79c,
    emissiveIntensity: 1.65,
    roughness: 0.12,
    metalness: 0.15,
  });

  // 3-tier octagonal plinth with bronze trim band
  const base1 = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 6.2, 0.55, 8), stoneMat);
  base1.position.y = 0.275;
  base1.receiveShadow = true;
  const base2 = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 4.3, 0.65, 8), stoneMat);
  base2.position.y = 0.85;
  base2.receiveShadow = true;
  const trimBand = new THREE.Mesh(new THREE.CylinderGeometry(1.42, 1.52, 0.18, 8), trimMat);
  trimBand.position.y = 3.62;
  const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.6, 2.6, 8), stoneMat);
  pedestal.position.y = 2.4;
  pedestal.castShadow = true;

  // Sweeping Anemo Statue Wings
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, 0);
  wingShape.lineTo(2.4, 3.6);
  wingShape.lineTo(1.7, 4.4);
  wingShape.lineTo(0.2, 1.8);
  wingShape.closePath();
  const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
    depth: 0.24,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.05,
    bevelSegments: 2,
  });
  const wingR = new THREE.Mesh(wingGeo, stoneMat);
  wingR.position.set(0.35, 3.3, -0.1);
  wingR.castShadow = true;
  const wingL = new THREE.Mesh(wingGeo, stoneMat);
  wingL.scale.x = -1;
  wingL.position.set(-0.35, 3.3, -0.1);
  wingL.castShadow = true;

  // Spire & floating Anemo Relic
  const spire = new THREE.Mesh(new THREE.ConeGeometry(0.85, 3.4, 8), stoneMat);
  spire.position.y = 5.1;
  spire.castShadow = true;

  const halo = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.09, 10, 28), trimMat);
  halo.position.y = 7.4;
  halo.name = 'sanctuary_halo';

  const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.65, 1), orbMat);
  orb.position.y = 7.4;
  orb.name = 'sanctuary_orb';

  // Carved stone outer arch + corner brazier sconces on the plinth
  const arch = new THREE.Mesh(
    new THREE.TorusGeometry(3.4, 0.24, 8, 24, Math.PI),
    stoneMat
  );
  arch.position.set(0, 3.3, -0.35);
  arch.castShadow = true;

  const sconceGeo = new THREE.CylinderGeometry(0.22, 0.28, 0.7, 6);
  const flameGeo = new THREE.OctahedronGeometry(0.18, 0);
  const flameMat = new THREE.MeshStandardMaterial({
    color: 0xffd27d,
    emissive: 0xff9d2e,
    emissiveIntensity: 1.8,
    roughness: 0.2,
  });
  const sconceOffsets: [number, number][] = [
    [-3.1, 2.1],
    [3.1, 2.1],
    [-3.1, -2.1],
    [3.1, -2.1],
  ];
  for (const [sx, sz] of sconceOffsets) {
    const sconce = new THREE.Mesh(sconceGeo, trimMat);
    sconce.position.set(sx, 1.35, sz);
    const flame = new THREE.Mesh(flameGeo, flameMat);
    flame.position.set(sx, 1.85, sz);
    group.add(sconce, flame);
  }

  group.add(base1, base2, trimBand, pedestal, wingR, wingL, spire, arch, halo, orb);
  return group;
}

export function buildShrineMonument(element: ElementType, stoneTex: THREE.Texture): {
  group: THREE.Group;
  crystal: THREE.Mesh;
  ring: THREE.Mesh;
} {
  const group = new THREE.Group();
  const elColor = ELEMENT_COLORS[element];

  const stoneMat = new THREE.MeshStandardMaterial({
    map: stoneTex,
    color: 0xffffff,
    roughness: 0.8,
    metalness: 0.08,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xd6b05c,
    roughness: 0.3,
    metalness: 0.8,
  });
  const crystalMat = new THREE.MeshStandardMaterial({
    color: elColor,
    emissive: elColor,
    emissiveIntensity: 1.2,
    roughness: 0.18,
    metalness: 0.2,
  });

  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.5, 0.6, 6), stoneMat);
  plinth.position.y = 0.3;
  plinth.receiveShadow = true;

  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.9, 2.4, 6), stoneMat);
  pillar.position.y = 1.7;
  pillar.castShadow = true;

  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.72, 0.35, 6), brassMat);
  cap.position.y = 3.0;

  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 0), crystalMat);
  crystal.position.y = 4.1;

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(2.8, 3.05, 32),
    new THREE.MeshBasicMaterial({
      color: 0xff5a5a,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.7,
      depthWrite: false,
    })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.08;

  group.add(plinth, pillar, cap, crystal, ring);
  return { group, crystal, ring };
}

export function buildTreasureChest(): {
  group: THREE.Group;
  lid: THREE.Group;
  gem: THREE.Mesh;
} {
  const group = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({
    color: 0x6b3e26,
    roughness: 0.75,
    metalness: 0.08,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xe6be5a,
    roughness: 0.25,
    metalness: 0.85,
  });
  const gemMat = new THREE.MeshStandardMaterial({
    color: 0x48e5c2,
    emissive: 0x38d9a9,
    emissiveIntensity: 1.4,
    roughness: 0.15,
  });

  const box = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.55, 0.75), woodMat);
  box.position.y = 0.275;
  box.castShadow = true;
  const trim = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.1, 0.81), goldMat);
  trim.position.y = 0.48;

  const lid = new THREE.Group();
  lid.position.set(0, 0.55, -0.375);
  const lidMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.375, 0.375, 1.12, 10, 1, false, 0, Math.PI), woodMat);
  lidMesh.rotation.z = Math.PI / 2;
  lidMesh.rotation.y = Math.PI / 2;
  lidMesh.position.z = 0.375;
  lid.add(lidMesh);

  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), gemMat);
  gem.position.set(0, 0.55, 0.42);

  group.add(box, trim, lid, gem);
  return { group, lid, gem };
}
