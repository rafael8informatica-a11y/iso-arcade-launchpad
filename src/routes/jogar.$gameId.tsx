import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Download,
  Eye,
  EyeOff,
  FolderOpen,
  Maximize,
  Pause,
  Play,
  Settings,
  Upload,
  X,
  Move,
} from "lucide-react";
import { toast } from "sonner";

import { BootDiagnostic } from "@/components/emu/BootDiagnostic";
import { PadEditorBar } from "@/components/emu/PadEditorBar";
import { VirtualPad } from "@/components/emu/VirtualPad";
import { Button } from "@/components/ui/button";
import { useConnectedGamepads, useGamepadInput } from "@/hooks/use-gamepad";
import { diagnoseBootFailure, type BootDiagnosis, type DiagnosticAction } from "@/lib/diagnostics";
import {
  emulator,
  getNativeDeviceInfo,
  isNativeCore,
  pickNativeBios,
  pickNativeIsos,
  type IsoSource,
} from "@/lib/emulator";
import {
  getBios,
  getGameSettings,
  getIsoSource,
  ISO_ACCEPT,
  markPlayed,
  relinkIso,
  relinkNativeIso,
  setBiosName,
  setGameOverride,
  updateSettings,
  useGames,
  useGameSettings,
} from "@/lib/library";
import {
  defaultPadLayout,
  moveGroup,
  resetGroup,
  scaleGroup,
  type PadGroupId,
  type PadLayout,
} from "@/lib/pad-layout";
import {
  COMPAT_OVERRIDE,
  createLowFpsDetector,
  isOverheating,
  suggestLighter,
  type LighterSuggestion,
} from "@/lib/performance";
import {
  AUTO_SLOT,
  formatSavedAt,
  getSaveSlots,
  MANUAL_SLOTS,
  recordSave,
  useSaveSlots,
  type SaveKind,
} from "@/lib/saves";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/jogar/$gameId")({
  head: () => ({
    meta: [
      { title: "Jogando — NEBULA·2" },
      { name: "description", content: "Tela de jogo do emulador NEBULA·2 com controle virtual." },
      { property: "og:title", content: "Jogando — NEBULA·2" },
      { property: "og:description", content: "Tela de jogo do emulador NEBULA·2." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PlayerPage,
});

const ASPECT_CLASS = {
  "4:3": "aspect-[4/3] h-full max-w-full",
  "16:9": "aspect-video h-full max-w-full",
  stretch: "h-full w-full",
} as const;

function PlayerPage() {
  const { gameId } = Route.useParams();
  const navigate = useNavigate();
  const games = useGames();
  // Global + ajustes próprios deste jogo.
  const settings = useGameSettings(gameId);
  const game = games.find((g) => g.id === gameId);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [file, setFile] = useState<IsoSource | null>(null);
  const [status, setStatus] = useState("Preparando…");
  const [fps, setFps] = useState(0);
  const [paused, setPaused] = useState(false);
  const [slot, setSlot] = useState(1);
  const [failure, setFailure] = useState<BootDiagnosis | null>(null);
  const [attempt, setAttempt] = useState(0);
  // Aviso de desempenho: jogo lento ("fps") ou aparelho esquentando ("heat"), com um ajuste mais leve.
  const [perfHint, setPerfHint] = useState<{ reason: "fps" | "heat"; suggestion: LighterSuggestion } | null>(null);
  const heatWarned = useRef(false);
  const saves = useSaveSlots(gameId);
  const slotInfo = saves[String(slot)];

  // Controle na tela: some sozinho com um gamepad físico (se a opção estiver ligada),
  // e o botão do olho vale como escolha manual até o gamepad conectar/desconectar.
  const hasGamepad = useConnectedGamepads().length > 0;
  const autoHidePad = settings.hidePadOnGamepad && hasGamepad;
  const [padOverride, setPadOverride] = useState<boolean | null>(null);
  useEffect(() => setPadOverride(null), [autoHidePad]);
  const padVisible = padOverride ?? !autoHidePad;

  useGamepadInput(!paused && !failure, settings.deadzone, settings.gamepadMap);

  // Editor do controle na tela: mexe num rascunho e só grava ao concluir.
  const [editingPad, setEditingPad] = useState(false);
  const [layoutDraft, setLayoutDraft] = useState<PadLayout>(settings.padLayout);
  const [selectedGroup, setSelectedGroup] = useState<PadGroupId | null>(null);
  const startEditingPad = () => {
    setLayoutDraft(settings.padLayout);
    setSelectedGroup(null);
    setEditingPad(true);
  };
  const finishEditingPad = (save: boolean) => {
    if (save) {
      updateSettings({ padLayout: layoutDraft });
      toast.success("Controles salvos");
    }
    setEditingPad(false);
    setSelectedGroup(null);
  };

  useEffect(() => {
    setFile(getIsoSource(gameId));
  }, [gameId, game?.uri]);

  useEffect(() => {
    if (!file || !canvasRef.current) return;
    const canvas = canvasRef.current;
    // Lido na hora de ligar: pega o que foi mudado nas configurações deste jogo.
    const effective = getGameSettings(gameId);
    const biosName = getBios()?.name ?? effective.biosName;

    setFailure(null);
    setPerfHint(null);
    heatWarned.current = false;
    setStatus("Preparando…");
    setFps(0);

    // No APK o núcleo não liga sem BIOS: avisa antes, em vez de deixar a tela preta.
    if (isNativeCore && !biosName) {
      setFailure(diagnoseBootFailure(null, { renderer: effective.renderer, hasBios: false }));
      return;
    }

    const started = Date.now();
    let cancelled = false;
    let reported = false;
    const fail = (message?: string | null) => {
      if (cancelled || reported) return;
      reported = true;
      setFailure(diagnoseBootFailure(message, { renderer: effective.renderer, hasBios: Boolean(biosName) }));
    };

    // No APK o jogo é desenhado pelo núcleo, não pelo canvas: manter 640×480 poupa memória de vídeo.
    // No navegador (demonstração) o canvas acompanha a resolução, até 3x.
    const canvasScale = isNativeCore ? 1 : Math.min(3, Number(effective.resolution));
    canvas.width = 640 * canvasScale;
    canvas.height = 480 * canvasScale;

    // Jogo lento: depois de alguns segundos abaixo de 25 FPS, sugere um passo mais leve só para este jogo.
    const lighter = suggestLighter(effective);
    const detector = lighter ? createLowFpsDetector() : null;
    // Retoma do salvamento automático assim que o jogo começa a render.
    let autoLoadPending = effective.autoLoad && getSaveSlots(gameId)[String(AUTO_SLOT)] !== undefined;
    const onFps = (value: number) => {
      setFps(value);
      if (value > 0 && autoLoadPending) {
        autoLoadPending = false;
        window.setTimeout(() => {
          if (cancelled) return;
          emulator
            .loadState(AUTO_SLOT)
            .then(() => toast.success("Continuando de onde você parou"))
            .catch(() => toast.info("Não encontrei o salvamento automático deste jogo"));
        }, 1500);
      }
      if (lighter && detector?.push(value) && !cancelled) setPerfHint({ reason: "fps", suggestion: lighter });
    };

    void emulator
      .boot({
        canvas,
        iso: file,
        bios: getBios(),
        settings: effective,
        onStatus: setStatus,
        onFps,
        onError: fail,
      })
      .catch((err: unknown) => fail(err instanceof Error ? err.message : String(err)));
    markPlayed(gameId);
    void getNativeDeviceInfo().then((info) => {
      if (info?.powerSave && !cancelled) {
        toast.info("A economia de bateria do Android está ligada. O jogo pode ficar mais lento.");
      }
    });
    // Partida sempre em tela cheia (no APK o Android já esconde as barras).
    if (!isNativeCore) {
      void goFullscreen();
      const retry = () => void goFullscreen();
      window.addEventListener("pointerdown", retry, { once: true });
    }
    return () => {
      cancelled = true;
      if (!isNativeCore && document.fullscreenElement) void document.exitFullscreen().catch(() => {});
      emulator.stop();
      markPlayed(gameId, Math.round((Date.now() - started) / 60000));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file, gameId, attempt]);

  const handleDiagnosticAction = (action: DiagnosticAction) => {
    if (action.type === "retry") {
      setAttempt((n) => n + 1);
    } else if (action.type === "compat") {
      // Só este jogo passa para o modo compatível; o resto do app continua com os atalhos de velocidade.
      setGameOverride(gameId, COMPAT_OVERRIDE);
      toast.success("Modo compatível ligado para este jogo");
      setAttempt((n) => n + 1);
    } else if (action.type === "renderer") {
      // Só este jogo muda de renderizador; o global fica como está.
      setGameOverride(gameId, { renderer: action.renderer });
      toast.success(`Este jogo agora usa ${action.renderer === "opengl" ? "OpenGL" : action.renderer === "vulkan" ? "Vulkan" : "Software"}`);
      setAttempt((n) => n + 1);
    } else if (action.type === "bios") {
      if (!isNativeCore) {
        void navigate({ to: "/configuracoes" });
        return;
      }
      pickNativeBios()
        .then((bios) => {
          if (!bios) return;
          setBiosName(bios.name);
          toast.success(bios.description ? `BIOS pronta: ${bios.description}` : "BIOS pronta");
          setAttempt((n) => n + 1);
        })
        .catch((err: unknown) => toast.error(err instanceof Error ? err.message : String(err)));
    }
  };

  const saveSlot = async (n: number, kind: SaveKind, quiet = false) => {
    try {
      await emulator.saveState(n);
      recordSave(gameId, n, kind);
      if (!quiet) toast.success(kind === "auto" ? "Salvo no slot Auto" : `Estado salvo no slot ${n}`);
      return true;
    } catch (err) {
      if (!quiet) toast.error(err instanceof Error ? err.message : `Não deu para salvar no slot ${n}`);
      return false;
    }
  };

  const playing = fps > 0 && !failure;

  /** Sai do jogo, salvando antes no slot Auto quando pedido. */
  const exitGame = async (save: boolean) => {
    if (save && playing) await saveSlot(AUTO_SLOT, "auto", true);
    void navigate({ to: "/" });
  };

  // Salvamento automático a cada N minutos, só enquanto o jogo está rodando.
  useEffect(() => {
    const minutes = Number(settings.autoSaveMinutes);
    if (!playing || paused || !minutes) return;
    const id = window.setInterval(() => void saveSlot(AUTO_SLOT, "auto", true), minutes * 60_000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, paused, settings.autoSaveMinutes, gameId]);

  // App foi para segundo plano (o Android pode encerrar depois): salva e pausa para poupar bateria e calor.
  const latest = useRef({
    playing,
    paused,
    autoSave: settings.autoSaveOnExit,
    pauseInBackground: settings.pauseInBackground,
  });
  latest.current = {
    playing,
    paused,
    autoSave: settings.autoSaveOnExit,
    pauseInBackground: settings.pauseInBackground,
  };
  useEffect(() => {
    const onHidden = () => {
      if (document.visibilityState !== "hidden" || !latest.current.playing) return;
      if (latest.current.autoSave) void saveSlot(AUTO_SLOT, "auto", true);
      if (latest.current.pauseInBackground && !latest.current.paused) {
        emulator.pause();
        setPaused(true);
      }
    };
    document.addEventListener("visibilitychange", onHidden);
    return () => document.removeEventListener("visibilitychange", onHidden);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameId]);

  // Aparelho esquentando: o Android já reduz a velocidade sozinho. Sugere aliviar este jogo antes disso.
  useEffect(() => {
    if (!isNativeCore || !playing || paused || !settings.thermalGuard) return;
    const id = window.setInterval(() => {
      void getNativeDeviceInfo().then((info) => {
        if (!info || heatWarned.current || !isOverheating(info.thermal)) return;
        const suggestion = suggestLighter(getGameSettings(gameId));
        if (!suggestion) return;
        heatWarned.current = true;
        setPerfHint((current) => current ?? { reason: "heat", suggestion });
      });
    }, 15_000);
    return () => window.clearInterval(id);
  }, [playing, paused, settings.thermalGuard, gameId]);

  const togglePause = () => {
    if (paused) emulator.resume();
    else emulator.pause();
    setPaused(!paused);
  };

  const goFullscreen = async () => {
    try {
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
      const o = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
      await o.lock?.("landscape");
    } catch {
      /* nem todo navegador permite */
    }
  };

  if (games.length > 0 && !game) {
    return (
      <CenterMessage title="Jogo não encontrado">
        <Button asChild>
          <Link to="/">Voltar à biblioteca</Link>
        </Button>
      </CenterMessage>
    );
  }

  if (!file) {
    return (
      <CenterMessage
        title={game?.title ?? "Carregando…"}
        text="Selecione o arquivo da ISO novamente para começar a jogar nesta sessão."
      >
        <label className="inline-flex">
          <input
            type="file"
            accept={ISO_ACCEPT}
            hidden
            onClick={(e) => {
              if (!isNativeCore) return;
              e.preventDefault();
              void pickNativeIsos(false)
                .then(([picked]) => {
                  if (picked) relinkNativeIso(gameId, picked.uri);
                })
                .catch((err: unknown) => toast.error(String(err instanceof Error ? err.message : err)));
            }}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) {
                relinkIso(gameId, f);
                setFile(f);
              }
            }}
          />
          <span className="inline-flex h-12 cursor-pointer items-center gap-2 rounded-lg bg-primary px-6 font-display uppercase tracking-wider text-primary-foreground glow">
            <FolderOpen className="size-5" /> Escolher ISO
          </span>
        </label>
        <Button variant="ghost" asChild>
          <Link to="/">Voltar</Link>
        </Button>
      </CenterMessage>
    );
  }

  return (
    <div className={cn("fixed inset-0 overflow-hidden", isNativeCore ? "bg-transparent" : "bg-screen")}>
      {/* Tela do jogo */}
      <div className="absolute inset-0 flex items-center justify-center">
        {/* No APK o jogo aparece por trás da página (tela nativa); o canvas fica transparente. */}
        <canvas
          ref={canvasRef}
          className={cn("object-contain", isNativeCore ? "bg-transparent" : "bg-screen", ASPECT_CLASS[settings.aspect])}
        />
      </div>

      {/* Barra superior */}
      <div className="absolute inset-x-0 top-0 flex items-center justify-between gap-2 bg-gradient-to-b from-background/80 to-transparent px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <Button variant="glass" size="icon" aria-label="Pausar" onClick={togglePause}>
            {paused ? <Play /> : <Pause />}
          </Button>
          <div className="min-w-0">
            <p className="truncate font-display text-sm">{game?.title}</p>
            <p className="truncate text-[11px] text-muted-foreground">{status}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {settings.showFps && (
            <span className="rounded-md bg-background/60 px-2 py-1 font-display text-xs text-success">
              {fps} FPS
            </span>
          )}
          <Button
            variant="glass"
            size="icon"
            aria-label={padVisible ? "Esconder controle" : "Mostrar controle"}
            onClick={() => setPadOverride(!padVisible)}
          >
            {padVisible ? <EyeOff /> : <Eye />}
          </Button>
          <Button variant="glass" size="icon" aria-label="Tela cheia" onClick={goFullscreen}>
            <Maximize />
          </Button>
        </div>
      </div>

      {((padVisible && !paused && !failure) || editingPad) && (
        <VirtualPad
          opacity={settings.padOpacity}
          scale={settings.padScale}
          vibration={settings.vibration}
          layout={editingPad ? layoutDraft : settings.padLayout}
          editing={editingPad}
          selected={selectedGroup}
          onSelect={setSelectedGroup}
          onMove={(id, dx, dy) => setLayoutDraft((l) => moveGroup(l, id, dx, dy))}
        />
      )}
      {editingPad && (
        <PadEditorBar
          selected={selectedGroup}
          scale={selectedGroup ? layoutDraft[selectedGroup].scale : 100}
          onScale={(v) => selectedGroup && setLayoutDraft((l) => scaleGroup(l, selectedGroup, v))}
          onResetGroup={() => selectedGroup && setLayoutDraft((l) => resetGroup(l, selectedGroup))}
          onResetAll={() => setLayoutDraft(defaultPadLayout)}
          onCancel={() => finishEditingPad(false)}
          onDone={() => finishEditingPad(true)}
        />
      )}

      {perfHint && !paused && !failure && (
        <div
          role="status"
          className="absolute left-0 right-0 top-16 z-10 mx-auto w-[min(92vw,26rem)] rounded-xl border border-border bg-card/95 p-3 shadow-card"
        >
          <p className="text-sm font-medium">
            {perfHint.reason === "heat" ? "O aparelho está esquentando" : "Está rodando devagar"}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {perfHint.reason === "heat"
              ? "Para ele não reduzir a velocidade sozinho, dá para aliviar só este jogo: "
              : "Dá para aliviar só este jogo: "}
            {perfHint.suggestion.message}. Vale a partir da próxima vez que ele abrir.
          </p>
          <div className="mt-3 flex gap-2">
            <Button
              size="sm"
              variant="hero"
              onClick={() => {
                setGameOverride(gameId, perfHint.suggestion.patch);
                toast.success("Ajuste guardado para este jogo");
                setPerfHint(null);
              }}
            >
              Aplicar
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setPerfHint(null)}>
              Agora não
            </Button>
          </div>
        </div>
      )}

      {failure && <BootDiagnostic diagnosis={failure} onAction={handleDiagnosticAction} />}

      {/* Menu de pausa */}
      {paused && !editingPad && (
        <div className="absolute inset-0 z-20 grid place-items-center bg-background/80 p-4 backdrop-blur-sm animate-in fade-in">
          <div className="max-h-full w-full max-w-sm overflow-y-auto rounded-2xl border border-border bg-card p-5 shadow-card">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-xl font-semibold tracking-wide">Pausado</h2>
              <button aria-label="Fechar" onClick={togglePause} className="text-muted-foreground hover:text-foreground">
                <X className="size-5" />
              </button>
            </div>

            <div className="mb-4">
              <p className="mb-2 text-xs uppercase tracking-widest text-muted-foreground">Slot de save</p>
              <div className="grid grid-cols-5 gap-2">
                {[...MANUAL_SLOTS, AUTO_SLOT].map((n) => (
                  <button
                    key={n}
                    aria-pressed={slot === n}
                    onClick={() => setSlot(n)}
                    className={cn(
                      "flex h-12 flex-col items-center justify-center gap-1 rounded-md border font-display text-sm leading-none transition-colors",
                      slot === n ? "border-primary bg-primary/20 text-primary" : "border-border hover:bg-accent",
                    )}
                  >
                    {n === AUTO_SLOT ? "Auto" : n}
                    <span
                      aria-hidden
                      className={cn("size-1.5 rounded-full", saves[String(n)] ? "bg-primary" : "bg-transparent")}
                    />
                  </button>
                ))}
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                {slot === AUTO_SLOT ? "Auto" : `Slot ${slot}`} ·{" "}
                {slotInfo ? `salvo ${formatSavedAt(slotInfo.savedAt)}` : "sem registro de save"}
              </p>
            </div>

            <div className="grid gap-2">
              <Button variant="hero" size="lg" onClick={togglePause}>
                <Play /> Continuar
              </Button>
              <div className="grid grid-cols-2 gap-2">
                <Button
                  variant="secondary"
                  onClick={async () => {
                    const info = saves[String(slot)];
                    if (
                      info &&
                      slot !== AUTO_SLOT &&
                      !window.confirm(`Sobrescrever o slot ${slot} (salvo ${formatSavedAt(info.savedAt)})?`)
                    ) {
                      return;
                    }
                    await saveSlot(slot, slot === AUTO_SLOT ? "auto" : "manual");
                  }}
                >
                  <Download /> Salvar
                </Button>
                <Button
                  variant="secondary"
                  onClick={async () => {
                    try {
                      await emulator.loadState(slot);
                      toast.success(slot === AUTO_SLOT ? "Slot Auto carregado" : `Slot ${slot} carregado`);
                    } catch (err) {
                      toast.error(err instanceof Error ? err.message : `O slot ${slot === AUTO_SLOT ? "Auto" : slot} está vazio`);
                    }
                  }}
                >
                  <Upload /> Carregar
                </Button>
              </div>
              <Button variant="secondary" onClick={startEditingPad}>
                <Move /> Editar controles na tela
              </Button>
              <Button variant="secondary" asChild>
                <Link to="/configuracoes">
                  <Settings /> Configurações
                </Link>
              </Button>
              <Button variant="secondary" onClick={() => void exitGame(true)}>
                <Download /> Salvar e sair
              </Button>
              <Button variant="ghost" className="text-destructive" onClick={() => void exitGame(settings.autoSaveOnExit)}>
                <ArrowLeft /> Sair do jogo
              </Button>
              <p className="text-center text-[11px] text-muted-foreground">
                Salvar ao sair: {settings.autoSaveOnExit ? "ligado" : "desligado"}
                {Number(settings.autoSaveMinutes) > 0 ? ` · autosave a cada ${settings.autoSaveMinutes} min` : ""}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function CenterMessage({ title, text, children }: { title: string; text?: string; children?: React.ReactNode }) {
  return (
    <div className="grid min-h-screen place-items-center bg-background bg-grid px-4">
      <div className="max-w-sm text-center">
        <h1 className="text-2xl font-semibold">{title}</h1>
        {text && <p className="mt-2 text-sm text-muted-foreground">{text}</p>}
        <div className="mt-6 flex flex-col items-center gap-2">{children}</div>
      </div>
    </div>
  );
}
