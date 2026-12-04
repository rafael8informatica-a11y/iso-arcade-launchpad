import type { GameOverridePatch, Settings } from "./library";

export const performanceProfiles = {
  light: { resolution: "1", eeCycleRate: "-1", frameSkip: 0 },
  balanced: { resolution: "2", eeCycleRate: "0", frameSkip: 0 },
  quality: { resolution: "3", eeCycleRate: "0", frameSkip: 0 },
  /** ~4K (6x). Só para aparelhos topo de linha. */
  ultra: { resolution: "6", eeCycleRate: "0", frameSkip: 0 },
  /** Precisão antes de velocidade: para jogos que travam, bugam ou não abrem. */
  compat: { resolution: "2", eeCycleRate: "0", frameSkip: 0 },
} as const;

export type PerformanceProfile = keyof typeof performanceProfiles;

export const PROFILE_LABELS: Record<PerformanceProfile, string> = {
  light: "Mais leve",
  balanced: "Equilibrado",
  quality: "Mais nitidez",
  ultra: "Realista 4K",
  compat: "Compatível",
};

const NEUTRAL_VISUALS = {
  blending: "core",
  texturePreloading: "core",
  anisotropy: "core",
  fxaa: false,
  sharpening: 0,
  colorBoost: "off",
} as const;

/** Cada perfil também zera os ajustes de imagem, para trocar de perfil não deixar sobras do anterior. */
const PROFILE_VISUALS: Record<PerformanceProfile, Partial<Settings>> = {
  light: { ...NEUTRAL_VISUALS, blending: "0", texturePreloading: "1" },
  balanced: NEUTRAL_VISUALS,
  quality: NEUTRAL_VISUALS,
  ultra: { blending: "3", texturePreloading: "2", anisotropy: "16", fxaa: false, sharpening: 40, colorBoost: "soft" },
  compat: { ...NEUTRAL_VISUALS, blending: "3", texturePreloading: "2" },
};

/** Atalhos de velocidade ligados nos perfis normais e desligados no Compatível (eles são a causa mais comum de jogo bugado). */
const FAST_FLAGS = { speedHacks: true, mtvu: true, skipDuplicateFrames: true, fastCdvd: false, vsync: false } as const;
const SAFE_FLAGS = { speedHacks: false, mtvu: false, skipDuplicateFrames: false, fastCdvd: false, vsync: false } as const;

export function performancePatch(profile: PerformanceProfile): Partial<Settings> {
  return {
    ...performanceProfiles[profile],
    ...PROFILE_VISUALS[profile],
    renderer: "vulkan",
    ...(profile === "compat" ? SAFE_FLAGS : FAST_FLAGS),
  };
}

/** O mesmo modo compatível, mas só para um jogo (o resto do app continua rápido). */
export const COMPAT_OVERRIDE: GameOverridePatch = {
  speedHacks: false,
  mtvu: false,
  fastCdvd: false,
  skipDuplicateFrames: false,
  eeCycleRate: "0",
  frameSkip: 0,
  blending: "3",
  texturePreloading: "2",
};

export function isGameFile(name: string): boolean {
  return /\.(iso|bin|chd|cso|img|gz)$/i.test(name);
}

// ---------------------------------------------------------------------------------------
// Sugestão de perfil para o aparelho
// ---------------------------------------------------------------------------------------

export type DeviceInfo = { cores: number | null; memoryGb: number | null };

/** Memória e núcleos como o Android informa (mais exatos que a estimativa do WebView). */
export function deviceFromNative(info: { cores: number; memoryMb: number }): DeviceInfo {
  return {
    cores: info.cores > 0 ? info.cores : null,
    memoryGb: info.memoryMb > 0 ? Math.round((info.memoryMb / 1024) * 10) / 10 : null,
  };
}

/** Nível "moderado" do Android: o aparelho já começou a reduzir a velocidade sozinho. */
export const THERMAL_MODERATE = 2;
export function isOverheating(thermal: number): boolean {
  return thermal >= THERMAL_MODERATE;
}

type NavigatorLike = { hardwareConcurrency?: number; deviceMemory?: number };

/** Lê núcleos e memória que o WebView informa. É uma estimativa: não enxerga a GPU. */
export function detectDevice(nav?: NavigatorLike): DeviceInfo {
  const n: NavigatorLike = nav ?? (typeof navigator !== "undefined" ? (navigator as NavigatorLike) : {});
  const positive = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null);
  return { cores: positive(n.hardwareConcurrency), memoryGb: positive(n.deviceMemory) };
}

/** Nunca sugere 4K sozinho: esse perfil é escolha do usuário. */
export function suggestProfile(device: DeviceInfo): Exclude<PerformanceProfile, "ultra" | "compat"> {
  const { cores, memoryGb } = device;
  // Os limites deixam folga: um aparelho de "4 GB" informa ~3,7 e um de "8 GB" informa ~7,5 de memória.
  if ((memoryGb !== null && memoryGb < 3.5) || (cores !== null && cores <= 4)) return "light";
  // O WebView limita deviceMemory a 8, então 8 significa "8 GB ou mais".
  if (memoryGb !== null && memoryGb >= 7 && cores !== null && cores >= 8) return "quality";
  return "balanced";
}

// ---------------------------------------------------------------------------------------
// Aviso de FPS baixo durante o jogo
// ---------------------------------------------------------------------------------------

/**
 * Recebe uma leitura de FPS por segundo. Avisa uma única vez, quando o FPS fica abaixo do limite
 * por vários segundos seguidos, depois de um tempo de aquecimento (carregamentos não contam).
 */
export function createLowFpsDetector({ threshold = 25, warmup = 15, seconds = 8 } = {}) {
  let samples = 0;
  let low = 0;
  let fired = false;
  return {
    push(fps: number): boolean {
      if (fired) return false;
      if (!(fps > 0)) {
        low = 0; // 0 = carregando ou pausado
        return false;
      }
      samples += 1;
      if (samples <= warmup) return false;
      low = fps < threshold ? low + 1 : 0;
      if (low >= seconds) {
        fired = true;
        return true;
      }
      return false;
    },
  };
}

export type LighterSuggestion = { patch: GameOverridePatch; message: string };

/** O próximo passo mais barato para aliviar um jogo lento, ou null se já está no mínimo. */
export function suggestLighter(s: Pick<Settings, "resolution" | "eeCycleRate" | "frameSkip">): LighterSuggestion | null {
  const res = Number(s.resolution);
  if (res > 1) {
    const next = Math.max(1, Math.ceil(res / 2));
    return { patch: { resolution: String(next) as Settings["resolution"] }, message: `resolução ${res}x → ${next}x` };
  }
  const ee = Number(s.eeCycleRate);
  if (ee > -1) {
    const next = ee > 0 ? "0" : "-1";
    return { patch: { eeCycleRate: next }, message: `velocidade do EE ${next === "0" ? "100%" : "75%"}` };
  }
  if (s.frameSkip < 1) return { patch: { frameSkip: 1 }, message: "pular 1 quadro" };
  return null;
}
