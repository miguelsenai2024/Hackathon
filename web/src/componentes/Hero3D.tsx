import { useEffect, useRef } from "react";
import * as THREE from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/**
 * 3D glossy checkmark hero from reference/index.html.
 * Smoothly tweens between onboarding hero pose and compact login logo pose.
 */
export function Hero3D({
  loginMode,
  sheetRef,
}: {
  loginMode: boolean;
  sheetRef: React.RefObject<HTMLElement | null>;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const targetRef = useRef(loginMode ? 1 : 0);

  useEffect(() => {
    targetRef.current = loginMode ? 1 : 0;
  }, [loginMode]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
    camera.position.set(0, 0, 13);

    function buildEnv() {
      const env = new THREE.Scene();
      env.background = new THREE.Color(0x020302);
      const box = (w: number, h: number, color: number, intensity: number, pos: [number, number, number], rot?: number) => {
        const m = new THREE.MeshBasicMaterial({
          color: new THREE.Color(color).multiplyScalar(intensity),
          side: THREE.DoubleSide,
        });
        const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
        p.position.set(...pos);
        p.lookAt(0, 0, 0);
        if (rot) p.rotateZ(rot);
        env.add(p);
      };
      box(1.2, 18, 0x2cff5a, 7, [-9, 0, -3]);
      box(1.2, 18, 0x2cff5a, 6, [9, -1, -3]);
      box(18, 1.2, 0x3dff6a, 5, [0, -9, -2]);
      box(18, 1.2, 0x3dff6a, 3, [0, 9, -4]);
      box(14, 2, 0x2cff5a, 5, [0, 4, -9], 0.5);
      box(14, 2, 0x2cff5a, 4, [0, -4, -9], -0.5);
      box(7, 5, 0xffffff, 1.5, [-6, 7, 7]);
      box(3, 2, 0xdfe7df, 0.35, [6, 6, 8]);
      box(16, 9, 0xcfd8cf, 0.9, [2, 3, 12]);
      return env;
    }

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(buildEnv(), 0.035);
    scene.environment = envTarget.texture;

    function checkShape() {
      const A = new THREE.Vector2(-2.35, 0.35);
      const B = new THREE.Vector2(-0.75, -1.45);
      const C = new THREE.Vector2(2.6, 2.05);
      const h = 0.58;

      const d1 = B.clone().sub(A).normalize();
      const d2 = C.clone().sub(B).normalize();
      const n1 = new THREE.Vector2(-d1.y, d1.x);
      const n2 = new THREE.Vector2(-d2.y, d2.x);

      const intersect = (p: THREE.Vector2, d: THREE.Vector2, q: THREE.Vector2, e: THREE.Vector2) => {
        const den = d.x * e.y - d.y * e.x;
        const t = ((q.x - p.x) * e.y - (q.y - p.y) * e.x) / den;
        return p.clone().add(d.clone().multiplyScalar(t));
      };

      const aL = A.clone().addScaledVector(n1, h);
      const aR = A.clone().addScaledVector(n1, -h);
      const cL = C.clone().addScaledVector(n2, h);
      const cR = C.clone().addScaledVector(n2, -h);
      const inner = intersect(aL, d1, cL, d2);
      const outerA = B.clone().addScaledVector(n1, -h);
      const outerC = B.clone().addScaledVector(n2, -h);
      const s = new THREE.Shape();
      s.moveTo(aL.x, aL.y);
      s.lineTo(inner.x, inner.y);
      s.lineTo(cL.x, cL.y);
      s.lineTo(cR.x, cR.y);
      s.lineTo(outerC.x, outerC.y);
      s.lineTo(outerA.x, outerA.y);
      s.lineTo(aR.x, aR.y);
      s.closePath();
      return s;
    }

    let geo: THREE.BufferGeometry = new THREE.ExtrudeGeometry(checkShape(), {
      depth: 1.15,
      bevelEnabled: true,
      bevelThickness: 0.16,
      bevelSize: 0.16,
      bevelSegments: 10,
      curveSegments: 12,
    });
    geo.deleteAttribute("normal");
    geo.deleteAttribute("uv");
    geo = mergeVertices(geo, 1e-4);
    geo.computeVertexNormals();
    geo.center();
    geo.computeBoundingBox();
    const geoH = geo.boundingBox ? geo.boundingBox.max.y - geo.boundingBox.min.y : 4.5;

    const material = new THREE.MeshPhysicalMaterial({
      color: 0x0d0e0d,
      metalness: 0.15,
      roughness: 0.28,
      clearcoat: 1,
      clearcoatRoughness: 0.05,
      envMapIntensity: 1.4,
    });

    const check = new THREE.Mesh(geo, material);
    const pivot = new THREE.Group();
    pivot.add(check);
    scene.add(pivot);

    const rimL = new THREE.PointLight(0x3cff6a, 60, 20, 2);
    rimL.position.set(-4.5, -2, -1.5);
    const rimR = new THREE.PointLight(0x3cff6a, 45, 20, 2);
    rimR.position.set(4.5, 1.5, -1.5);
    const key = new THREE.DirectionalLight(0xffffff, 0.6);
    key.position.set(-3, 5, 6);
    scene.add(rimL, rimR, key);

    const hero = { x: 0.15, y: 0.05, s: 0.95, rx: -0.32, ry: 0.42, rz: 0.04, float: 0.08, par: 1 };
    const logo = { x: 0, y: 2.0, s: 0.3, rx: -0.18, ry: 0.3, rz: 0.0, float: 0.03, par: 0.4 };
    const LOGO_PX = 92;

    const resize = () => {
      const w = host.clientWidth || 366;
      const h = host.clientHeight || 590;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();

      const visibleH = 2 * camera.position.z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      const pxPerUnit = h / visibleH;
      const sheetTop = sheetRef.current?.offsetTop ?? 236;
      const logoY = (54 + sheetTop) / 2 + 4;
      logo.y = (h / 2 - logoY) / pxPerUnit;
      logo.s = LOGO_PX / pxPerUnit / geoH;
    };

    const ro = new ResizeObserver(resize);
    ro.observe(host);
    resize();

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const DUR = reduce ? 1 : 850;
    const easeInOutQuart = (k: number) => (k < 0.5 ? 8 * k ** 4 : 1 - (-2 * k + 2) ** 4 / 2);
    let prog = targetRef.current;
    let from = prog;
    let lastTarget = targetRef.current;
    let t0 = performance.now();

    const pointer = { x: 0, y: 0 };
    const eased = { x: 0, y: 0 };
    const onPointer = (e: PointerEvent) => {
      pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
      pointer.y = (e.clientY / window.innerHeight) * 2 - 1;
    };
    window.addEventListener("pointermove", onPointer);

    const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
    const clock = new THREE.Clock();
    let raf = 0;

    const tick = (now: number) => {
      const t = reduce ? 0 : clock.getElapsedTime();

      if (targetRef.current !== lastTarget) {
        from = prog;
        lastTarget = targetRef.current;
        t0 = now;
      }
      if (prog !== lastTarget) {
        const k = Math.min(1, (now - t0) / DUR);
        prog = from + (lastTarget - from) * easeInOutQuart(k);
        if (k === 1) prog = lastTarget;
      }
      const p = prog;
      const spin = Math.sin(p * Math.PI) * 0.35;

      eased.x += (pointer.x - eased.x) * 0.05;
      eased.y += (pointer.y - eased.y) * 0.05;
      const par = lerp(hero.par, logo.par, p);
      const flt = lerp(hero.float, logo.float, p);

      pivot.rotation.set(
        lerp(hero.rx, logo.rx, p) + Math.sin(t * 0.6) * 0.05 + eased.y * 0.15 * par,
        lerp(hero.ry, logo.ry, p) + Math.sin(t * 0.45) * 0.08 + eased.x * 0.25 * par + spin,
        lerp(hero.rz, logo.rz, p),
      );
      pivot.position.set(lerp(hero.x, logo.x, p), lerp(hero.y, logo.y, p) + Math.sin(t * 0.9) * flt, 0);
      pivot.scale.setScalar(lerp(hero.s, logo.s, p));

      renderer.render(scene, camera);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener("pointermove", onPointer);
      geo.dispose();
      material.dispose();
      envTarget.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [sheetRef]);

  return <div id="hero" ref={hostRef} aria-hidden="true" />;
}
