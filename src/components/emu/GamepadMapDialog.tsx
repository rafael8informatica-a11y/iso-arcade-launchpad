import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useConnectedGamepads } from "@/hooks/use-gamepad";
import type { PadButton } from "@/lib/emulator";
import {
  assignButton,
  effectiveButtonMap,
  GAMEPAD_BUTTON_MAP,
  listenForButtonPress,
  PHYSICAL_BUTTON_NAMES,
  PS2_BUTTON_NAMES,
} from "@/lib/gamepad";
import { updateSettings, useSettings } from "@/lib/library";

const LISTEN_TIMEOUT_MS = 10_000;

/** Tela para trocar quais botões do controle físico fazem o quê no PS2. */
export function GamepadMapDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const settings = useSettings();
  const pads = useConnectedGamepads();
  const [learning, setLearning] = useState<PadButton | null>(null);
  const customized = Object.keys(settings.gamepadMap).length > 0;

  // Quais botões físicos controlam cada botão do PS2 hoje.
  const sources = new Map<PadButton, string[]>();
  for (const [index, button] of effectiveButtonMap(settings.gamepadMap)) {
    sources.set(button, [...(sources.get(button) ?? []), PHYSICAL_BUTTON_NAMES[index] ?? `Botão ${index}`]);
  }

  // Espera o próximo botão apertado; desiste sozinho depois de 10 segundos.
  useEffect(() => {
    if (!learning) return;
    const target = learning;
    const stop = listenForButtonPress({
      onPress: (index) => {
        updateSettings({ gamepadMap: assignButton(settings.gamepadMap, index, target) });
        toast.success(`${PHYSICAL_BUTTON_NAMES[index] ?? `Botão ${index}`} agora é ${PS2_BUTTON_NAMES[target]}`);
        setLearning(null);
      },
    });
    const timer = window.setTimeout(() => {
      setLearning(null);
      toast.info("Não detectei nenhum botão. Tente de novo.");
    }, LISTEN_TIMEOUT_MS);
    return () => {
      stop();
      window.clearTimeout(timer);
    };
    // settings.gamepadMap só é lido no momento do aperto
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [learning]);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setLearning(null);
        onOpenChange(next);
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Botões do controle</DialogTitle>
          <DialogDescription>
            {pads.length === 0
              ? "Conecte um controle e aperte um botão nele para poder trocar."
              : "Toque em Trocar e aperte, no controle, o botão que deve fazer essa função. Se ele já fazia outra, os dois trocam de lugar."}
          </DialogDescription>
        </DialogHeader>

        <ul className="divide-y divide-border">
          {GAMEPAD_BUTTON_MAP.map(([, button]) => (
            <li key={button} className="flex items-center justify-between gap-3 py-2">
              <div className="min-w-0">
                <p className="text-sm font-medium">{PS2_BUTTON_NAMES[button]}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {learning === button ? "Aperte um botão no controle…" : (sources.get(button) ?? ["—"]).join(" + ")}
                </p>
              </div>
              <Button
                size="sm"
                variant={learning === button ? "hero" : "secondary"}
                disabled={pads.length === 0}
                onClick={() => setLearning(learning === button ? null : button)}
              >
                {learning === button ? "Cancelar" : "Trocar"}
              </Button>
            </li>
          ))}
        </ul>

        <DialogFooter className="gap-2 sm:justify-between">
          <Button
            variant="ghost"
            disabled={!customized}
            onClick={() => {
              updateSettings({ gamepadMap: {} });
              toast.success("Botões do controle voltaram ao padrão");
            }}
          >
            Restaurar padrão
          </Button>
          <DialogClose asChild>
            <Button variant="secondary">Fechar</Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
