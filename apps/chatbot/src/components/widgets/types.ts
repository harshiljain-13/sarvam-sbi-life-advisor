import type { Lang, UserTurn, Widget } from "@/lib/types";

export type WidgetProps<K extends Widget["kind"]> = {
  widget: Extract<Widget, { kind: K }>;
  lang: Lang;
  sid: string;
  active: boolean;
  onAnswer: (turn: UserTurn, label: string, silent?: boolean) => void;
};
