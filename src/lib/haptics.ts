// Хаптики. navigator.vibrate на iOS не работает, поэтому на iPhone (Safari 18+)
// используем трюк с нативным переключателем <input type="checkbox" switch>, который даёт тактильный отклик.

let switchLabel: HTMLLabelElement | null = null;

function iosTick() {
  if (!switchLabel) {
    const input = document.createElement("input");
    input.type = "checkbox";
    input.setAttribute("switch", "");
    input.id = "__haptic";
    input.style.display = "none";
    switchLabel = document.createElement("label");
    switchLabel.htmlFor = "__haptic";
    switchLabel.style.display = "none";
    document.body.append(input, switchLabel);
  }
  switchLabel.click();
}

export function haptic(kind: "light" | "heavy" = "light") {
  try {
    if ("vibrate" in navigator && typeof navigator.vibrate === "function") {
      if (navigator.vibrate(kind === "heavy" ? [30, 40, 60] : 12)) return;
    }
    iosTick();
    if (kind === "heavy") setTimeout(iosTick, 90);
  } catch {
    /* без хаптиков */
  }
}
