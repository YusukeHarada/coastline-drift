// Course, cars, light and sky. Colours and surfaces follow Content/Python/carassets.py,
// movement of the car bodies follows CarActor.cpp. The race uses X forward, Y right,
// Z up in metres; here that is X, Z, Y, which also turns the triangles the right way.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import spec from '../../Assets/assets.json';
import { SURFACES } from './core.js';
import { models, pictures } from './files.js';

const SUN_AZIMUTH = 230 * Math.PI / 180, SUN_ELEVATION = 48 * Math.PI / 180; // as in CourseMesh.h
const SUN = new THREE.Vector3(Math.cos(SUN_ELEVATION) * Math.cos(SUN_AZIMUTH), Math.sin(SUN_ELEVATION), Math.cos(SUN_ELEVATION) * Math.sin(SUN_AZIMUTH));
const HAZE = new THREE.Color().setRGB(0.5, 0.6, 0.78);
const PLAYER_TINT = [0.9, 0.52, 0.0];
const RIVAL_TINTS = [[0.01, 0.08, 0.5], [0.5, 0.01, 0.01], [0.7, 0.7, 0.72], [0.02, 0.3, 0.08], [0.02, 0.25, 0.35], [0.02, 0.02, 0.025],
  [0.2, 0.03, 0.4], [0.7, 0.7, 0.72], [0.45, 0.01, 0.05], [0.6, 0.1, 0.0], [0.02, 0.05, 0.15]];
const RIVAL_CARS = ['Racer', 'Hyper', 'Coupe'];
// Sharpest first: how many pixels to draw at most per point, and the shadow picture's size.
const QUALITY = [{ ratio: 1.5, shadow: 4096 }, { ratio: 1, shadow: 2048 }, { ratio: 0.75, shadow: 1024 }, { ratio: 0.6, shadow: 0 }];
// Phones have small, very fine screens and little memory.
const PHONE_QUALITY = [{ ratio: 2, shadow: 2048 }, { ratio: 1.5, shadow: 1024 }, { ratio: 1.1, shadow: 1024 }, { ratio: 0.8, shadow: 0 }];
const PHONE_FULL_SIZE = ['T_Road_D', 'T_Road_N', 'T_Trees']; // seen up close, or spoiled at the edges by shrinking
const SHADOW_REACH = 65;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

function loadPicture(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('A picture could not be read.'));
    image.src = url;
  });
}

// Half the width and height is a quarter of the memory.
async function loadHalf(url) {
  const image = await loadPicture(url);
  const half = document.createElement('canvas');
  half.width = Math.max(1, image.width / 2);
  half.height = Math.max(1, image.height / 2);
  const c = half.getContext('2d');
  c.imageSmoothingQuality = 'high';
  c.drawImage(image, 0, 0, half.width, half.height);
  return half;
}

// Swaps one step of three.js's standard surface for our own.
function customise(material, header, replacements, uniforms = {}) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = header + shader.fragmentShader;
    for (const [step, code] of Object.entries(replacements)) {
      const name = `#include <${step}>`;
      if (!shader.fragmentShader.includes(name)) { throw new Error(`three.js has no step ${step}`); }
      shader.fragmentShader = shader.fragmentShader.replace(name, code);
    }
  };
  material.customProgramCacheKey = () => header + JSON.stringify(replacements);
  return material;
}

export class World {
  level = 0;
  seaTime = { value: 0 };

  constructor(canvas, phone = false) {
    this.phone = phone;
    this.quality = phone ? PHONE_QUALITY : QUALITY;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(HAZE, 0.00042);
    this.camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.2, 9000);
  }

  async load(core, progress) {
    const names = Object.keys(pictures);
    let done = 0;
    const images = {};
    const loadOne = async (name) => {
      images[name] = await (this.phone && !PHONE_FULL_SIZE.includes(name) ? loadHalf : loadPicture)(pictures[name]);
      progress(++done / (names.length + 3));
    };
    // One at a time on phones, so the full-size pictures are never in memory together.
    if (this.phone) { for (const name of names) { await loadOne(name); } } else { await Promise.all(names.map(loadOne)); }
    const tex = Object.fromEntries(names.map((name) => {
      const t = new THREE.Texture(images[name]);
      t.flipY = false;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.colorSpace = /_(N|M)$/.test(name) ? THREE.NoColorSpace : THREE.SRGBColorSpace;
      t.anisotropy = Math.min(this.phone ? 4 : 8, this.renderer.capabilities.getMaxAnisotropy());
      t.needsUpdate = true;
      return [name, t];
    }));

    const loader = new GLTFLoader();
    const shapes = Object.fromEntries(await Promise.all(Object.entries(models).map(async ([name, bytes]) => {
      const file = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
      let geometry;
      file.scene.traverse((node) => { if (node.isMesh) { geometry = node.geometry; } });
      return [name, geometry];
    })));

    this.addLight(images.T_Sky);
    this.addCourse(core, tex, shapes.SM_Rock);
    this.addCars(core.cars().length, tex, shapes);
    this.setQuality(this.level);
    progress(1);
  }

  addLight(skyImage) {
    this.sun = new THREE.DirectionalLight(new THREE.Color().setRGB(1, 0.93, 0.82), 4);
    this.sun.castShadow = true;
    const box = this.sun.shadow.camera;
    box.left = box.bottom = -SHADOW_REACH;
    box.right = box.top = SHADOW_REACH;
    box.near = 1;
    box.far = 500;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.06;
    this.scene.add(this.sun, this.sun.target);

    // The sky picture also lights the shaded sides and shows in the paint.
    const sky = new THREE.Texture(skyImage);
    sky.colorSpace = THREE.SRGBColorSpace;
    sky.mapping = THREE.EquirectangularReflectionMapping;
    sky.needsUpdate = true;
    const maker = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = maker.fromEquirectangular(sky).texture;
    this.scene.environmentRotation.y = Math.PI; // the picture starts at X, three.js at -X
    this.scene.environmentIntensity = 1.15;
    maker.dispose();
    sky.dispose();
  }

  addCourse(core, tex, rockShape) {
    const surface = (options) => new THREE.MeshStandardMaterial({ roughness: 0.85, ...options });
    const plain = (r, g, b) => surface({ color: new THREE.Color().setRGB(r, g, b), roughness: 0.6 });
    const mixed = 'vec4 brokenUp(sampler2D t, vec2 uv) { return mix(texture2D(t, uv), texture2D(t, uv * 0.13), 0.4); }\n';
    const materials = {
      // A second, much larger copy hides the repeating pattern.
      Road: customise(surface({ map: tex.T_Road_D, normalMap: tex.T_Road_N, roughness: 0.75 }), mixed,
        { map_fragment: 'diffuseColor *= brokenUp(map, vMapUv);' }),
      White: plain(0.8, 0.8, 0.8),
      Red: plain(0.65, 0.03, 0.02),
      Concrete: surface({ map: tex.T_Concrete_D, roughness: 0.8 }),
      Pole: plain(0.2, 0.21, 0.23),
      // Grass, with rock and sand mixed in by the weights in the colours.
      Ground: customise(surface({ map: tex.T_Grass_D, normalMap: tex.T_Grass_N, roughness: 0.95, vertexColors: true }),
        `uniform sampler2D rockMap, sandMap;\n${mixed}`, {
          map_fragment: `vec4 ground = mix(brokenUp(map, vMapUv), texture2D(rockMap, vMapUv * 0.2), vColor.r);
            diffuseColor *= mix(ground, texture2D(sandMap, vMapUv), vColor.g);`,
          color_fragment: '',
        }, { rockMap: { value: tex.T_Rock_D }, sandMap: { value: tex.T_Sand_D } }),
      // Two wave patterns drifting across each other.
      Sea: customise(surface({ color: new THREE.Color().setRGB(0.004, 0.06, 0.11), normalMap: tex.T_Water_N, roughness: 0.16 }),
        'uniform float seaTime;\n', {
          normal_fragment_maps: `vec3 waves = mix(texture2D(normalMap, vNormalMapUv + seaTime * vec2(0.02, 0.012)).xyz,
              texture2D(normalMap, vNormalMapUv * 0.23 + seaTime * vec2(-0.006, 0.009)).xyz, 0.5) * 2.0 - 1.0;
            normal = normalize(tbn * waves);`,
        }, { seaTime: this.seaTime }),
      Foliage: surface({ map: tex.T_Trees, alphaTest: 0.35, roughness: 0.9, emissive: 0xffffff, emissiveMap: tex.T_Trees, emissiveIntensity: 0.1 }),
      FacadeA: surface({ map: tex.T_FacadeA_D, roughness: 0.6 }),
      FacadeB: surface({ map: tex.T_FacadeB_D, roughness: 0.6 }),
      Sky: new THREE.MeshBasicMaterial({ map: tex.T_Sky, color: new THREE.Color().setRGB(1.35, 1.35, 1.35), fog: false, toneMapped: false, depthWrite: false }),
    };

    SURFACES.forEach((name, index) => {
      const { vertices, indices } = core.part(index);
      const count = vertices.length / 13;
      const pick = (a, b, c) => {
        const out = new Float32Array(count * (c === undefined ? 2 : 3));
        for (let i = 0, o = 0; i < count; i++) {
          out[o++] = vertices[i * 13 + a];
          out[o++] = vertices[i * 13 + b];
          if (c !== undefined) { out[o++] = c < 0 ? 0 : vertices[i * 13 + c]; }
        }
        return new THREE.BufferAttribute(out, c === undefined ? 2 : 3);
      };
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', pick(0, 2, 1));
      geometry.setAttribute('normal', pick(3, 5, 4));
      geometry.setAttribute('uv', pick(9, 10));
      if (name === 'Ground') { geometry.setAttribute('color', pick(11, 12, -1)); }
      geometry.setIndex(new THREE.BufferAttribute(indices, 1));
      const mesh = new THREE.Mesh(geometry, materials[name]);
      const backdrop = name === 'Sea' || name === 'Sky';
      mesh.castShadow = !backdrop && name !== 'Road' && name !== 'Ground';
      mesh.receiveShadow = !backdrop;
      if (name === 'Sky') { mesh.renderOrder = -1; this.sky = mesh; }
      this.scene.add(mesh);
    });

    const rocks = core.rocks();
    const mesh = new THREE.InstancedMesh(rockShape,
      surface({ map: tex.T_Boulder_D, normalMap: tex.T_Boulder_N, roughness: 0.9 }), rocks.length / 5);
    const place = new THREE.Object3D();
    for (let i = 0; i < mesh.count; i++) {
      const [x, y, z, yaw, size] = rocks.subarray(i * 5);
      place.position.set(x, z, y);
      place.rotation.y = -yaw;
      place.scale.setScalar(size);
      place.updateMatrix();
      mesh.setMatrixAt(i, place.matrix);
    }
    mesh.castShadow = mesh.receiveShadow = true;
    this.scene.add(mesh);
    core.freeScenery();
  }

  addCars(count, tex, shapes) {
    const paint = (name, tint, normal) => customise(new THREE.MeshStandardMaterial({
      map: tex[`T_${name}_D`], roughnessMap: tex[`T_${name}_M`], metalnessMap: tex[`T_${name}_M`],
      roughness: 1, metalness: 1, normalMap: normal ? tex[`T_${name}_N`] : null, envMapIntensity: 1.3,
    }), 'uniform vec3 tint;\n', {
      map_fragment: `vec4 painted = texture2D(map, vMapUv);
        painted.rgb = mix(painted.rgb, painted.rgb * tint, texture2D(roughnessMap, vRoughnessMapUv).r);
        diffuseColor *= painted;`,
    }, { tint: { value: new THREE.Vector3(...tint) } });

    // A soft dark patch under each car: the sun's shadow alone leaves them floating.
    const dark = document.createElement('canvas');
    dark.width = dark.height = 64;
    const pen = dark.getContext('2d');
    const fade = pen.createRadialGradient(32, 32, 14, 32, 32, 32);
    fade.addColorStop(0, 'rgba(0, 0, 0, 0.75)');
    fade.addColorStop(1, 'rgba(0, 0, 0, 0)');
    pen.fillStyle = fade;
    pen.fillRect(0, 0, 64, 64);
    const patchShape = new THREE.PlaneGeometry(5.4, 2.6).rotateX(-Math.PI / 2);
    const patchPaint = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(dark), transparent: true, depthWrite: false });

    const wheelPaint = paint('Wheel', [1, 1, 1], false);
    this.cars = Array.from({ length: count }, (_, i) => {
      const mine = i === count - 1;
      const name = mine ? 'Coupe' : RIVAL_CARS[i % 3];
      const { half_wheelbase: x, half_track: y, wheel_radius: r, wheel_scale: scale } = spec.cars[name];
      const root = new THREE.Group();
      root.matrixAutoUpdate = false;
      const body = new THREE.Mesh(shapes[`SM_${name}`], paint(name, mine ? PLAYER_TINT : RIVAL_TINTS[i], true));
      root.add(body);
      const wheels = [[x, -y], [x, y], [-x, -y], [-x, y]].map(([a, b], k) => {
        const pivot = new THREE.Group();
        pivot.position.set(a / 100, r / 100, b / 100);
        const wheel = new THREE.Mesh(shapes.SM_Wheel, wheelPaint);
        wheel.scale.set(scale[0], scale[2], scale[1]);
        if (k % 2 === 1) { wheel.rotation.y = Math.PI; }
        pivot.add(wheel);
        root.add(pivot);
        return pivot;
      });
      root.traverse((node) => { node.castShadow = node.receiveShadow = true; });
      const patch = new THREE.Mesh(patchShape, patchPaint);
      patch.position.y = 0.045; // above the painted lines
      root.add(patch);
      this.scene.add(root);
      return { root, body, wheels, radius: r / 100, spin: 0, lean: 0, squat: 0, speed: 0 };
    });
  }

  showCars(states, dt) {
    const up = new THREE.Vector3(), forward = new THREE.Vector3(), right = new THREE.Vector3();
    states.forEach((s, i) => {
      const car = this.cars[i];
      up.set(s.nx, s.nz, s.ny).normalize();
      forward.set(Math.cos(s.yaw), 0, Math.sin(s.yaw));
      forward.addScaledVector(up, -forward.dot(up)).normalize();
      right.crossVectors(forward, up);
      car.root.matrix.makeBasis(forward, up, right).setPosition(s.x, s.z, s.y);
      car.root.matrixWorldNeedsUpdate = true;

      if (dt > 0) {
        const accel = (s.speed - car.speed) / dt;
        car.speed = s.speed;
        const lean = -clamp(s.speed / 50, 0, 1) * (s.steer * 2.5 + s.drift * 1.5);
        const follow = Math.min(1, dt * 6);
        car.lean += (lean - car.lean) * follow;
        car.squat += (clamp(accel * 0.12, -2.5, 2) - car.squat) * follow;
      }
      const degrees = Math.PI / 180;
      car.body.rotation.set(car.lean * degrees, 0, car.squat * degrees);
      car.spin = (car.spin - s.speed / car.radius * dt) % (2 * Math.PI);
      // Front wheels point along the direction of travel in a slide.
      const steer = s.drift ? clamp(-s.slip, -35 * degrees, 35 * degrees) : s.steer * 22 * degrees;
      car.wheels.forEach((wheel, k) => { wheel.rotation.set(0, k < 2 ? -steer : 0, car.spin, 'YXZ'); });
    });
  }

  // Yaw and pitch in radians, fov across the picture in degrees.
  look({ x, y, z, yaw, pitch, fov }) {
    const camera = this.camera;
    camera.position.set(x, z, y);
    const flat = Math.cos(pitch);
    camera.lookAt(x + flat * Math.cos(yaw), z + Math.sin(pitch), y + flat * Math.sin(yaw));
    // Very wide windows show more at the sides instead of cutting off the top.
    camera.fov = 2 * Math.atan(Math.tan(fov * Math.PI / 360) / Math.min(camera.aspect, 16 / 9)) * 180 / Math.PI;
    camera.updateProjectionMatrix();
    this.sky.position.set(x, 0, y);

    // Keep the shadows where the player looks, moving in whole shadow pixels so edges do not crawl.
    const target = this.sun.target.position.set(x + Math.cos(yaw) * SHADOW_REACH * 0.75, z, y + Math.sin(yaw) * SHADOW_REACH * 0.75);
    const pixel = 2 * SHADOW_REACH / Math.max(1, this.quality[this.level].shadow);
    const across = new THREE.Vector3(0, 1, 0).cross(SUN).normalize(), along = SUN.clone().cross(across);
    for (const axis of [across, along]) { target.addScaledVector(axis, -(target.dot(axis) % pixel)); }
    this.sun.position.copy(target).addScaledVector(SUN, 250);
  }

  setQuality(level) {
    this.level = clamp(level, 0, this.quality.length - 1);
    const { shadow } = this.quality[this.level];
    this.sun.castShadow = shadow > 0;
    if (shadow > 0) { this.sun.shadow.mapSize.set(shadow, shadow); }
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
    this.resize(this.width, this.height);
  }
  get canGoLower() { return this.level < this.quality.length - 1; }

  resize(width, height) {
    this.width = width;
    this.height = height;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.quality[this.level].ratio));
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
  }

  draw(dt) {
    this.seaTime.value += dt;
    this.renderer.render(this.scene, this.camera);
  }
}
