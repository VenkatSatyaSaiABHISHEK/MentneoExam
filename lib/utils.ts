import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  if (hours === 0) return `${remainingMinutes} mins`;
  if (remainingMinutes === 0) return `${hours} hr${hours > 1 ? "s" : ""}`;
  return `${hours} hr ${remainingMinutes} mins`;
}

export function formatTimeRemaining(seconds: number): string {
  if (seconds <= 0) return "00:00:00";
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, "")
    .replace(/[\s_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * Append the student's unique registration ID (`sid`) to an exam route if not already present.
 */
export function appendStudentIdToUrl(url: string, sid?: string | null): string {
  if (!sid) return url;
  const [path, query = ""] = url.split("?");
  const params = new URLSearchParams(query);
  if (!params.get("sid")) {
    params.set("sid", sid);
  }
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
}

/**
 * Returns true only when an emergency announcement contains a real message
 * (ignoring empty strings or placeholder values like "None", "null", "N/A").
 */
export function isValidAnnouncement(msg?: string | null): msg is string {
  if (!msg) return false;
  const normalized = msg.trim().toLowerCase();
  return normalized.length > 0 && normalized !== "none" && normalized !== "null" && normalized !== "n/a" && normalized !== "na";
}

