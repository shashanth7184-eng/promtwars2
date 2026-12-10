export function isEmail(v) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v || "").trim());
}

export function passwordErrors(pw) {
  const errors = [];
  if (!pw || pw.length < 8) errors.push("Password must be at least 8 characters.");
  if (!/[A-Za-z]/.test(pw || "")) errors.push("Password must contain at least one letter.");
  if (!/\d/.test(pw || "")) errors.push("Password must contain at least one number.");
  return errors;
}

export function required(v, label) {
  return String(v ?? "").trim() === "" ? `${label} is required.` : null;
}

export function nonNegInt(v, label) {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || !Number.isInteger(n)) return `${label} must be a whole number of 0 or more.`;
  return null;
}

export function positiveInt(v, label) {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0 || !Number.isInteger(n)) return `${label} must be a whole number greater than 0.`;
  return null;
}

export function latLngErrors(lat, lng) {
  const errors = [];
  const a = Number(lat), o = Number(lng);
  if (!Number.isFinite(a) || a < -90 || a > 90) errors.push("Latitude must be between -90 and 90.");
  if (!Number.isFinite(o) || o < -180 || o > 180) errors.push("Longitude must be between -180 and 180.");
  return errors;
}

export function escapeHtml(v) {
  return String(v ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
