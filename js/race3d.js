/**
 * Three.js 3D Chase-View Running Duck Race Arena
 *
 * Features:
 * - Natural horizon approach: 320-unit track with atmospheric linear fog so the Finish Arch
 *   stays permanently grounded at the end of the course and naturally emerges out of the
 *   horizon mist around ~80% of the race as ducks physically run toward it.
 * - 3 Rich Living Worlds with signature wildlife & weather:
 *     1. 'tropical' – White-sand beach, curved palm trees, beach umbrellas, striped beach balls,
 *                     sandcastles, starfish, and soaring 3D seagulls overhead.
 *     2. 'lily'     – Lush emerald forest river, floating lily pads with lotus blooms, wildflowers,
 *                     animated hopping 3D green frogs cheering along the banks, and fluttering butterflies.
 *     3. 'sunset'   – Golden desert canyon, saguaro & prickly-pear cacti, desert dunes,
 *                     swirling 3D sandstorm gusts, spinning dust-devils, and rolling tumbleweeds.
 * - Expressive 2-legged running 3D ducks with hip/ankle run cycle, ground contact shadows,
 *   counter-swinging wings, racing number bibs, hats, Rainbow FEVER trails & 3D star bursts!
 */

import { FINISH_LINE_PROGRESS, RACE_PHYSICS, getDuckStyle } from './config.js';

const THREE_CDN_URL = 'https://cdn.jsdelivr.net/npm/three@0.169.0/build/three.module.js';

const START_Z = 160;
const FINISH_Z = -160;
const TRACK_LENGTH = START_Z - FINISH_Z; // 320 world units

export const TRACK_THEMES = Object.freeze({
  tropical: {
    id: 'tropical',
    label: 'Tropical Beach',
    skyStops: ['#2EA7E0', '#7DD3FC', '#DDF4FF', '#FFF6DA'],
    fogColor: 0xe6f6ff,
    fogNear: 46,
    fogFar: 112,
    groundColor: '#FFF3D1',
    waterBase: '#0EA5E9',
    waterDeep: '#0284C7',
    railColor: '#FFFFFF',
    sunColor: 0xfff8e6,
    hemiSky: 0xdcf4ff,
    hemiGround: 0xfde68a,
  },
  lily: {
    id: 'lily',
    label: 'Forest River',
    skyStops: ['#2563EB', '#60A5FA', '#BAE6FD', '#E2F8F0'],
    fogColor: 0xdaf3ec,
    fogNear: 44,
    fogFar: 110,
    groundColor: '#4EA851',
    waterBase: '#0891B2',
    waterDeep: '#0369A1',
    railColor: '#3B7A3E',
    sunColor: 0xfff7dc,
    hemiSky: 0xcbeeff,
    hemiGround: 0x2e7d32,
  },
  sunset: {
    id: 'sunset',
    label: 'Desert Sandstorm',
    skyStops: ['#B45309', '#EA580C', '#FDBA74', '#FEF08A'],
    fogColor: 0xf6c992,
    fogNear: 38,
    fogFar: 102,
    groundColor: '#F3CF7A',
    waterBase: '#0284C7',
    waterDeep: '#1D4ED8',
    railColor: '#FFFBEB',
    sunColor: 0xffd199,
    hemiSky: 0xfdba74,
    hemiGround: 0xc26a1b,
  },
});

let threeModulePromise = null;
function loadThree() {
  if (!threeModulePromise) {
    threeModulePromise = import(THREE_CDN_URL);
  }
  return threeModulePromise;
}

/**
 * Gentle scenic S-curve X centerline along the 320-unit track.
 */
function chuteCenterX(z) {
  const norm = (START_Z - z) / TRACK_LENGTH; // 0 at start, 1 at finish
  return Math.sin(norm * Math.PI * 3.0) * 6.5;
}

function chuteDxDz(z) {
  const norm = (START_Z - z) / TRACK_LENGTH;
  return -Math.cos(norm * Math.PI * 3.0) * 6.5 * ((Math.PI * 3.0) / TRACK_LENGTH);
}

/**
 * Playful rolling hills along the 320-unit track (smoothly flat at start & finish).
 */
function chuteSurfaceY(z) {
  const t = Math.max(0, Math.min(1, (START_Z - z) / TRACK_LENGTH));
  const env = Math.sin(t * Math.PI);
  const hump = (0.5 + 0.5 * Math.sin(t * Math.PI * 7 - Math.PI * 0.5)) * 2.1;
  return 0.75 + env * hump;
}

function chuteDyDz(z) {
  const eps = 0.35;
  return (chuteSurfaceY(z + eps) - chuteSurfaceY(z - eps)) / (2 * eps);
}

function createSkyTexture(THREE, stops) {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 512;
  const ctx = c.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, stops[0]);
  grad.addColorStop(0.26, stops[1]);
  grad.addColorStop(0.46, stops[2]);
  grad.addColorStop(0.58, stops[3]);
  grad.addColorStop(1.0, stops[3]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 32, 512);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createTrackSurfaceTexture(THREE, theme) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 256, 0);
  grad.addColorStop(0, theme.waterDeep);
  grad.addColorStop(0.22, theme.waterBase);
  grad.addColorStop(0.5, '#38BDF8');
  grad.addColorStop(0.78, theme.waterBase);
  grad.addColorStop(1, theme.waterDeep);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 512);

  // Flowing high-speed white stream lines & glints
  for (let i = 0; i < 95; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 512;
    const w = 2 + Math.random() * 5;
    const h = 28 + Math.random() * 90;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(255, 255, 255, 0.25)' : 'rgba(186, 238, 255, 0.16)';
    ctx.fillRect(x, y, w, h);
  }

  ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
  for (let i = 0; i < 40; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 512;
    ctx.beginPath();
    ctx.arc(x, y, 1.5 + Math.random() * 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 24);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBannerTexture(THREE, title, style = 'finish') {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 140;
  const ctx = c.getContext('2d');

  if (style === 'start') {
    ctx.fillStyle = '#E03131';
    ctx.fillRect(0, 0, 512, 140);
    ctx.strokeStyle = '#FFD43B';
    ctx.lineWidth = 14;
    ctx.strokeRect(7, 7, 498, 126);
    ctx.fillStyle = '#FFD43B';
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 8;
    ctx.font = '900 66px "Fredoka", "Nunito", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeText(title, 256, 74);
    ctx.fillText(title, 256, 74);
  } else {
    const sq = 35;
    for (let y = 0; y < 140; y += sq) {
      for (let x = 0; x < 512; x += sq) {
        ctx.fillStyle = ((x / sq + y / sq) % 2 === 0) ? '#FFFFFF' : '#0F172A';
        ctx.fillRect(x, y, sq, sq);
      }
    }
    ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
    ctx.fillRect(136, 26, 240, 88);
    ctx.strokeStyle = '#FFD43B';
    ctx.lineWidth = 7;
    ctx.strokeRect(136, 26, 240, 88);
    ctx.fillStyle = '#FFD43B';
    ctx.font = '900 52px "Fredoka", "Nunito", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, 256, 72);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRainbowTexture(THREE) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 16;
  const ctx = c.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 128, 0);
  grad.addColorStop(0.0, '#FF3B30');
  grad.addColorStop(0.2, '#FF9500');
  grad.addColorStop(0.4, '#FFCC00');
  grad.addColorStop(0.6, '#34C759');
  grad.addColorStop(0.8, '#007AFF');
  grad.addColorStop(1.0, '#AF52DE');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 16);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createNameplateSprite(THREE, nickname, bodyHex, laneNum) {
  const c = document.createElement('canvas');
  c.width = 340;
  c.height = 86;
  const ctx = c.getContext('2d');

  const draw = (isLeader, isTurbo) => {
    ctx.clearRect(0, 0, c.width, c.height);
    const padX = 16;
    const pillY = 14;
    const pillH = 58;
    const pillW = c.width - padX * 2;
    const r = 29;

    ctx.beginPath();
    ctx.moveTo(padX + r, pillY);
    ctx.lineTo(padX + pillW - r, pillY);
    ctx.quadraticCurveTo(padX + pillW, pillY, padX + pillW, pillY + r);
    ctx.lineTo(padX + pillW, pillY + pillH - r);
    ctx.quadraticCurveTo(padX + pillW, pillY + pillH, padX + pillW - r, pillY + pillH);
    ctx.lineTo(padX + r, pillY + pillH);
    ctx.quadraticCurveTo(padX, pillY + pillH, padX, pillY + pillH - r);
    ctx.lineTo(padX, pillY + r);
    ctx.quadraticCurveTo(padX, pillY, padX + r, pillY);
    ctx.closePath();

    ctx.fillStyle = isTurbo
      ? 'rgba(234, 88, 12, 0.92)'
      : isLeader
        ? 'rgba(15, 23, 42, 0.92)'
        : 'rgba(15, 23, 42, 0.78)';
    ctx.fill();
    ctx.lineWidth = isLeader || isTurbo ? 5 : 3;
    ctx.strokeStyle = isLeader || isTurbo ? '#FFD43B' : bodyHex;
    ctx.stroke();

    ctx.fillStyle = isLeader ? '#FFD43B' : '#FFFFFF';
    ctx.font = '800 30px "Nunito", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const prefix = isLeader ? '👑 ' : `#${laneNum} `;
    ctx.fillText(`${prefix}${nickname}`.slice(0, 17), c.width / 2, pillY + pillH / 2 + 1);
  };

  draw(false, false);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(3.8, 0.96, 1);
  sprite.renderOrder = 12;
  sprite.userData = {
    isLeader: false,
    isTurbo: false,
    update(isLeader, isTurbo) {
      if (this.isLeader === isLeader && this.isTurbo === isTurbo) return;
      this.isLeader = isLeader;
      this.isTurbo = isTurbo;
      draw(isLeader, isTurbo);
      tex.needsUpdate = true;
    },
  };
  return sprite;
}

function createNumberBadgeMesh(THREE, number) {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(32, 32, 28, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.fillStyle = '#0F172A';
  ctx.font = '900 34px "Fredoka", "Nunito", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(number), 32, 34);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(
    new THREE.CircleGeometry(0.32, 16),
    new THREE.MeshBasicMaterial({ map: tex })
  );
}

function buildDuckHat3D(THREE, hatType) {
  const group = new THREE.Group();
  const mat = (color, rough = 0.4, metal = 0.08) =>
    new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });

  switch (hatType) {
    case 'crown': {
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.32, 0.24, 12), mat('#FFD43B', 0.2, 0.6));
      band.position.y = 0.12;
      group.add(band);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.28, 6), mat('#FCC419', 0.2, 0.6));
        spike.position.set(Math.cos(a) * 0.26, 0.34, Math.sin(a) * 0.26);
        group.add(spike);
      }
      break;
    }
    case 'cap': {
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(0.44, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
        mat('#1971C2')
      );
      const brim = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.07, 0.56), mat('#1864AB'));
      brim.position.set(0, 0.03, -0.34);
      group.add(dome, brim);
      break;
    }
    case 'wizard': {
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.6, 0.06, 16), mat('#364FC7'));
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.96, 14), mat('#364FC7'));
      cone.position.y = 0.48;
      cone.rotation.x = 0.12;
      group.add(brim, cone);
      break;
    }
    case 'chef': {
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.32, 0.26, 14), mat('#FFFFFF', 0.6));
      band.position.y = 0.12;
      const puff = new THREE.Mesh(new THREE.SphereGeometry(0.42, 14, 12), mat('#FFFFFF', 0.7));
      puff.position.y = 0.42;
      group.add(band, puff);
      break;
    }
    case 'cowboy': {
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.62, 0.06, 18), mat('#8D5524'));
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 0.38, 14), mat('#7F4F24'));
      top.position.y = 0.2;
      group.add(brim, top);
      break;
    }
    case 'halo': {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.06, 10, 24), mat('#FFD43B', 0.18, 0.7));
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.36;
      group.add(ring);
      break;
    }
    case 'party': {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.8, 14), mat('#FF6B6B'));
      cone.position.y = 0.4;
      const pom = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 10), mat('#FFD43B'));
      pom.position.y = 0.82;
      group.add(cone, pom);
      break;
    }
    case 'pirate': {
      const hat = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.36, 0.56), mat('#212529'));
      hat.position.y = 0.18;
      group.add(hat);
      break;
    }
    case 'bow': {
      const l = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.32, 8), mat('#FF3366'));
      l.rotation.z = -Math.PI / 2;
      l.position.set(-0.18, 0.14, 0);
      const r = l.clone();
      r.rotation.z = Math.PI / 2;
      r.position.x = 0.18;
      const knot = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), mat('#FFF0F6'));
      knot.position.y = 0.14;
      group.add(l, r, knot);
      break;
    }
    case 'shades': {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.18, 0.18), mat('#111827', 0.12, 0.5));
      bar.position.set(0, -0.18, -0.4);
      group.add(bar);
      break;
    }
    case 'viking': {
      const helm = new THREE.Mesh(
        new THREE.SphereGeometry(0.44, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
        mat('#868E96', 0.35, 0.5)
      );
      const hornL = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.48, 8), mat('#FFF9DB'));
      hornL.position.set(-0.44, 0.26, 0);
      hornL.rotation.z = 0.65;
      const hornR = hornL.clone();
      hornR.position.x = 0.44;
      hornR.rotation.z = -0.65;
      group.add(helm, hornL, hornR);
      break;
    }
    case 'beanie': {
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(0.44, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
        mat('#087F5B', 0.8)
      );
      const pom = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 10), mat('#E6FCF5', 0.85));
      pom.position.y = 0.46;
      group.add(dome, pom);
      break;
    }
    case 'headphones': {
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.055, 8, 18, Math.PI), mat('#2B2D42'));
      band.position.y = -0.14;
      const cupL = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.12, 12), mat('#EF233C'));
      cupL.rotation.z = Math.PI / 2;
      cupL.position.set(-0.48, -0.18, 0);
      const cupR = cupL.clone();
      cupR.position.x = 0.48;
      group.add(band, cupL, cupR);
      break;
    }
    default:
      break;
  }
  return group;
}

/**
 * Builds an expressive glossy 3D rubber duck standing & sprinting on 2 legs facing -Z!
 */
function buildDuckMesh(THREE, racer, laneNumber, rainbowTex) {
  const style = getDuckStyle(racer.duckColor);
  const root = new THREE.Group();

  // Ground contact shadow stays glued to the track surface while the duck hops
  const shadowDisc = new THREE.Mesh(
    new THREE.CircleGeometry(0.95, 20),
    new THREE.MeshBasicMaterial({
      color: '#0B2545',
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
    })
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.set(0, 0.05, 0.05);
  root.add(shadowDisc);

  const rig = new THREE.Group();
  root.add(rig);

  const bodyMat = new THREE.MeshStandardMaterial({
    color: style.body,
    roughness: 0.22,
    metalness: 0.04,
  });
  const wingMat = new THREE.MeshStandardMaterial({
    color: style.wing,
    roughness: 0.28,
    metalness: 0.04,
  });
  const beakMat = new THREE.MeshStandardMaterial({
    color: style.beak,
    roughness: 0.28,
    metalness: 0.02,
  });
  const eyeMat = new THREE.MeshStandardMaterial({ color: '#0F172A', roughness: 0.08 });
  const gleamMat = new THREE.MeshBasicMaterial({ color: '#FFFFFF' });

  // Plump glossy body raised cleanly onto 2 running legs
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.9, 22, 16), bodyMat);
  body.scale.set(0.94, 0.82, 1.18);
  body.position.set(0, 1.12, 0.06);
  body.castShadow = true;
  body.receiveShadow = true;
  rig.add(body);

  // Cute upturned tail at +Z (back)
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.68, 12), bodyMat);
  tail.position.set(0, 1.44, 1.06);
  tail.rotation.x = 0.88;
  tail.castShadow = true;
  rig.add(tail);

  // Racing number bib cleanly visible on the duck's back
  const numBadge = createNumberBadgeMesh(THREE, laneNumber);
  numBadge.position.set(0, 1.62, 0.62);
  numBadge.rotation.x = -0.58;
  rig.add(numBadge);

  // Rounded head at -Z (front)
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.58, 20, 16), bodyMat);
  head.position.set(0, 1.84, -0.62);
  head.castShadow = true;
  rig.add(head);

  // Sculpted orange beak facing -Z
  const beak = new THREE.Mesh(new THREE.SphereGeometry(0.29, 14, 10), beakMat);
  beak.scale.set(1.0, 0.46, 1.55);
  beak.position.set(0, 1.74, -1.2);
  beak.castShadow = true;
  rig.add(beak);

  // Sparkling eyes
  for (const xSign of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), eyeMat);
    eye.position.set(xSign * 0.33, 1.98, -1.0);
    const gleam = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 8), gleamMat);
    gleam.position.set(xSign * 0.37, 2.02, -1.07);
    rig.add(eye, gleam);
  }

  // Left & Right articulated running/flapping wings
  const buildWing = (xSign) => {
    const pivot = new THREE.Group();
    pivot.position.set(xSign * 0.78, 1.22, 0.04);
    const wing = new THREE.Mesh(new THREE.SphereGeometry(0.52, 14, 12), wingMat);
    wing.scale.set(0.36, 0.56, 1.22);
    wing.position.set(xSign * 0.08, -0.05, 0.04);
    wing.castShadow = true;
    pivot.add(wing);
    return pivot;
  };
  const leftWingPivot = buildWing(-1);
  const rightWingPivot = buildWing(1);
  rig.add(leftWingPivot, rightWingPivot);

  // Left & Right articulated 2-legged running hips + ankles + flat webbed feet
  const buildRunningLeg = (xSign) => {
    const hipPivot = new THREE.Group();
    hipPivot.position.set(xSign * 0.34, 0.72, 0.06);

    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.085, 0.62, 10), beakMat);
    shin.position.set(0, -0.31, 0);
    shin.castShadow = true;
    hipPivot.add(shin);

    const anklePivot = new THREE.Group();
    anklePivot.position.set(0, -0.62, 0);

    const footPad = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.1, 0.66), beakMat);
    footPad.position.set(0, -0.02, -0.18);
    footPad.castShadow = true;
    anklePivot.add(footPad);

    const toeFlare = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.09, 3), beakMat);
    toeFlare.position.set(0, -0.02, -0.36);
    toeFlare.rotation.y = Math.PI;
    anklePivot.add(toeFlare);

    hipPivot.add(anklePivot);
    return { hipPivot, anklePivot };
  };
  const leftLeg = buildRunningLeg(-1);
  const rightLeg = buildRunningLeg(1);
  rig.add(leftLeg.hipPivot, rightLeg.hipPivot);

  // Hat / accessory on top of head
  const hat = buildDuckHat3D(THREE, style.hat);
  hat.position.set(0, 2.32, -0.62);
  rig.add(hat);

  // Glowing Rainbow FEVER trail ribbon behind the duck
  const rainbowMat = new THREE.MeshBasicMaterial({
    map: rainbowTex,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const rainbowTrail = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 5.2), rainbowMat);
  rainbowTrail.rotation.x = -Math.PI / 2;
  rainbowTrail.position.set(0, 0.28, 3.3);
  root.add(rainbowTrail);

  // Floating nameplate sprite
  const nameplate = createNameplateSprite(THREE, racer.nickname, style.body, laneNumber);
  nameplate.position.set(0, 3.55, -0.1);
  root.add(nameplate);

  return {
    root,
    rig,
    shadowDisc,
    leftWingPivot,
    rightWingPivot,
    leftFootPivot: leftLeg.hipPivot,
    rightFootPivot: rightLeg.hipPivot,
    leftAnklePivot: leftLeg.anklePivot,
    rightAnklePivot: rightLeg.anklePivot,
    rainbowTrail,
    rainbowMat,
    nameplate,
    splashCooldown: 0,
    bubbleCooldown: 0,
    starCooldown: 0,
  };
}

function buildStarGeometry(THREE, outerR = 0.38, innerR = 0.17) {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  return new THREE.ExtrudeGeometry(shape, { depth: 0.1, bevelEnabled: false });
}

/**
 * Cute 3D cheering green forest frog (for Forest River theme!).
 */
function buildFrog3D(THREE) {
  const g = new THREE.Group();
  const greenMat = new THREE.MeshStandardMaterial({ color: '#40C057', roughness: 0.55 });
  const bellyMat = new THREE.MeshStandardMaterial({ color: '#D8F5A2', roughness: 0.65 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.2 });
  const pupilMat = new THREE.MeshStandardMaterial({ color: '#0F172A', roughness: 0.1 });

  const body = new THREE.Mesh(new THREE.SphereGeometry(0.65, 14, 12), greenMat);
  body.scale.set(1.1, 0.82, 1.05);
  body.position.y = 0.52;
  body.castShadow = true;
  g.add(body);

  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.48, 12, 10), bellyMat);
  belly.position.set(0, 0.44, 0.25);
  g.add(belly);

  // Big cheerful cartoon frog eyes on top
  for (const s of [-1, 1]) {
    const bump = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 10), greenMat);
    bump.position.set(s * 0.34, 1.02, 0.22);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 10), whiteMat);
    eye.position.set(s * 0.34, 1.04, 0.34);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), pupilMat);
    pupil.position.set(s * 0.34, 1.04, 0.47);
    g.add(bump, eye, pupil);

    // Little cheering arms raised up
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.35, 4, 6), greenMat);
    arm.position.set(s * 0.62, 0.72, 0.15);
    arm.rotation.z = s * -0.55;
    g.add(arm);
  }
  return g;
}

/**
 * Soaring 3D Seagull (for Tropical Beach theme!).
 */
function buildSeagull3D(THREE) {
  const g = new THREE.Group();
  const whiteMat = new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.5 });
  const tipMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.5 });
  const beakMat = new THREE.MeshStandardMaterial({ color: '#FF922B', roughness: 0.4 });

  const body = new THREE.Mesh(new THREE.ConeGeometry(0.24, 1.2, 8), whiteMat);
  body.rotation.x = Math.PI / 2;
  g.add(body);

  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.35, 6), beakMat);
  beak.rotation.x = -Math.PI / 2;
  beak.position.z = -0.7;
  g.add(beak);

  const wingL = new THREE.Group();
  const wMeshL = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.06, 0.42), whiteMat);
  wMeshL.position.x = -0.7;
  const tipL = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.06, 0.35), tipMat);
  tipL.position.x = -1.45;
  wingL.add(wMeshL, tipL);

  const wingR = new THREE.Group();
  const wMeshR = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.06, 0.42), whiteMat);
  wMeshR.position.x = 0.7;
  const tipR = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.06, 0.35), tipMat);
  tipR.position.x = 1.45;
  wingR.add(wMeshR, tipR);

  g.add(wingL, wingR);
  g.userData = { wingL, wingR };
  return g;
}

export class Race3DRenderer {
  constructor(container) {
    this.container = container;
    this.THREE = null;
    this.renderer = null;
    this.scene = null;
    this.camera = null;

    this.themeId = 'tropical';
    this.width = 960;
    this.height = 520;
    this._sized = false;
    this.ready = false;
    this.failed = false;

    this.waveTime = 0;
    this.waterTex = null;
    this.rainbowTex = null;

    this.envGroup = null;
    this.chuteGroup = null;
    this.duckGroup = null;
    this.confettiGroup = null;

    // Animated world signature collections
    this.clouds = [];
    this.swayProps = [];
    this.frogs = [];
    this.butterflies = [];
    this.seagulls = [];
    this.sandstormParticles = [];
    this.dustDevils = [];
    this.tumbleweeds = [];

    this.duckMeshes = new Map();
    this.lastLaneCount = 0;
    this.chuteWidth = 10;

    // Pooled VFX particles: droplets, glossy bubbles, wake rings, and Fever 3D stars
    this.droplets = [];
    this.dropletIdx = 0;
    this.bubbles = [];
    this.bubbleIdx = 0;
    this.wakes = [];
    this.wakeIdx = 0;
    this.stars = [];
    this.starIdx = 0;

    this.confettiActive = false;
    this.confetti = [];

    // Dynamic chase camera state
    this.camZ = START_Z + 14;
    this.camX = chuteCenterX(START_Z);
    this.camFov = 48;
  }

  setTheme(themeId) {
    if (!TRACK_THEMES[themeId] || this.themeId === themeId) return;
    this.themeId = themeId;
    if (this.ready) {
      this._rebuildWorld();
      this._buildChute(Math.max(1, this.lastLaneCount));
    }
  }

  getTheme() {
    return this.themeId;
  }

  async init() {
    if (this.ready) return true;
    try {
      const THREE = await loadThree();
      this.THREE = THREE;

      const renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
      });
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.domElement.className = 'race-3d-canvas';

      this.renderer = renderer;
      this.scene = new THREE.Scene();
      this.camera = new THREE.PerspectiveCamera(48, 16 / 9, 0.5, 450);

      this.rainbowTex = createRainbowTexture(THREE);

      this.envGroup = new THREE.Group();
      this.chuteGroup = new THREE.Group();
      this.duckGroup = new THREE.Group();
      this.confettiGroup = new THREE.Group();
      this.scene.add(this.envGroup, this.chuteGroup, this.duckGroup, this.confettiGroup);

      this._rebuildWorld();
      this._buildChute(1);
      this._buildParticlePools();

      this.container.prepend(renderer.domElement);
      this.ready = true;
      this.resize(1);
      return true;
    } catch (err) {
      console.warn('Three.js 3D renderer unavailable, falling back to 2D Canvas:', err);
      this.failed = true;
      return false;
    }
  }

  _clearGroup(group) {
    while (group.children.length > 0) {
      group.remove(group.children[0]);
    }
  }

  _rebuildWorld() {
    const THREE = this.THREE;
    const theme = TRACK_THEMES[this.themeId] || TRACK_THEMES.tropical;

    this._clearGroup(this.envGroup);
    this.clouds = [];
    this.swayProps = [];
    this.frogs = [];
    this.butterflies = [];
    this.seagulls = [];
    this.sandstormParticles = [];
    this.dustDevils = [];
    this.tumbleweeds = [];

    // Linear atmospheric fog naturally veils the distant Finish Arch until ducks get within ~80% of the race!
    this.scene.fog = new THREE.Fog(theme.fogColor, theme.fogNear, theme.fogFar);

    // 1. Sky Dome
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(320, 24, 16),
      new THREE.MeshBasicMaterial({
        map: createSkyTexture(THREE, theme.skyStops),
        side: THREE.BackSide,
        fog: false,
      })
    );
    this.envGroup.add(sky);

    // Warm sun disc ahead on the horizon
    const sun = new THREE.Mesh(
      new THREE.SphereGeometry(16, 18, 18),
      new THREE.MeshBasicMaterial({ color: '#FFF7CC', fog: false })
    );
    sun.position.set(28, 46, -240);
    this.envGroup.add(sun);

    // 2. Lighting
    const hemi = new THREE.HemisphereLight(theme.hemiSky, theme.hemiGround, 1.0);
    this.envGroup.add(hemi);

    const sunLight = new THREE.DirectionalLight(theme.sunColor, 1.55);
    sunLight.position.set(45, 78, 55);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.width = 2048;
    sunLight.shadow.mapSize.height = 2048;
    sunLight.shadow.camera.near = 10;
    sunLight.shadow.camera.far = 360;
    sunLight.shadow.camera.left = -160;
    sunLight.shadow.camera.right = 160;
    sunLight.shadow.camera.top = 180;
    sunLight.shadow.camera.bottom = -180;
    sunLight.shadow.bias = -0.0005;
    this.envGroup.add(sunLight);

    const fill = new THREE.DirectionalLight(0x93c5fd, 0.42);
    fill.position.set(-45, 28, -40);
    this.envGroup.add(fill);

    // 3. Soft Drifting Clouds
    const cloudMat = new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.96, fog: false });
    for (let i = 0; i < 18; i++) {
      const cloud = new THREE.Group();
      for (let p = 0; p < 3 + (i % 3); p++) {
        const s = new THREE.Mesh(new THREE.SphereGeometry(3.2 + (p % 2) * 1.6, 10, 10), cloudMat);
        s.position.set((p - 1.5) * 3.1, (p % 2) * 1.0, (Math.random() - 0.5) * 1.6);
        s.scale.y = 0.56;
        cloud.add(s);
      }
      cloud.position.set(-140 + i * 22, 42 + (i % 4) * 7, -190 + (i % 7) * 55);
      cloud.userData = { speed: 0.9 + (i % 3) * 0.35 };
      this.envGroup.add(cloud);
      this.clouds.push(cloud);
    }

    // 4. Vast Ground Plane covering the full 320-unit race course
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(520, 560),
      new THREE.MeshStandardMaterial({ color: theme.groundColor, roughness: 0.94 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.1;
    ground.receiveShadow = true;
    this.envGroup.add(ground);

    // 5. Theme-Specific Living Worlds & Signature Wildlife/Weather!
    if (this.themeId === 'tropical') {
      this._populateTropicalBeach();
    } else if (this.themeId === 'lily') {
      this._populateLilyRiver();
    } else {
      this._populateSunsetDesert();
    }
  }

  _populateTropicalBeach() {
    const THREE = this.THREE;
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#B07D4F', roughness: 0.9 });
    const frondMat = new THREE.MeshStandardMaterial({ color: '#4CAF50', roughness: 0.7 });
    const frondLight = new THREE.MeshStandardMaterial({ color: '#74C655', roughness: 0.7 });

    // Curved swaying 3D Palm Trees along the full 320-unit beachfront
    for (let z = START_Z + 6; z >= FINISH_Z - 34; z -= 18) {
      for (const side of [-1, 1]) {
        const cx = chuteCenterX(z);
        const px = cx + side * (16 + Math.abs(Math.sin(z * 0.25)) * 14);
        const palm = new THREE.Group();

        for (let seg = 0; seg < 6; seg++) {
          const piece = new THREE.Mesh(
            new THREE.CylinderGeometry(0.32 - seg * 0.025, 0.38 - seg * 0.025, 1.5, 7),
            trunkMat
          );
          piece.position.set(side * -seg * 0.22, 0.7 + seg * 1.35, 0);
          piece.rotation.z = side * seg * 0.055;
          piece.castShadow = true;
          palm.add(piece);
        }

        const crown = new THREE.Group();
        crown.position.set(side * -1.2, 8.4, 0);
        for (let f = 0; f < 7; f++) {
          const ang = (f / 7) * Math.PI * 2;
          const frond = new THREE.Mesh(
            new THREE.BoxGeometry(0.95, 0.12, 4.4),
            f % 2 === 0 ? frondMat : frondLight
          );
          frond.position.set(Math.sin(ang) * 2.0, -0.25, Math.cos(ang) * 2.0);
          frond.rotation.y = ang;
          frond.rotation.x = 0.35;
          frond.castShadow = true;
          crown.add(frond);
        }
        palm.add(crown);
        palm.position.set(px, 0, z + side * 5);
        palm.scale.setScalar(0.88 + Math.abs(Math.cos(z)) * 0.35);
        palm.userData = { phase: z * 0.3 };
        this.envGroup.add(palm);
        this.swayProps.push(palm);
      }
    }

    // Colorful Beach Umbrellas, Striped Beach Balls, Sandcastles & Starfish
    const ballPalette = ['#FF595E', '#FFCA3A', '#8AC926', '#1982C4'];
    const umbrellaColors = ['#FF595E', '#1982C4', '#FFCA3A', '#F72585'];
    const sandCastleMat = new THREE.MeshStandardMaterial({ color: '#E9D2A2', roughness: 0.95 });
    const starMat = new THREE.MeshStandardMaterial({ color: '#FF7A2F', roughness: 0.6 });
    const poleMat = new THREE.MeshStandardMaterial({ color: '#F1F5F9', roughness: 0.4 });
    const starGeo = buildStarGeometry(THREE, 0.9, 0.38);

    const ballCanvas = document.createElement('canvas');
    ballCanvas.width = 128;
    ballCanvas.height = 64;
    const bCtx = ballCanvas.getContext('2d');
    for (let s = 0; s < 4; s++) {
      bCtx.fillStyle = ballPalette[s];
      bCtx.fillRect(s * 32, 0, 32, 64);
    }
    const ballTex = new THREE.CanvasTexture(ballCanvas);
    ballTex.colorSpace = THREE.SRGBColorSpace;
    const ballMat = new THREE.MeshStandardMaterial({ map: ballTex, roughness: 0.25 });

    let propIdx = 0;
    for (let z = START_Z - 6; z >= FINISH_Z - 12; z -= 24) {
      const cx = chuteCenterX(z);
      const side = propIdx % 2 === 0 ? -1 : 1;

      // Striped Beach Ball
      const r = 1.85 + (propIdx % 2) * 0.45;
      const ball = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), ballMat);
      ball.position.set(cx + side * 14.5, r - 0.1, z);
      ball.rotation.set(0.4, propIdx, 0.3);
      ball.castShadow = true;
      this.envGroup.add(ball);

      // Beach Umbrella on opposite side
      const umb = new THREE.Group();
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 4.4, 8), poleMat);
      pole.position.y = 2.2;
      const canopy = new THREE.Mesh(
        new THREE.ConeGeometry(2.8, 1.15, 10),
        new THREE.MeshStandardMaterial({ color: umbrellaColors[propIdx % umbrellaColors.length], roughness: 0.6 })
      );
      canopy.position.y = 4.3;
      canopy.castShadow = true;
      umb.add(pole, canopy);
      umb.position.set(cx - side * 15.5, 0, z - 8);
      umb.rotation.z = side * 0.14;
      this.envGroup.add(umb);

      // Sandcastle
      const castle = new THREE.Group();
      const base = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.4, 2.3), sandCastleMat);
      base.position.y = 0.7;
      castle.add(base);
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.45, 2.1, 8), sandCastleMat);
          tower.position.set(sx * 0.95, 1.05, sz * 0.95);
          castle.add(tower);
        }
      }
      castle.position.set(cx + side * 12.8, 0, z - 12);
      this.envGroup.add(castle);

      // Orange Starfish
      const star = new THREE.Mesh(starGeo, starMat);
      star.rotation.x = -Math.PI / 2;
      star.position.set(cx - side * 12.5, 0.06, z + 5);
      this.envGroup.add(star);

      propIdx++;
    }

    // Soaring 3D Seagulls circling gracefully overhead!
    for (let i = 0; i < 10; i++) {
      const gull = buildSeagull3D(THREE);
      gull.userData.orbitCenterZ = START_Z - i * 32;
      gull.userData.orbitR = 14 + (i % 3) * 6;
      gull.userData.angle = i * 1.1;
      gull.userData.speed = 0.55 + (i % 3) * 0.18;
      gull.userData.height = 12 + (i % 4) * 3.5;
      this.envGroup.add(gull);
      this.seagulls.push(gull);
    }
  }

  _populateLilyRiver() {
    const THREE = this.THREE;
    const hillColors = ['#52B788', '#40916C', '#2D6A4F'];
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#7F5539', roughness: 0.9 });
    const padMat = new THREE.MeshStandardMaterial({ color: '#2F9E44', roughness: 0.65 });
    const petalMat = new THREE.MeshStandardMaterial({ color: '#FFAFCC', roughness: 0.45 });
    const centerMat = new THREE.MeshStandardMaterial({ color: '#FFD43B', roughness: 0.4 });
    const flowerColors = ['#FF6B9E', '#FFD43B', '#A78BFA', '#FFFFFF'];

    // Lush Forest Trees, Lily Pads + Lotus Blooms, Wildflowers, and Animated Cheering Frogs!
    let idx = 0;
    for (let z = START_Z + 8; z >= FINISH_Z - 32; z -= 14) {
      for (const side of [-1, 1]) {
        const cx = chuteCenterX(z);

        // Forest tree (mix of pine & rounded broadleaf)
        const tree = new THREE.Group();
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.48, 3.0, 8), trunkMat);
        trunk.position.y = 1.5;
        trunk.castShadow = true;
        tree.add(trunk);

        if (idx % 2 === 0) {
          const c1 = new THREE.Mesh(
            new THREE.ConeGeometry(2.5, 4.4, 8),
            new THREE.MeshStandardMaterial({ color: hillColors[2], roughness: 0.85 })
          );
          c1.position.y = 4.2;
          c1.castShadow = true;
          const c2 = new THREE.Mesh(
            new THREE.ConeGeometry(1.9, 3.6, 8),
            new THREE.MeshStandardMaterial({ color: hillColors[1], roughness: 0.85 })
          );
          c2.position.y = 6.2;
          c2.castShadow = true;
          tree.add(c1, c2);
        } else {
          const crown = new THREE.Mesh(
            new THREE.DodecahedronGeometry(2.6, 1),
            new THREE.MeshStandardMaterial({ color: hillColors[idx % 3], roughness: 0.85 })
          );
          crown.position.y = 4.5;
          crown.castShadow = true;
          tree.add(crown);
        }

        tree.position.set(cx + side * (17.5 + Math.abs(Math.sin(z * 0.3)) * 12), 0, z);
        tree.userData = { phase: z * 0.4 };
        this.envGroup.add(tree);
        this.swayProps.push(tree);

        // Lily Pad + Pink Lotus Flower right beside the track!
        const lily = new THREE.Group();
        const pad = new THREE.Mesh(
          new THREE.CylinderGeometry(1.25, 1.25, 0.1, 14, 1, false, 0.3, Math.PI * 1.85),
          padMat
        );
        lily.add(pad);
        for (let p = 0; p < 6; p++) {
          const a = (p / 6) * Math.PI * 2;
          const petal = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.55, 6), petalMat);
          petal.position.set(Math.cos(a) * 0.25, 0.22, Math.sin(a) * 0.25);
          petal.rotation.z = -Math.cos(a) * 0.5;
          petal.rotation.x = Math.sin(a) * 0.5;
          lily.add(petal);
        }
        const stamen = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), centerMat);
        stamen.position.y = 0.24;
        lily.add(stamen);
        const lilyX = cx + side * (12.2 + (idx % 3) * 1.6);
        const lilyZ = z + side * 4;
        lily.position.set(lilyX, 0.08, lilyZ);
        this.envGroup.add(lily);

        // Signature Forest Creature: Animated Hopping 3D Green Frogs cheering on the banks!
        if (idx % 2 === 0) {
          const frog = buildFrog3D(THREE);
          const fx = cx + side * (11.5 + (idx % 3) * 1.2);
          const fz = z - side * 3;
          frog.position.set(fx, 0, fz);
          frog.rotation.y = side === -1 ? Math.PI / 2 : -Math.PI / 2; // Face the ducks!
          frog.userData = { baseY: 0, phase: idx * 1.35, hopSpeed: 3.4 + (idx % 3) * 0.7 };
          this.envGroup.add(frog);
          this.frogs.push(frog);
        }

        // Colorful Forest Wildflower Cluster
        const fl = new THREE.Mesh(
          new THREE.SphereGeometry(0.32, 7, 7),
          new THREE.MeshStandardMaterial({ color: flowerColors[idx % flowerColors.length], roughness: 0.6 })
        );
        fl.position.set(cx + side * (13.8 + (idx % 4)), 0.28, z + 6);
        this.envGroup.add(fl);
        idx++;
      }
    }

    // Fluttering Forest Butterflies drifting playfully above the river!
    const bColors = ['#FFD43B', '#FF85A1', '#60A5FA', '#FDE047'];
    for (let i = 0; i < 18; i++) {
      const bf = new THREE.Group();
      const bMat = new THREE.MeshBasicMaterial({
        color: bColors[i % bColors.length],
        side: THREE.DoubleSide,
      });
      const wL = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 0.35), bMat);
      wL.position.x = -0.22;
      const wR = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 0.35), bMat);
      wR.position.x = 0.22;
      bf.add(wL, wR);
      bf.userData = {
        wL,
        wR,
        baseX: (i % 2 === 0 ? -1 : 1) * (8 + (i % 5) * 2.5),
        baseZ: START_Z - i * 18,
        baseY: 2.5 + (i % 4) * 1.1,
        phase: i * 1.7,
      };
      this.envGroup.add(bf);
      this.butterflies.push(bf);
    }
  }

  _populateSunsetDesert() {
    const THREE = this.THREE;
    const cactusMat = new THREE.MeshStandardMaterial({ color: '#3F8F4F', roughness: 0.8 });
    const cactusLight = new THREE.MeshStandardMaterial({ color: '#52A85E', roughness: 0.82 });
    const rockMat = new THREE.MeshStandardMaterial({ color: '#C29B6B', roughness: 0.95 });
    const duneMat = new THREE.MeshStandardMaterial({ color: '#E9BC66', roughness: 0.95 });

    // Rolling Desert Sand Dunes along both flanks
    for (let z = START_Z; z >= FINISH_Z - 40; z -= 36) {
      for (const side of [-1, 1]) {
        const dune = new THREE.Mesh(new THREE.SphereGeometry(18, 16, 10), duneMat);
        dune.scale.set(1.8, 0.32, 1.5);
        dune.position.set(chuteCenterX(z) + side * 42, -1.2, z);
        this.envGroup.add(dune);
      }
    }

    // Tall Saguaro Cacti, Prickly Pear Cacti, & Desert Rocks across the entire 320-unit desert!
    let cIdx = 0;
    for (let z = START_Z + 8; z >= FINISH_Z - 36; z -= 15) {
      for (const side of [-1, 1]) {
        const cx = chuteCenterX(z);
        const cactus = new THREE.Group();

        if (cIdx % 3 !== 2) {
          // Iconic Saguaro Cactus
          const stem = new THREE.Mesh(new THREE.CapsuleGeometry(0.55, 4.4, 6, 10), cactusMat);
          stem.position.y = 2.7;
          stem.castShadow = true;
          cactus.add(stem);

          const armL = new THREE.Mesh(new THREE.CapsuleGeometry(0.36, 1.7, 5, 8), cactusMat);
          armL.position.set(-0.98, 2.8, 0);
          armL.rotation.z = 0.45;
          const armR = new THREE.Mesh(new THREE.CapsuleGeometry(0.36, 1.5, 5, 8), cactusMat);
          armR.position.set(0.98, 3.3, 0);
          armR.rotation.z = -0.45;
          cactus.add(armL, armR);
        } else {
          // Prickly Pear Cactus Cluster
          for (let p = 0; p < 3; p++) {
            const pad = new THREE.Mesh(new THREE.SphereGeometry(0.8, 10, 10), cactusLight);
            pad.scale.set(1.1, 1.25, 0.35);
            pad.position.set((p - 1) * 0.85, 0.9 + (p === 1 ? 0.85 : 0), 0);
            pad.rotation.z = (p - 1) * -0.35;
            pad.castShadow = true;
            cactus.add(pad);
          }
        }

        cactus.position.set(cx + side * (15 + Math.abs(Math.sin(z * 0.45)) * 14), 0, z);
        cactus.rotation.y = z * 0.7;
        cactus.scale.setScalar(0.85 + Math.abs(Math.cos(z)) * 0.45);
        this.envGroup.add(cactus);

        // Desert rock formation
        const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.95, 0), rockMat);
        rock.scale.set(1.5, 0.58, 1.2);
        rock.position.set(cx + side * (11.5 + (cIdx % 4) * 1.4), 0.25, z + 5);
        this.envGroup.add(rock);
        cIdx++;
      }
    }

    // Signature Desert Weather: 3D Spinning Dust Devils (Whirlwinds) + Rolling Tumbleweeds + Sandstorm Particles!
    const devilMat = new THREE.MeshBasicMaterial({
      color: '#E6B566',
      transparent: true,
      opacity: 0.32,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    for (let i = 0; i < 8; i++) {
      const devil = new THREE.Group();
      for (let ring = 0; ring < 5; ring++) {
        const rad = 0.7 + ring * 0.55;
        const torus = new THREE.Mesh(new THREE.TorusGeometry(rad, 0.16 + ring * 0.04, 6, 14), devilMat);
        torus.rotation.x = Math.PI / 2;
        torus.position.y = 0.6 + ring * 1.65;
        devil.add(torus);
      }
      const side = i % 2 === 0 ? -1 : 1;
      const dz = START_Z - i * 42;
      devil.position.set(chuteCenterX(dz) + side * (18 + (i % 3) * 5), 0, dz);
      devil.userData = { baseX: devil.position.x, baseZ: dz, phase: i * 1.4 };
      this.envGroup.add(devil);
      this.dustDevils.push(devil);
    }

    // Rolling 3D Tumbleweeds blowing across the dunes
    const weedMat = new THREE.MeshStandardMaterial({
      color: '#9C6B30',
      roughness: 0.95,
      wireframe: true,
    });
    for (let i = 0; i < 12; i++) {
      const weed = new THREE.Mesh(new THREE.IcosahedronGeometry(0.85 + (i % 2) * 0.35, 1), weedMat);
      weed.userData = {
        x: -36 + Math.random() * 72,
        z: START_Z - i * 28,
        vx: 7 + Math.random() * 5,
        phase: i * 1.3,
      };
      weed.position.set(weed.userData.x, 0.85, weed.userData.z);
      this.envGroup.add(weed);
      this.tumbleweeds.push(weed);
    }

    // Swirling Sandstorm Wind Particles (kept around the active camera so sandstorm is always alive!)
    const sandGeo = new THREE.PlaneGeometry(0.55, 0.12);
    const sandMat = new THREE.MeshBasicMaterial({
      color: '#FDE6B1',
      transparent: true,
      opacity: 0.58,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    for (let i = 0; i < 140; i++) {
      const p = new THREE.Mesh(sandGeo, sandMat);
      p.userData = {
        ox: (Math.random() - 0.5) * 48,
        oy: 0.5 + Math.random() * 14,
        oz: -Math.random() * 54,
        speedX: 16 + Math.random() * 14,
        speedZ: 6 + Math.random() * 6,
      };
      this.envGroup.add(p);
      this.sandstormParticles.push(p);
    }
  }

  /**
   * Builds the 320-unit curved + undulating track, glossy rails, wooden pilings,
   * Start Banner, and permanent grounded Checkered FINISH Arch at FINISH_Z!
   */
  _buildChute(playerCount) {
    const THREE = this.THREE;
    const theme = TRACK_THEMES[this.themeId] || TRACK_THEMES.tropical;
    this._clearGroup(this.chuteGroup);

    const count = Math.max(1, playerCount);
    this.lastLaneCount = count;
    this.chuteWidth = Math.min(25, Math.max(8.8, count * 2.05));
    const halfW = this.chuteWidth / 2;

    // 1. Curved & Undulating Track Strip spanning full 320 units + run-off
    const zStart = START_Z + 12;
    const zEnd = FINISH_Z - 42;
    const segsZ = 220;
    const positions = [];
    const uvs = [];
    const indices = [];

    for (let i = 0; i <= segsZ; i++) {
      const frac = i / segsZ;
      const z = zStart + (zEnd - zStart) * frac;
      const cx = chuteCenterX(z);
      const y = chuteSurfaceY(z);
      positions.push(cx - halfW, y, z);
      positions.push(cx + halfW, y, z);
      uvs.push(0, frac);
      uvs.push(1, frac);
      if (i < segsZ) {
        const a = i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        indices.push(a, c, b, b, c, d);
      }
    }

    const waterGeo = new THREE.BufferGeometry();
    waterGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    waterGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    waterGeo.setIndex(indices);
    waterGeo.computeVertexNormals();

    this.waterTex = createTrackSurfaceTexture(THREE, theme);
    const waterMat = new THREE.MeshStandardMaterial({
      map: this.waterTex,
      roughness: 0.16,
      metalness: 0.14,
    });
    const waterMesh = new THREE.Mesh(waterGeo, waterMat);
    waterMesh.receiveShadow = true;
    this.chuteGroup.add(waterMesh);

    // 2. Glossy Raised Side Rails
    const railMat = new THREE.MeshStandardMaterial({
      color: theme.railColor,
      roughness: 0.25,
      metalness: 0.05,
    });
    for (const side of [-1, 1]) {
      const pts = [];
      for (let i = 0; i <= 90; i++) {
        const z = zStart + ((zEnd - zStart) * i) / 90;
        pts.push(new THREE.Vector3(chuteCenterX(z) + side * (halfW + 0.35), chuteSurfaceY(z) + 0.32, z));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 160, 0.45, 8, false), railMat);
      tube.castShadow = true;
      tube.receiveShadow = true;
      this.chuteGroup.add(tube);
    }

    // 3. Wooden Support Pilings along both edges
    const postMat = new THREE.MeshStandardMaterial({ color: '#8D5524', roughness: 0.88 });
    const postTopMat = new THREE.MeshStandardMaterial({ color: '#DDB892', roughness: 0.82 });
    for (let z = START_Z + 4; z >= FINISH_Z - 20; z -= 18) {
      const cx = chuteCenterX(z);
      const y = chuteSurfaceY(z);
      for (const side of [-1, 1]) {
        const postH = y + 1.4;
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.52, postH, 8), postMat);
        post.position.set(cx + side * (halfW + 1.15), postH / 2 - 0.1, z);
        post.castShadow = true;
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.47, 0.47, 0.14, 8), postTopMat);
        cap.position.set(cx + side * (halfW + 1.15), postH - 0.05, z);
        this.chuteGroup.add(post, cap);
      }
    }

    // 4. Subtle Lane Guide Lines when multiple players join
    if (count > 1) {
      const laneLineMat = new THREE.MeshBasicMaterial({
        color: '#E0F7FF',
        transparent: true,
        opacity: 0.34,
      });
      const laneW = this.chuteWidth / count;
      for (let l = 1; l < count; l++) {
        const offsetX = -halfW + l * laneW;
        const pts = [];
        for (let i = 0; i <= 70; i++) {
          const z = START_Z + ((FINISH_Z - START_Z) * i) / 70;
          pts.push(new THREE.Vector3(chuteCenterX(z) + offsetX, chuteSurfaceY(z) + 0.05, z));
        }
        const curve = new THREE.CatmullRomCurve3(pts);
        const guide = new THREE.Mesh(new THREE.TubeGeometry(curve, 110, 0.05, 5, false), laneLineMat);
        this.chuteGroup.add(guide);
      }
    }

    // 5. Start Gate Festive "DUCK RACE" Banner
    const startX = chuteCenterX(START_Z);
    const startY = chuteSurfaceY(START_Z);
    const archSpan = this.chuteWidth + 2.4;
    const startBanner = new THREE.Mesh(
      new THREE.BoxGeometry(archSpan, 2.2, 0.35),
      new THREE.MeshStandardMaterial({ map: createBannerTexture(THREE, 'DUCK RACE', 'start'), roughness: 0.4 })
    );
    startBanner.position.set(startX, startY + 5.8, START_Z - 2);
    for (const side of [-1, 1]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 7.2, 10), postMat);
      pole.position.set(startX + side * (archSpan / 2), startY + 3.4, START_Z - 2);
      pole.castShadow = true;
      this.chuteGroup.add(pole);
    }
    this.chuteGroup.add(startBanner);

    // 6. Permanent Grounded Grand Checkered FINISH Arch at FINISH_Z!
    // Naturally hidden in horizon fog until ~80% of the race, then smoothly approaches as ducks run toward it!
    const finX = chuteCenterX(FINISH_Z);
    const finY = chuteSurfaceY(FINISH_Z);
    const pillarMat = new THREE.MeshStandardMaterial({ color: '#0F172A', roughness: 0.3 });
    const goldMat = new THREE.MeshStandardMaterial({ color: '#FFD43B', roughness: 0.2, metalness: 0.5 });

    const finishGroup = new THREE.Group();
    finishGroup.position.set(finX, finY, FINISH_Z);

    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.56, 9.6, 12), pillarMat);
      pillar.position.set(side * (archSpan / 2), 4.5, 0);
      pillar.castShadow = true;
      const topOrb = new THREE.Mesh(new THREE.SphereGeometry(0.75, 12, 12), goldMat);
      topOrb.position.set(side * (archSpan / 2), 9.5, 0);
      finishGroup.add(pillar, topOrb);
    }

    const finBanner = new THREE.Mesh(
      new THREE.BoxGeometry(archSpan + 0.8, 2.8, 0.6),
      new THREE.MeshStandardMaterial({ map: createBannerTexture(THREE, 'FINISH', 'finish'), roughness: 0.35 })
    );
    finBanner.position.set(0, 7.8, 0);
    finBanner.castShadow = true;
    finishGroup.add(finBanner);

    const finStrip = new THREE.Mesh(
      new THREE.PlaneGeometry(this.chuteWidth, 2.0),
      new THREE.MeshBasicMaterial({ map: createBannerTexture(THREE, 'FINISH', 'finish') })
    );
    finStrip.rotation.x = -Math.PI / 2;
    finStrip.position.set(0, 0.08, 0);
    finishGroup.add(finStrip);

    this.chuteGroup.add(finishGroup);
  }

  _buildParticlePools() {
    const THREE = this.THREE;

    const dropGeo = new THREE.SphereGeometry(0.16, 6, 6);
    const dropMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      emissive: '#BAE6FD',
      emissiveIntensity: 0.25,
      roughness: 0.15,
      transparent: true,
      opacity: 0.88,
    });
    for (let i = 0; i < 240; i++) {
      const mesh = new THREE.Mesh(dropGeo, dropMat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.droplets.push({ mesh, active: false, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.45 });
    }

    const bubGeo = new THREE.SphereGeometry(0.24, 8, 8);
    const bubMat = new THREE.MeshStandardMaterial({
      color: '#E0F7FF',
      roughness: 0.12,
      transparent: true,
      opacity: 0.65,
    });
    for (let i = 0; i < 140; i++) {
      const mesh = new THREE.Mesh(bubGeo, bubMat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.bubbles.push({ mesh, active: false, vx: 0, vz: 0, life: 0, maxLife: 0.6, baseScale: 1 });
    }

    const wakeGeo = new THREE.RingGeometry(0.32, 0.65, 14);
    wakeGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 90; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: '#FFFFFF',
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(wakeGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.wakes.push({ mesh, mat, active: false, life: 0, maxLife: 0.65, baseScale: 1 });
    }

    const starGeo = buildStarGeometry(THREE, 0.42, 0.18);
    const starColors = ['#FFD43B', '#FF595E', '#8AC926', '#38BDF8', '#C084FC', '#FF922B'];
    for (let i = 0; i < 90; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: starColors[i % starColors.length],
        emissive: starColors[i % starColors.length],
        emissiveIntensity: 0.35,
        roughness: 0.2,
      });
      const mesh = new THREE.Mesh(starGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.stars.push({ mesh, active: false, vx: 0, vy: 0, vz: 0, spin: 0, life: 0, maxLife: 0.85 });
    }
  }

  _spawnSplash(x, y, z, intensity) {
    const count = Math.min(7, Math.max(2, Math.round(2 + intensity * 4)));
    for (let i = 0; i < count; i++) {
      const p = this.droplets[this.dropletIdx];
      this.dropletIdx = (this.dropletIdx + 1) % this.droplets.length;
      p.active = true;
      p.life = 0;
      p.maxLife = 0.28 + Math.random() * 0.28;
      p.mesh.visible = true;
      p.mesh.position.set(
        x + (Math.random() - 0.5) * 0.9,
        y + 0.18,
        z + 0.55 + Math.random() * 0.4
      );
      p.mesh.scale.setScalar(0.6 + Math.random() * 0.8 * (0.5 + intensity * 0.6));
      p.vx = (Math.random() - 0.5) * 3.4;
      p.vy = 2.4 + Math.random() * 3.8 * intensity;
      p.vz = 2.2 + Math.random() * 3.8 * intensity;
    }
  }

  _spawnBubble(x, y, z, speedRatio) {
    const b = this.bubbles[this.bubbleIdx];
    this.bubbleIdx = (this.bubbleIdx + 1) % this.bubbles.length;
    b.active = true;
    b.life = 0;
    b.maxLife = 0.42 + Math.random() * 0.3;
    b.baseScale = 0.5 + Math.random() * 0.75 * (0.6 + speedRatio * 0.5);
    b.mesh.visible = true;
    b.mesh.position.set(x + (Math.random() - 0.5) * 0.95, y + 0.12, z + 0.75);
    b.mesh.scale.setScalar(b.baseScale);
    b.vx = (Math.random() - 0.5) * 1.2;
    b.vz = 2.4 + speedRatio * 4.0;
  }

  _spawnWake(x, y, z, speedRatio) {
    const w = this.wakes[this.wakeIdx];
    this.wakeIdx = (this.wakeIdx + 1) % this.wakes.length;
    w.active = true;
    w.life = 0;
    w.maxLife = 0.55 + speedRatio * 0.3;
    w.baseScale = 0.6 + speedRatio * 0.45;
    w.mesh.visible = true;
    w.mesh.position.set(x, y + 0.08, z + 0.65);
    w.mesh.scale.setScalar(w.baseScale);
    w.mat.opacity = 0.5 + speedRatio * 0.22;
  }

  _spawnStarBurst(x, y, z, count = 2) {
    for (let i = 0; i < count; i++) {
      const s = this.stars[this.starIdx];
      this.starIdx = (this.starIdx + 1) % this.stars.length;
      s.active = true;
      s.life = 0;
      s.maxLife = 0.7 + Math.random() * 0.4;
      s.mesh.visible = true;
      s.mesh.position.set(x + (Math.random() - 0.5) * 1.6, y + 1.5, z + (Math.random() - 0.5) * 0.8);
      s.mesh.scale.setScalar(0.8 + Math.random() * 0.8);
      s.vx = (Math.random() - 0.5) * 6.2;
      s.vy = 3.6 + Math.random() * 4.0;
      s.vz = (Math.random() - 0.5) * 2.8 + 1.5;
      s.spin = (Math.random() - 0.5) * 12;
    }
  }

  _syncDucks(racers) {
    const count = Math.max(1, racers.length);
    if (this.lastLaneCount !== count) {
      this._buildChute(count);
    }

    const activeIds = new Set(racers.map((r) => r.id));
    for (const [id, bundle] of this.duckMeshes.entries()) {
      if (!activeIds.has(id)) {
        this.duckGroup.remove(bundle.root);
        this.duckMeshes.delete(id);
      }
    }

    const duckScale = count > 12 ? 0.72 : count > 6 ? 0.86 : 1.04;
    racers.forEach((r, idx) => {
      if (!this.duckMeshes.has(r.id)) {
        const bundle = buildDuckMesh(this.THREE, r, idx + 1, this.rainbowTex);
        bundle.root.scale.setScalar(duckScale);
        this.duckGroup.add(bundle.root);
        this.duckMeshes.set(r.id, bundle);
      }
    });
  }

  _laneOffsetX(index, count) {
    if (count <= 1) return 0;
    const usable = this.chuteWidth - 2.2;
    const step = usable / count;
    return -usable / 2 + (index + 0.5) * step;
  }

  resize(playerCount = 1) {
    if (!this.ready || !this.renderer) return false;
    const measuredW = this.container ? Math.floor(this.container.clientWidth) : 960;
    if (this.container && measuredW <= 0) {
      this._sized = false;
      return false;
    }

    const width = Math.max(320, measuredW);
    const height = Math.max(480, Math.min(680, Math.round(width * 0.54)));
    this.width = width;
    this.height = height;
    this._sized = true;

    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height, true);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    return true;
  }

  triggerConfetti() {
    if (!this.ready || !this.THREE) return;
    const THREE = this.THREE;
    this.clearConfetti();
    this.confettiActive = true;

    const starGeo = buildStarGeometry(THREE, 0.36, 0.16);
    const colors = ['#FFD43B', '#FF595E', '#38BDF8', '#51CF66', '#C084FC', '#FF922B'];
    for (let i = 0; i < 140; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: colors[i % colors.length],
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(i % 3 === 0 ? starGeo : new THREE.PlaneGeometry(0.46, 0.28), mat);
      mesh.position.set(
        this.camX + (Math.random() - 0.5) * 24,
        10 + Math.random() * 14,
        this.camZ - 14 + (Math.random() - 0.5) * 20
      );
      this.confettiGroup.add(mesh);
      this.confetti.push({
        mesh,
        vx: (Math.random() - 0.5) * 4.5,
        vy: -(3.2 + Math.random() * 4.2),
        vz: (Math.random() - 0.5) * 4.5,
        rx: (Math.random() - 0.5) * 9,
        ry: (Math.random() - 0.5) * 9,
      });
    }
  }

  clearConfetti() {
    this.confettiActive = false;
    this.confetti = [];
    if (this.confettiGroup) {
      this._clearGroup(this.confettiGroup);
    }
  }

  render(racers, dtSeconds = 0.016, options = {}) {
    if (!this.ready || !this.renderer) return;
    const dt = Math.min(0.1, Math.max(0.001, dtSeconds));
    const { isRacing = false, winnerId = null, elapsedRatio = 0 } = options;

    const parentW = this.container ? Math.floor(this.container.clientWidth) : this.width;
    if (parentW > 0 && (!this._sized || Math.abs(parentW - this.width) > 2)) {
      this.resize(racers.length);
    }

    this._syncDucks(racers);
    this.waveTime += dt;

    // 1. Drift clouds & sway palm/forest trees
    for (const c of this.clouds) {
      c.position.x += c.userData.speed * dt;
      if (c.position.x > 160) c.position.x = -160;
    }
    for (const prop of this.swayProps) {
      prop.rotation.z = Math.sin(this.waveTime * 1.4 + prop.userData.phase) * 0.032;
    }

    // 2. Animate Theme-Specific Wildlife & Weather!
    // Forest frogs hopping cheerfully
    for (const frog of this.frogs) {
      const hop = Math.max(0, Math.sin(this.waveTime * frog.userData.hopSpeed + frog.userData.phase));
      frog.position.y = frog.userData.baseY + hop * hop * 0.95;
      frog.scale.set(1 + hop * 0.08, 1 - hop * 0.06 + (hop > 0.5 ? 0.14 : 0), 1);
    }
    // Forest butterflies fluttering
    for (const bf of this.butterflies) {
      const d = bf.userData;
      const t = this.waveTime * 2.2 + d.phase;
      bf.position.set(
        chuteCenterX(d.baseZ) + d.baseX + Math.sin(t) * 2.5,
        d.baseY + Math.sin(t * 1.7) * 0.8,
        d.baseZ + Math.cos(t * 0.8) * 3.0
      );
      const flap = Math.sin(this.waveTime * 18 + d.phase) * 0.95;
      d.wL.rotation.y = flap;
      d.wR.rotation.y = -flap;
    }
    // Tropical seagulls circling & flapping overhead
    for (const gull of this.seagulls) {
      const d = gull.userData;
      d.angle += d.speed * dt;
      const gx = chuteCenterX(d.orbitCenterZ) + Math.cos(d.angle) * d.orbitR;
      const gz = d.orbitCenterZ + Math.sin(d.angle) * d.orbitR;
      gull.position.set(gx, d.height + Math.sin(d.angle * 2) * 1.1, gz);
      gull.rotation.y = -d.angle;
      const flap = Math.sin(this.waveTime * 7 + d.angle) * 0.45;
      d.wingL.rotation.z = flap;
      d.wingR.rotation.z = -flap;
    }
    // Desert dust devils spinning, tumbleweeds rolling, and sandstorm blowing past camera!
    for (const devil of this.dustDevils) {
      devil.rotation.y += dt * 4.5;
      devil.position.x = devil.userData.baseX + Math.sin(this.waveTime * 0.8 + devil.userData.phase) * 3.5;
    }
    for (const weed of this.tumbleweeds) {
      const d = weed.userData;
      d.x += d.vx * dt;
      if (d.x > 46) d.x = -46;
      const bounce = Math.abs(Math.sin(this.waveTime * 5 + d.phase)) * 0.85;
      weed.position.set(d.x, 0.85 + bounce, d.z);
      weed.rotation.z -= dt * 5.2;
      weed.rotation.x += dt * 1.8;
    }
    for (const sp of this.sandstormParticles) {
      const d = sp.userData;
      d.ox += d.speedX * dt;
      d.oz += d.speedZ * dt;
      if (d.ox > 26) d.ox = -26;
      if (d.oz > 4) d.oz = -52;
      sp.position.set(this.camX + d.ox, Math.max(0.5, this.camera.position.y - 7 + d.oy), this.camZ + d.oz);
      sp.rotation.z = -0.18;
    }

    // 3. Find leader & compute natural distance-to-Finish progression!
    // As elapsedRatio goes 0 -> 1, the leader smoothly runs from START_Z (+160) to FINISH_Z (-160),
    // while every trailing duck's real gap behind the leader is preserved accurately!
    let leaderId = winnerId;
    let maxProgress = 0;
    let maxSpeedRatio = 0;
    for (const r of racers) {
      if (r.progress > maxProgress) {
        maxProgress = r.progress;
        if (!winnerId && isRacing && racers.length > 1 && r.progress > 0.5) {
          leaderId = r.id;
        }
      }
      const sr =
        typeof r.speedRatio === 'number'
          ? r.speedRatio
          : Math.min(1, r.speed / RACE_PHYSICS.maxSpeed);
      if (sr > maxSpeedRatio) maxSpeedRatio = sr;
    }

    const effectiveTimeRatio = winnerId ? 1 : Math.max(0, Math.min(1, elapsedRatio));
    const leadTrackT = isRacing || winnerId
      ? Math.min(1, Math.max(effectiveTimeRatio, maxProgress / FINISH_LINE_PROGRESS))
      : 0;
    const leaderWorldZ = START_Z - leadTrackT * TRACK_LENGTH;

    if (this.waterTex) {
      this.waterTex.offset.y -= dt * (isRacing ? 1.8 + maxSpeedRatio * 2.3 : 0.65);
    }

    // 4. Update all 2-legged running 3D ducks!
    const count = Math.max(1, racers.length);
    let packSumZ = 0;

    for (let i = 0; i < racers.length; i++) {
      const r = racers[i];
      const bundle = this.duckMeshes.get(r.id);
      if (!bundle) continue;

      const gapBehindLeader = Math.max(0, maxProgress - r.progress);
      // Scale progress gaps cleanly into 3D separation so overtakes look super crisp & exciting!
      const worldZ = Math.min(START_Z + 4, leaderWorldZ + gapBehindLeader * 2.4);
      packSumZ += worldZ;

      const worldX = chuteCenterX(worldZ) + this._laneOffsetX(i, count);
      const trackY = chuteSurfaceY(worldZ);
      const speedRatio =
        typeof r.speedRatio === 'number'
          ? r.speedRatio
          : Math.min(1, r.speed / RACE_PHYSICS.maxSpeed);
      const isTurbo = isRacing && speedRatio >= 0.65;

      bundle.root.position.set(worldX, trackY, worldZ);

      const yaw = Math.atan(chuteDxDz(worldZ));
      const hillPitch = Math.atan(chuteDyDz(worldZ));
      bundle.root.rotation.y = yaw;

      // Expressive 2-legged cartoon running cycle
      const runCycle = r.kickPhase;
      const isRunning = isRacing && speedRatio > 0.02;

      const hopY = isRunning
        ? Math.abs(Math.sin(runCycle)) * (0.14 + speedRatio * 0.28)
        : Math.sin(r.bobPhase) * 0.035;
      bundle.rig.position.y = hopY;

      if (bundle.shadowDisc) {
        const sScale = Math.max(0.68, 1 - hopY * 0.55);
        bundle.shadowDisc.scale.set(sScale, sScale, 1);
      }

      bundle.rig.rotation.x = hillPitch - (isRunning ? 0.09 + speedRatio * 0.24 : 0);
      bundle.rig.rotation.z = isRunning ? Math.sin(runCycle) * (0.08 + speedRatio * 0.14) : 0;

      const strideAmp = isRunning ? 0.55 + speedRatio * 0.72 : 0;
      const leftStride = Math.sin(runCycle);
      const rightStride = -leftStride;

      bundle.leftFootPivot.rotation.x = leftStride * strideAmp;
      bundle.rightFootPivot.rotation.x = rightStride * strideAmp;

      const liftAmp = isRunning ? 0.14 + speedRatio * 0.18 : 0;
      bundle.leftFootPivot.position.y = 0.72 + Math.max(0, Math.cos(runCycle)) * liftAmp;
      bundle.rightFootPivot.position.y = 0.72 + Math.max(0, -Math.cos(runCycle)) * liftAmp;

      if (bundle.leftAnklePivot && bundle.rightAnklePivot) {
        bundle.leftAnklePivot.rotation.x = isRunning ? Math.max(0, -leftStride) * 0.6 : 0;
        bundle.rightAnklePivot.rotation.x = isRunning ? Math.max(0, -rightStride) * 0.6 : 0;
      }

      const armPump = isRunning ? 0.42 + speedRatio * 0.55 : 0;
      bundle.leftWingPivot.rotation.x = rightStride * armPump;
      bundle.rightWingPivot.rotation.x = leftStride * armPump;
      const wingFlare = isRunning ? 0.22 + Math.abs(Math.sin(r.wingPhase)) * (0.28 + speedRatio * 0.45) : 0.12;
      bundle.leftWingPivot.rotation.z = -wingFlare;
      bundle.rightWingPivot.rotation.z = wingFlare;

      // Rainbow FEVER trail
      const targetRainbow = isTurbo ? Math.min(0.88, (speedRatio - 0.55) * 2.2) : 0;
      bundle.rainbowMat.opacity += (targetRainbow - bundle.rainbowMat.opacity) * Math.min(1, dt * 8);
      bundle.rainbowTrail.scale.y = 0.7 + speedRatio * 0.9;

      bundle.nameplate.userData.update(leaderId === r.id, isTurbo);

      // Footstep spray, foam bubbles & Fever 3D star bursts
      bundle.splashCooldown -= dt;
      bundle.bubbleCooldown -= dt;
      bundle.starCooldown -= dt;

      if (isRunning && (speedRatio > 0.2 || r.splashIntensity > 0.18) && bundle.splashCooldown <= 0) {
        this._spawnSplash(worldX, trackY, worldZ, Math.max(speedRatio, r.splashIntensity));
        bundle.splashCooldown = Math.max(0.036, 0.16 - speedRatio * 0.11);
      }
      if (isRunning && bundle.bubbleCooldown <= 0) {
        this._spawnBubble(worldX, trackY, worldZ, speedRatio);
        this._spawnWake(worldX, trackY, worldZ, speedRatio);
        bundle.bubbleCooldown = Math.max(0.06, 0.22 - speedRatio * 0.14);
      }
      if (isTurbo && bundle.starCooldown <= 0) {
        this._spawnStarBurst(worldX, trackY, worldZ, 2);
        bundle.starCooldown = 0.16;
      }
    }

    // 5. Step VFX pools
    for (const p of this.droplets) {
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife || p.mesh.position.y < 0) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      p.vy -= 14.5 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.mesh.scale.setScalar(Math.max(0.05, (1 - p.life / p.maxLife) * 0.95));
    }

    for (const b of this.bubbles) {
      if (!b.active) continue;
      b.life += dt;
      if (b.life >= b.maxLife) {
        b.active = false;
        b.mesh.visible = false;
        continue;
      }
      const t = b.life / b.maxLife;
      b.mesh.position.x += b.vx * dt;
      b.mesh.position.z += b.vz * dt;
      b.mesh.position.y = chuteSurfaceY(b.mesh.position.z) + 0.12;
      b.mesh.scale.setScalar(b.baseScale * (1 - t * 0.85));
    }

    for (const w of this.wakes) {
      if (!w.active) continue;
      w.life += dt;
      if (w.life >= w.maxLife) {
        w.active = false;
        w.mesh.visible = false;
        continue;
      }
      const t = w.life / w.maxLife;
      w.mesh.scale.setScalar(w.baseScale + t * 2.4);
      w.mat.opacity = (1 - t) * 0.52;
    }

    for (const s of this.stars) {
      if (!s.active) continue;
      s.life += dt;
      if (s.life >= s.maxLife) {
        s.active = false;
        s.mesh.visible = false;
        continue;
      }
      const t = s.life / s.maxLife;
      s.vy -= 6.5 * dt;
      s.mesh.position.x += s.vx * dt;
      s.mesh.position.y += s.vy * dt;
      s.mesh.position.z += s.vz * dt;
      s.mesh.rotation.z += s.spin * dt;
      s.mesh.rotation.y += s.spin * 0.7 * dt;
      s.mesh.scale.setScalar(Math.max(0.05, (1 - t) * 1.1));
    }

    if (this.confettiActive && this.confetti.length > 0) {
      for (const c of this.confetti) {
        c.mesh.position.x += c.vx * dt;
        c.mesh.position.y += c.vy * dt;
        c.mesh.position.z += c.vz * dt;
        c.mesh.rotation.x += c.rx * dt;
        c.mesh.rotation.y += c.ry * dt;
        if (c.mesh.position.y < 0) {
          c.mesh.position.y = 14 + Math.random() * 8;
        }
      }
    }

    // 6. Chase Camera smoothly tracking the leading pack straight toward the horizon Finish Arch!
    const avgPackZ = racers.length > 0 ? packSumZ / racers.length : START_Z;
    const focusZ = leaderWorldZ * 0.75 + avgPackZ * 0.25;
    const extraPull = Math.max(0, (count - 4) * 0.85);
    const targetCamZ = Math.min(START_Z + 14 + extraPull, focusZ + 13.5 + extraPull);
    const targetCamX = chuteCenterX(targetCamZ) * 0.85;

    this.camZ += (targetCamZ - this.camZ) * Math.min(1, dt * 4.5);
    this.camX += (targetCamX - this.camX) * Math.min(1, dt * 4.0);

    const camGroundY = chuteSurfaceY(this.camZ);
    const camY = camGroundY + 9.4 + extraPull * 0.65;
    const lookZ = this.camZ - 28;
    const lookX = chuteCenterX(lookZ);
    const lookY = chuteSurfaceY(lookZ) + 1.2;

    this.camera.position.set(this.camX, camY, this.camZ);
    this.camera.lookAt(lookX, lookY, lookZ);

    const targetFov = 48 + maxSpeedRatio * 8.0;
    if (Math.abs(targetFov - this.camFov) > 0.05) {
      this.camFov += (targetFov - this.camFov) * Math.min(1, dt * 5.5);
      this.camera.fov = this.camFov;
      this.camera.updateProjectionMatrix();
    }

    this.renderer.render(this.scene, this.camera);
  }
}
