import { button, el, setText } from "./dom";

export interface QuestionOptions {
  /** Id treści pytania, inne dla każdego pytania na stronie. */
  id: string;
  keepLabel?: string;
  onConfirm(): void;
  onKeep(): void;
}

/** Pytanie z potwierdzeniem. Miejsce, Escape i powrót focusu należą do tego, kto pyta. */
export function createQuestion({ id, keepLabel = "Zostaw", onConfirm, onKeep }: QuestionOptions) {
  const text = el("p", "num");
  text.id = id;
  const caution = el("p", "question-warning");
  caution.id = `${id}-warning`;
  const confirm = button("btn btn-main");
  const keep = button("btn", keepLabel);
  keep.setAttribute("aria-describedby", `${id} ${caution.id}`);
  const node = el("div", "question", text, caution, el("div", "question-buttons", confirm, keep));
  node.setAttribute("role", "group");
  node.setAttribute("aria-label", "Potwierdzenie");
  confirm.addEventListener("click", onConfirm);
  keep.addEventListener("click", onKeep);
  return {
    el: node,
    show(message: string, confirmLabel: string, warning: string | null = null) {
      setText(text, message);
      setText(caution, warning ?? "");
      caution.hidden = warning === null;
      setText(confirm, confirmLabel);
    },
    /** Focus na bezpiecznej odpowiedzi. */
    focus() {
      keep.focus({ preventScroll: true });
      node.scrollIntoView({ block: "nearest" });
    },
  };
}
