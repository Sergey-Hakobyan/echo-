import styles from "./sphere.module.css";
import { useEffect, useRef } from "react";
import * as THREE from "three";

function Sphere({
  openness = 0,
  rotation = 0,
  speaking = false,
  analyserRef,
}) {
  const containerRef = useRef(null);

  const opennessRef = useRef(openness);
  const rotationRef = useRef(rotation);
  const speakingRef = useRef(speaking);

  useEffect(() => {
    opennessRef.current = openness;
    rotationRef.current = rotation;
    speakingRef.current = speaking;
  }, [openness, rotation, speaking]);

  useEffect(() => {
    const container = containerRef.current;

    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(
      60,
      container.clientWidth /
        container.clientHeight,
      0.1,
      100
    );

    camera.position.z = 4;

    const renderer =
      new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
      });

    renderer.setPixelRatio(
      Math.min(window.devicePixelRatio, 2)
    );

    renderer.setSize(
      container.clientWidth,
      container.clientHeight,
      false
    );

    container.appendChild(
      renderer.domElement
    );

    const geometry =
      new THREE.BufferGeometry();

    const particles = 6000;

    const positions =
      new Float32Array(
        particles * 3
      );

    for (let i = 0; i < particles; i++) {
      const radius = 1.35;

      const theta =
        Math.random() * Math.PI * 2;

      const phi =
        Math.acos(2 * Math.random() - 1);

      positions[i * 3] =
        radius *
        Math.sin(phi) *
        Math.cos(theta);

      positions[i * 3 + 1] =
        radius *
        Math.sin(phi) *
        Math.sin(theta);

      positions[i * 3 + 2] =
        radius *
        Math.cos(phi);
    }

    geometry.setAttribute(
      "position",
      new THREE.BufferAttribute(
        positions,
        3
      )
    );

    const material =
      new THREE.PointsMaterial({
        color: 0xdceaff,
        size: 0.012,
        transparent: true,
        opacity: 0.9,
      });

    const sphere =
      new THREE.Points(
        geometry,
        material
      );

    scene.add(sphere);

    const resize = new ResizeObserver(() => {
      renderer.setSize(container.clientWidth, container.clientHeight, false);
      camera.aspect = container.clientWidth / container.clientHeight;
      camera.updateProjectionMatrix();
    });
    resize.observe(container);
    const samples = new Float32Array(1024);
    const rest = positions.slice();
    const position = geometry.getAttribute("position");
    position.setUsage(THREE.DynamicDrawUsage);
    let amplitude = 0;
    let previousTime = performance.now();
    let animationId;

    let currentScale = 0.6;

    let manualRotation = 0;

    function animate() {
      animationId =
        requestAnimationFrame(
          animate
        );

      // Обычное медленное вращение
      manualRotation += 0.0015;

      // Вращение руками
      manualRotation +=
        rotationRef.current;

      sphere.rotation.y =
        manualRotation;

      sphere.rotation.x +=
        0.0003;

      // Размер
      const minScale = 0.6;
      const maxScale = 1.5;

      const targetScale =
        minScale +
        (maxScale - minScale) *
          opennessRef.current;

      currentScale +=
        (targetScale -
          currentScale) *
        0.05;

      const speaking = speakingRef.current;
      const analyser = analyserRef.current;
      const now = performance.now();
      const seconds = (now - previousTime) / 1000;
      previousTime = now;
      sphere.scale.setScalar(currentScale);
      if (speaking) {
        let level = 0.55;
        if (analyser) {
          analyser.getFloatTimeDomainData(samples);
          let power = 0;
          for (const sample of samples) power += sample * sample;
          level = Math.min(1, Math.sqrt(power / samples.length) * 6);
        }
        amplitude = THREE.MathUtils.damp(amplitude, level, level > amplitude ? 9 : 5, seconds);
        const t = now / 460;
        for (let i = 0; i < rest.length; i += 3) {
          const x = rest[i], y = rest[i + 1], z = rest[i + 2];
          const wave = Math.sin(t + 4 * y + 2 * x) + 0.5 * Math.sin(1.4 * t - 5 * z);
          const radius = 1 + amplitude * (0.09 + 0.055 * wave);
          positions[i] = x * radius;
          positions[i + 1] = y * radius;
          positions[i + 2] = z * radius;
        }
        position.needsUpdate = true;
      } else if (amplitude) {
        positions.set(rest);
        amplitude = 0;
        position.needsUpdate = true;
      }

      renderer.render(
        scene,
        camera
      );
    }

    animate();

    return () => {
      cancelAnimationFrame(animationId);

      resize.disconnect();
      geometry.dispose();
      material.dispose();
      renderer.dispose();

      renderer.domElement.remove();
    };
  }, [analyserRef]);

  return (
    <div
      ref={containerRef}
      className={styles.particles}
    />
  );
}

export default Sphere;
