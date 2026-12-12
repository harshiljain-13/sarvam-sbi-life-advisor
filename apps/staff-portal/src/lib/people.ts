const COLORS = ["#5B4BB0", "#2F6340", "#B4561A", "#2F4BB0", "#963A30"];
export const avatarColor = (id: number) => COLORS[(Math.abs(id) - 1 + COLORS.length) % COLORS.length];
export const initials = (name: string) => name.split(" ").map((p) => p[0]).slice(0, 2).join("");
