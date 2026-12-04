import { Switch } from "@/components/ui/switch";
import { GAME_FIXES, type GameFixId } from "@/lib/library";
import { GAME_FIX_INFO } from "@/lib/options";

/** Lista de correções de compatibilidade, uma chave para cada. Usada nas configurações e por jogo. */
export function GameFixList({
  value,
  onChange,
}: {
  value: readonly GameFixId[];
  onChange: (next: GameFixId[]) => void;
}) {
  return (
    <ul className="divide-y divide-border">
      {GAME_FIXES.map((id) => {
        const info = GAME_FIX_INFO[id];
        const on = value.includes(id);
        return (
          <li key={id} className="flex items-center justify-between gap-3 py-2.5">
            <div className="min-w-0">
              <p className="text-sm font-medium">{info.label}</p>
              <p className="text-xs text-muted-foreground">{info.hint}</p>
            </div>
            <Switch
              aria-label={info.label}
              checked={on}
              onCheckedChange={(checked) => onChange(GAME_FIXES.filter((f) => (f === id ? checked : value.includes(f))))}
            />
          </li>
        );
      })}
    </ul>
  );
}
