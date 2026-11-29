import * as T from "./vendor/graphics.js";
import { fk } from "./arm.js";

export function createScene(host) {
  const renderer = new T.WebGLRenderer({
    antialias: true,
    alpha: false,
    preserveDrawingBuffer: true,
  });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.setClearColor(0xe4e1d8);
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.domElement.setAttribute(
    "aria-label",
    "Interactive nominal robot model. Drag to orbit; scroll to zoom.",
  );
  renderer.domElement.tabIndex = 0;
  host.append(renderer.domElement);
  const scene = new T.Scene();
  scene.fog = new T.Fog(0xe4e1d8, 4, 8);
  const camera = new T.PerspectiveCamera(35, 1, 0.01, 20);
  camera.up.set(0, 0, 1);
  camera.position.set(1.2, -1.75, 1.25);
  const controls = new T.OrbitControls(camera, renderer.domElement);
  controls.target.set(-0.17, 0, 0.38);
  controls.minDistance = 0.8;
  controls.maxDistance = 4;
  controls.maxPolarAngle = Math.PI * 0.48;
  controls.update();
  controls.enableDamping = false;
  controls.screenSpacePanning = false;
  const hemisphere = new T.HemisphereLight(0xffffff, 0x695b52, 2.5);
  hemisphere.position.set(0, 0, 4);
  scene.add(hemisphere);
  const light = new T.DirectionalLight(0xffffff, 4);
  light.position.set(1, -2, 3);
  light.castShadow = true;
  light.shadow.mapSize.set(2048, 2048);
  light.shadow.camera.left = -2;
  light.shadow.camera.right = 2;
  light.shadow.camera.top = 2;
  light.shadow.camera.bottom = -2;
  light.shadow.normalBias = 0.015;
  scene.add(light);
  const fill = new T.DirectionalLight(0xffba91, 1.2);
  fill.position.set(-2, 1, 1);
  scene.add(fill);
  const ground = new T.Mesh(
    new T.PlaneGeometry(200, 200),
    new T.MeshStandardMaterial({ color: 0xd9d4ca, roughness: 1 }),
  );
  ground.position.z = -0.025;
  ground.receiveShadow = true;
  scene.add(ground);
  const grid = new T.GridHelper(3, 30, 0xa39c8f, 0xc4bdb1);
  grid.rotation.x = Math.PI / 2;
  grid.position.z = -0.022;
  scene.add(grid);
  const ceramic = new T.MeshStandardMaterial({
    color: 0xeae5d9,
    metalness: 0.35,
    roughness: 0.28,
  });
  const dark = new T.MeshStandardMaterial({
    color: 0x394249,
    metalness: 0.7,
    roughness: 0.3,
  });
  const copper = new T.MeshStandardMaterial({
    color: 0xbe593e,
    metalness: 0.35,
    roughness: 0.32,
  });
  const base = new T.Mesh(new T.CylinderGeometry(0.12, 0.15, 0.1, 64), dark);
  base.rotation.x = Math.PI / 2;
  base.position.z = 0.025;
  base.castShadow = true;
  scene.add(base);
  const arm = new T.Group();
  scene.add(arm);
  const cylinderGeometry = new T.CylinderGeometry(1, 1, 1, 32);
  const links = Array.from({ length: 12 }, () => {
    const m = new T.Mesh(cylinderGeometry, ceramic);
    m.castShadow = true;
    arm.add(m);
    return m;
  });
  const joints = Array.from({ length: 6 }, () => {
    const group = new T.Group(),
      body = new T.Mesh(new T.CylinderGeometry(0.052, 0.052, 0.11, 40), dark),
      cap = new T.Mesh(new T.CylinderGeometry(0.054, 0.054, 0.012, 40), copper);
    cap.position.y = 0.057;
    body.castShadow = cap.castShadow = true;
    group.add(body, cap);
    arm.add(group);
    return group;
  });
  const flange = new T.Group();
  flange.add(new T.AxesHelper(0.15));
  scene.add(flange);
  const target = new T.Group(),
    ring = new T.Mesh(new T.TorusGeometry(0.035, 0.004, 8, 48), copper);
  target.add(ring, new T.AxesHelper(0.12));
  scene.add(target);
  const obstacle = new T.Mesh(
    new T.SphereGeometry(1, 32, 24),
    new T.MeshStandardMaterial({
      color: 0xc44d3e,
      transparent: true,
      opacity: 0.22,
      wireframe: true,
    }),
  );
  obstacle.visible = false;
  scene.add(obstacle);
  const trail = new T.Line(
    new T.BufferGeometry(),
    new T.LineBasicMaterial({
      color: 0xaf4e38,
      transparent: true,
      opacity: 0.7,
    }),
  );
  scene.add(trail);
  const up = new T.Vector3(0, 1, 0),
    a = new T.Vector3(),
    b = new T.Vector3(),
    direction = new T.Vector3();
  const draw = () => renderer.render(scene, camera);
  const resize = () => {
    const width = host.clientWidth,
      height = host.clientHeight;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    draw();
  };
  new ResizeObserver(resize).observe(host);
  controls.addEventListener("change", draw);
  function setPose(q) {
    const k = fk(q);
    k.segments.forEach(([start, end], i) => {
      a.fromArray(start);
      b.fromArray(end);
      direction.subVectors(b, a);
      const length = direction.length(),
        mesh = links[i];
      mesh.visible = length > 1e-7;
      mesh.position.copy(a).add(b).multiplyScalar(0.5);
      mesh.scale.set(i < 6 ? 0.038 : 0.029, length, i < 6 ? 0.038 : 0.029);
      if (length > 0)
        mesh.quaternion.setFromUnitVectors(up, direction.normalize());
    });
    joints.forEach((joint, i) => {
      joint.position.fromArray(k.origins[i]);
      joint.quaternion.setFromUnitVectors(up, new T.Vector3(...k.axes[i]));
    });
    flange.matrixAutoUpdate = false;
    flange.matrix.set(...k.matrix);
    draw();
    return k;
  }
  function setTarget(matrix) {
    target.matrixAutoUpdate = false;
    target.matrix.set(...matrix);
    draw();
  }
  function setObstacle(value) {
    obstacle.visible = value.enabled;
    obstacle.position.fromArray(value.center);
    obstacle.scale.setScalar(value.radius);
    draw();
  }
  function setTrail(points) {
    trail.geometry.dispose();
    trail.geometry = new T.BufferGeometry().setFromPoints(
      points.map((p) => new T.Vector3(...p)),
    );
    draw();
  }
  function view(name) {
    const positions = {
      perspective: [1.2, -1.75, 1.25],
      front: [0, -2.6, 0.6],
      top: [0.01, 0, 2.8],
    };
    camera.position.fromArray(positions[name] || positions.perspective);
    controls.target.set(-0.17, 0, 0.38);
    controls.update();
    draw();
  }
  renderer.domElement.addEventListener("keydown", (event) => {
    if (["1", "2", "3"].includes(event.key)) {
      event.preventDefault();
      view(["perspective", "front", "top"][Number(event.key) - 1]);
    }
  });
  resize();
  return {
    setPose,
    setTarget,
    setObstacle,
    setTrail,
    view,
    image: () => {
      draw();
      return renderer.domElement.toDataURL("image/png");
    },
  };
}
