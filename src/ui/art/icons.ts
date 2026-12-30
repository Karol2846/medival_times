import type { Resource } from "../../game/types";

const ink = "#4a2f2a";
const path = (d: string, color: string, width = 1.3): string =>
  `<path d="${d}" fill="${color}" stroke="${ink}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round"/>`;
const logIcon = (x: number, y: number): string =>
  path(`M${x} ${y - 3.7}H${x + 12}a3.7 3.7 0 0 1 0 7.4H${x}Z`, "#b06c35") +
  `<circle cx="${x}" cy="${y}" r="3.7" fill="#f7d79b" stroke="${ink}" stroke-width="1.3"/><circle cx="${x}" cy="${y}" r="1.3" fill="#c98f4e"/>`;

function wheat(): string {
  const grain = (x: number, y: number, angle: number): string =>
    `<ellipse cx="${x}" cy="${y}" rx="2.6" ry="4" transform="rotate(${angle} ${x} ${y})" fill="#f6b72c" stroke="${ink}" stroke-width="1.1"/>`;
  return (
    `<path d="M12 23V8" fill="none" stroke="#a8661c" stroke-width="2.4" stroke-linecap="round"/>` +
    grain(7.4, 17.2, -42) + grain(16.6, 17.2, 42) + grain(7.2, 11.4, -38) + grain(16.8, 11.4, 38) + grain(8.4, 5.8, -26) + grain(15.6, 5.8, 26) + grain(12, 4.4, 0)
  );
}

const coin = (x: number, y: number): string =>
  path(`M${x - 6.5} ${y}v3a6.5 3.2 0 0 0 13 0v-3Z`, "#d98f1c", 1.2) +
  `<ellipse cx="${x}" cy="${y}" rx="6.5" ry="3.2" fill="#ffd44d" stroke="${ink}" stroke-width="1.2"/>`;

const icons: Record<Resource, string> = {
  wood: logIcon(5, 17.6) + logIcon(8, 10.4),
  stone:
    path("M2 18.5L4.5 9L11 4L18.5 6.5L22 14L20 20.5H4.5Z", "#a9adb8") +
    `<path d="M4.5 9L11 4L18.5 6.5L12.5 11Z" fill="#eceff3"/><path d="M12.5 11L18.5 6.5L22 14L20 20.5H13.5Z" fill="#7b7f8d"/>` +
    path("M2 18.5L4.5 9L11 4L18.5 6.5L22 14L20 20.5H4.5Z", "none"),
  food: wheat(),
  gold: coin(9, 17) + coin(9, 13) + coin(9, 9) + `<circle cx="16.6" cy="15.6" r="5.6" fill="#ffd44d" stroke="${ink}" stroke-width="1.3"/><circle cx="16.6" cy="15.6" r="2.8" fill="none" stroke="#d98f1c" stroke-width="1.5"/>`,
};

export const resourceIcon = (resource: Resource): string => icons[resource];
