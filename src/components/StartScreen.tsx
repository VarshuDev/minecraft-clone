import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { type GameModeId } from "@/game/blocks";
import {
  deleteWorldSave,
  listWorldSaves,
  type GameSettings,
  type WorldSummary,
} from "@/game/storage";

interface StartScreenProps {
  onPlay: (options: { name: string; mode: GameModeId; seed: number; loadSaveId?: string }) => void;
  settings: GameSettings;
  onUpdateSettings: (settings: Partial<GameSettings>) => void;
}

const SPLASH_TEXTS = [
  "100% WebGL & WebAudio!",
  "Now with The Ender Dragon!",
  "Also try The Nether!",
  "Potion Brewing & Elytra!",
  "Zero external assets!",
  "Infinite Chunk Worlds!",
  "Punch Wood, Slay Dragons!",
];

export function StartScreen({ onPlay, settings, onUpdateSettings }: StartScreenProps) {
  const [mode, setMode] = useState<GameModeId>("survival");
  const [worldName, setWorldName] = useState("New World");
  const [seedInput, setSeedInput] = useState<string>(() => String(Math.floor(Math.random() * 900000) + 100000));
  const [savedWorlds, setSavedWorlds] = useState<WorldSummary[]>(() => listWorldSaves());
  const [activeTab, setActiveTab] = useState<"new" | "load">("new");
  const [splash] = useState<string>(
    () => SPLASH_TEXTS[Math.floor(Math.random() * SPLASH_TEXTS.length)],
  );
  const panoramaRef = useRef<HTMLDivElement>(null);

  // Live 3D Voxel Panorama Diorama behind Title Screen
  useEffect(() => {
    const host = panoramaRef.current;
    if (!host) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x5288e8);
    scene.fog = new THREE.FogExp2(0x6da4ff, 0.032);

    const camera = new THREE.PerspectiveCamera(
      55,
      host.clientWidth / Math.max(1, host.clientHeight),
      0.1,
      120,
    );
    const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
    renderer.setSize(host.clientWidth, host.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    host.appendChild(renderer.domElement);

    const amb = new THREE.AmbientLight(0xddeeff, 0.68);
    scene.add(amb);
    const sun = new THREE.DirectionalLight(0xfff4db, 1.25);
    sun.position.set(18, 28, 12);
    scene.add(sun);

    const diorama = new THREE.Group();
    const boxGeo = new THREE.BoxGeometry(1, 1, 1);

    const matGrass = new THREE.MeshLambertMaterial({ color: 0x6bbd45 });
    const matDirt = new THREE.MeshLambertMaterial({ color: 0x8a5a3a });
    const matStone = new THREE.MeshLambertMaterial({ color: 0x868c96 });
    const matDiamond = new THREE.MeshLambertMaterial({ color: 0x3bc9db, emissive: 0x0b7285 });
    const matLog = new THREE.MeshLambertMaterial({ color: 0x704721 });
    const matLeaf = new THREE.MeshLambertMaterial({ color: 0x3b8c32 });
    const matWater = new THREE.MeshLambertMaterial({ color: 0x228be6, transparent: true, opacity: 0.75 });
    const matTorch = new THREE.MeshBasicMaterial({ color: 0xffc83b });
    const matCloud = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, emissive: 0x334455 });

    const addVoxel = (x: number, y: number, z: number, mat: THREE.Material) => {
      const m = new THREE.Mesh(boxGeo, mat);
      m.position.set(x, y, z);
      diorama.add(m);
      return m;
    };

    // Build miniature floating Minecraft terrain island
    for (let x = -5; x <= 5; x++) {
      for (let z = -5; z <= 5; z++) {
        const dist = Math.hypot(x, z);
        if (dist > 5.4) continue;
        const hill = Math.round(Math.sin(x * 0.45) * Math.cos(z * 0.45) * 1.6);
        const isPond = x >= 1 && x <= 3 && z >= 1 && z <= 3;

        addVoxel(x, -2, z, Math.abs(x + z) % 7 === 0 ? matDiamond : matStone);
        addVoxel(x, -1, z, matDirt);
        if (isPond) {
          addVoxel(x, 0, z, matWater);
        } else {
          for (let h = 0; h <= Math.max(0, hill); h++) {
            addVoxel(x, h, z, h === Math.max(0, hill) ? matGrass : matDirt);
          }
        }
      }
    }

    // Oak Tree
    for (let y = 1; y <= 4; y++) addVoxel(-2, y, -2, matLog);
    for (let lx = -4; lx <= 0; lx++) {
      for (let lz = -4; lz <= 0; lz++) {
        for (let ly = 4; ly <= 5; ly++) {
          if (Math.abs(lx + 2) + Math.abs(lz + 2) <= 3) {
            addVoxel(lx, ly, lz, matLeaf);
          }
        }
      }
    }
    addVoxel(-2, 6, -2, matLeaf);

    // Torch glow atop stone pedestal
    addVoxel(3, 1, -2, matStone);
    const torchTop = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.7, 0.2), matTorch);
    torchTop.position.set(3, 1.85, -2);
    diorama.add(torchTop);
    const pointLight = new THREE.PointLight(0xffb84d, 2.2, 10);
    pointLight.position.set(3, 2.4, -2);
    diorama.add(pointLight);

    // Fluffy clouds overhead
    const clouds = new THREE.Group();
    const cloudConfigs = [
      [-8, 9, -6, 4.5, 0.9, 2.5],
      [7, 10, 4, 5.2, 0.9, 3.0],
      [-2, 11, 8, 3.8, 0.8, 2.2],
      [9, 9.5, -7, 4.0, 0.8, 2.4],
    ];
    cloudConfigs.forEach(([cx, cy, cz, w, h, d]) => {
      const cMesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), matCloud);
      cMesh.position.set(cx, cy, cz);
      clouds.add(cMesh);
    });
    scene.add(clouds);
    scene.add(diorama);

    let rafId = 0;
    let angle = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      angle += 0.0032;
      camera.position.set(Math.cos(angle) * 14.5, 6.2 + Math.sin(angle * 0.7) * 0.6, Math.sin(angle) * 14.5);
      camera.lookAt(0, 1.2, 0);
      clouds.rotation.y -= 0.0009;
      renderer.render(scene, camera);
    };
    animate();

    const handleResize = () => {
      if (!host) return;
      camera.aspect = host.clientWidth / Math.max(1, host.clientHeight);
      camera.updateProjectionMatrix();
      renderer.setSize(host.clientWidth, host.clientHeight);
    };
    window.addEventListener("resize", handleResize);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", handleResize);
      boxGeo.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement) {
        renderer.domElement.parentElement.removeChild(renderer.domElement);
      }
    };
  }, []);

  const handleRandomSeed = () => {
    setSeedInput(String(Math.floor(Math.random() * 900000) + 100000));
  };

  const handleStartNewWorld = () => {
    const parsedSeed = parseInt(seedInput, 10);
    const finalSeed = Number.isFinite(parsedSeed) ? parsedSeed : 1337;
    onPlay({
      name: worldName.trim() || "New World",
      mode,
      seed: finalSeed,
    });
  };

  const handleResumeWorld = (summary: WorldSummary) => {
    onPlay({
      name: summary.name,
      mode: summary.gameMode,
      seed: summary.seed,
      loadSaveId: summary.id,
    });
  };

  const handleDeleteWorld = (id: string) => {
    deleteWorldSave(id);
    const updated = listWorldSaves();
    setSavedWorlds(updated);
    if (updated.length === 0) setActiveTab("new");
  };

  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center overflow-y-auto bg-[#0b1526] p-4 font-pixel text-white">
      {/* Live Rotating 3D Voxel Panorama Canvas */}
      <div ref={panoramaRef} className="pointer-events-none absolute inset-0 opacity-85" />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(0,0,0,0.18)_0%,rgba(0,0,0,0.72)_100%)]" />

      <div className="relative mx-auto flex w-full max-w-xl flex-col items-center text-center">
        {/* WolfCraft Title Logo & Bouncing Diagonal Splash Text */}
        <div className="relative mb-4 mt-1 select-none">
          <div className="text-[36px] sm:text-[52px] font-bold tracking-[0.14em] text-[#f4f4f5] drop-shadow-[0_5px_0_#2b2b2b]">
            WOLFCRAFT
          </div>
          <div className="inline-block rounded-xs border border-amber-900 bg-[#b87624] px-3 py-0.5 text-[10px] sm:text-[11px] font-bold tracking-[0.22em] text-amber-100 shadow-[0_3px_0_#4a2c0a]">
            BROWSER 3D EDITION
          </div>
          <div className="pointer-events-none absolute -right-4 sm:-right-12 -bottom-2 rotate-[-13deg] animate-pulse text-[10px] sm:text-[12px] font-bold text-[#fef08a] drop-shadow-[0_2px_0_#3f3000]">
            {splash}
          </div>
        </div>

        {/* Tab Switcher: Create New World / Load Saved World */}
        <div className="mb-4 flex w-full max-w-md border-b-2 border-[#383838] bg-black/50 rounded-t-xs backdrop-blur-xs">
          <button
            type="button"
            onClick={() => setActiveTab("new")}
            className={`flex-1 py-2.5 text-[11px] font-bold tracking-wider transition-colors ${
              activeTab === "new"
                ? "border-b-2 border-emerald-400 text-emerald-300 bg-black/40"
                : "text-white/60 hover:text-white"
            }`}
          >
            CREATE WORLD
          </button>
          {savedWorlds.length > 0 && (
            <button
              type="button"
              onClick={() => setActiveTab("load")}
              className={`flex-1 py-2.5 text-[11px] font-bold tracking-wider transition-colors ${
                activeTab === "load"
                  ? "border-b-2 border-emerald-400 text-emerald-300 bg-black/40"
                  : "text-white/60 hover:text-white"
              }`}
            >
              SAVED WORLDS ({savedWorlds.length})
            </button>
          )}
        </div>

        {activeTab === "new" ? (
          /* Create New World Form */
          <div className="w-full max-w-md space-y-4 rounded-sm border-2 border-[#3f3f46] bg-[#18181b]/90 p-5 text-left shadow-[0_18px_48px_rgba(0,0,0,0.85)] backdrop-blur-sm">
            {/* World Name */}
            <div>
              <label className="mb-1 block text-[9px] tracking-wider text-white/70">
                WORLD NAME:
              </label>
              <input
                type="text"
                value={worldName}
                maxLength={24}
                onChange={(e) => setWorldName(e.target.value)}
                className="w-full rounded-xs border border-white/20 bg-black/65 px-3 py-1.5 text-[11px] text-white focus:border-emerald-400 focus:outline-none"
              />
            </div>

            {/* Game Mode */}
            <div>
              <label className="mb-1 block text-[9px] tracking-wider text-white/70">
                GAME MODE:
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setMode("survival")}
                  className={`flex flex-col items-start rounded-xs border p-2.5 transition-all ${
                    mode === "survival"
                      ? "border-emerald-500 bg-emerald-950/50 text-emerald-300 shadow-sm"
                      : "border-white/10 bg-black/45 text-white/60 hover:bg-black/65"
                  }`}
                >
                  <span className="text-[10px] font-bold">⚔️ SURVIVAL</span>
                  <span className="text-[8px] text-white/65 mt-0.5 leading-snug">
                    Health, tools, crafting, potions, Nether & Ender Dragon
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setMode("creative")}
                  className={`flex flex-col items-start rounded-xs border p-2.5 transition-all ${
                    mode === "creative"
                      ? "border-amber-500 bg-amber-950/50 text-amber-300 shadow-sm"
                      : "border-white/10 bg-black/45 text-white/60 hover:bg-black/65"
                  }`}
                >
                  <span className="text-[10px] font-bold">🪶 CREATIVE</span>
                  <span className="text-[8px] text-white/65 mt-0.5 leading-snug">
                    Flight, instant mining, full item catalog & invincible
                  </span>
                </button>
              </div>
            </div>

            {/* World Seed */}
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="text-[9px] tracking-wider text-white/70">
                  SEED FOR WORLD GENERATOR:
                </label>
                <button
                  type="button"
                  onClick={handleRandomSeed}
                  className="text-[8px] text-emerald-400 hover:underline"
                >
                  Random Seed
                </button>
              </div>
              <input
                type="text"
                value={seedInput}
                onChange={(e) => setSeedInput(e.target.value.replace(/[^0-9]/g, ""))}
                placeholder="Leave blank for random"
                className="w-full rounded-xs border border-white/20 bg-black/65 px-3 py-1.5 text-[11px] text-white focus:border-emerald-400 focus:outline-none"
              />
            </div>

            {/* Settings Quick Bar */}
            <div className="flex items-center justify-between border-t border-white/10 pt-3 text-[9px] text-white/80">
              <div className="flex items-center gap-1.5">
                <span>CHUNKS:</span>
                {[2, 3, 4, 5].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => onUpdateSettings({ renderDistance: d })}
                    className={`rounded-xs px-1.5 py-0.5 ${
                      settings.renderDistance === d ? "bg-emerald-600 text-white" : "bg-black/40 text-white/60"
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-3">
                <label className="flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.shadows}
                    onChange={(e) => onUpdateSettings({ shadows: e.target.checked })}
                    className="accent-emerald-500"
                  />
                  <span>SHADOWS</span>
                </label>

                <label className="flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={!settings.muted}
                    onChange={(e) => onUpdateSettings({ muted: !e.target.checked })}
                    className="accent-emerald-500"
                  />
                  <span>AUDIO</span>
                </label>
              </div>
            </div>

            {/* Big Launch Button */}
            <button
              type="button"
              onClick={handleStartNewWorld}
              className="w-full rounded-xs border-2 border-emerald-400 bg-emerald-600 py-3 text-[13px] font-bold tracking-[0.16em] text-white shadow-[0_4px_0_#14532d] hover:bg-emerald-500 active:translate-y-0.5 active:shadow-[0_2px_0_#14532d]"
            >
              PLAY NEW WORLD
            </button>
          </div>
        ) : (
          /* Saved Worlds Tab */
          <div className="w-full max-w-md space-y-2 rounded-sm border-2 border-[#3f3f46] bg-[#18181b]/90 p-5 text-left shadow-[0_18px_48px_rgba(0,0,0,0.85)] backdrop-blur-sm">
            <div className="max-h-60 overflow-y-auto space-y-2 pr-1">
              {savedWorlds.map((w) => (
                <div
                  key={w.id}
                  className="flex items-center justify-between rounded-xs border border-white/15 bg-black/50 p-3 hover:border-emerald-500/50"
                >
                  <div>
                    <div className="text-[11px] font-bold text-white">{w.name}</div>
                    <div className="text-[8px] text-white/60">
                      {w.gameMode.toUpperCase()} · Seed: {w.seed}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleResumeWorld(w)}
                      className="rounded-xs border border-emerald-500 bg-emerald-600 px-3 py-1.5 text-[9px] font-bold text-white hover:bg-emerald-500"
                    >
                      PLAY
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteWorld(w.id)}
                      className="rounded-xs border border-red-700/70 bg-red-950/70 px-2 py-1.5 text-[9px] text-red-300 hover:bg-red-800 hover:text-white"
                      title="Delete Saved World"
                    >
                      ✕
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Controls Guide Footnote */}
        <div className="mt-3 max-w-lg rounded border border-white/10 bg-black/50 px-3 py-1.5 text-center text-[8px] leading-relaxed text-white/70 backdrop-blur-xs">
          <span className="font-bold text-amber-300">CONTROLS:</span> WASD Move · Shift Sneak · Ctrl Sprint · Mouse Look · Left-Click Mine/Attack · Right-Click Place/Shield/Use · 1-9 Hotbar · E Bag/Craft · F5 Camera · T Chat · F3 Debug
        </div>

        {/* Domain Attribution */}
        <div className="mt-2 flex items-center justify-center">
          <a
            href="https://wolfcraft.devs.li"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center overflow-hidden rounded-xs border border-white/15 text-[8px] font-bold tracking-wider shadow transition-transform hover:scale-105"
            title="wolfcraft.devs.li — Domain by devs.li"
          >
            <span className="bg-zinc-900/90 px-2 py-0.5 text-zinc-300">DOMAIN BY</span>
            <span className="bg-emerald-600/95 px-2 py-0.5 text-white">devs.li</span>
          </a>
        </div>
      </div>
    </div>
  );
}
