import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { PAD_GROUP_LABELS, SCALE_MAX, SCALE_MIN, type PadGroupId } from "@/lib/pad-layout";

/** Barra do editor do controle na tela: tamanho do bloco escolhido e botões de salvar/cancelar. */
export function PadEditorBar({
  selected,
  scale,
  onScale,
  onResetGroup,
  onResetAll,
  onCancel,
  onDone,
}: {
  selected: PadGroupId | null;
  scale: number;
  onScale: (scale: number) => void;
  onResetGroup: () => void;
  onResetAll: () => void;
  onCancel: () => void;
  onDone: () => void;
}) {
  return (
    <div
      role="region"
      aria-label="Editor do controle na tela"
      className="absolute left-1/2 top-1/2 z-20 w-[min(92vw,21rem)] -translate-x-1/2 -translate-y-1/2 rounded-xl border border-border bg-card/95 p-3 shadow-card"
    >
      <p className="text-sm font-medium">Editar controles</p>
      <p className="mt-1 text-xs text-muted-foreground">
        {selected
          ? `Arraste para mover. Selecionado: ${PAD_GROUP_LABELS[selected]}.`
          : "Toque num bloco e arraste para mover. Escolha um para mudar o tamanho."}
      </p>

      <div className="mt-3">
        <div className="mb-1 flex justify-between text-xs text-muted-foreground">
          <span>Tamanho do bloco</span>
          <span>{selected ? `${scale}%` : "—"}</span>
        </div>
        <Slider
          aria-label="Tamanho do bloco"
          disabled={!selected}
          min={SCALE_MIN}
          max={SCALE_MAX}
          step={5}
          value={[scale]}
          onValueChange={([v]) => v !== undefined && onScale(v)}
        />
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" variant="hero" onClick={onDone}>
          Concluir
        </Button>
        <Button size="sm" variant="secondary" onClick={onCancel}>
          Cancelar
        </Button>
        <Button size="sm" variant="ghost" disabled={!selected} onClick={onResetGroup}>
          Restaurar bloco
        </Button>
        <Button size="sm" variant="ghost" onClick={onResetAll}>
          Restaurar tudo
        </Button>
      </div>
    </div>
  );
}
