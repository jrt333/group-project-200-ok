/**
 * Same avatar source as Header: real photo when set, otherwise ui-avatars.com
 * (background 0D8ABC, white initials) for a consistent look app-wide.
 */
export function resolveUserAvatarUrl(username, photo) {
  const name = (username && String(username).trim()) || "User";
  const raw = photo != null ? String(photo).trim() : "";
  if (raw && raw !== "undefined" && raw !== "null") {
    return raw;
  }
  return `https://ui-avatars.com/api/?name=${encodeURIComponent(name)}&background=0D8ABC&color=fff&size=128`;
}
