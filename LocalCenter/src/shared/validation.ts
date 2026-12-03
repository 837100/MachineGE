import type { DatabaseSettings, MemberInput } from "./types";

export function validateSettings(settings: DatabaseSettings): void {
  const allowedHosts = new Set(["127.0.0.1", "localhost", "::1"]);
  if (!settings || !allowedHosts.has(settings.host)) {
    throw new Error("개인정보 보호를 위해 PostgreSQL은 이 컴퓨터에서만 연결할 수 있습니다.");
  }
  if (!Number.isInteger(settings.port) || settings.port < 1 || settings.port > 65535) {
    throw new Error("PostgreSQL 포트는 1~65535 사이의 숫자여야 합니다.");
  }
  for (const [label, value] of [
    ["데이터베이스", settings.database],
    ["사용자", settings.user]
  ]) {
    if (typeof value !== "string" || !value.trim() || value.length > 63) {
      throw new Error(`${label} 이름을 확인해 주세요.`);
    }
  }
}

export function validateMember(input: MemberInput): void {
  if (!input || !/^\d{4}$/.test(input.memberNumber)) {
    throw new Error("회원번호는 숫자 4자리로 입력해 주세요.");
  }
  if (!input.name.trim() || input.name.trim().length > 100) {
    throw new Error("회원 이름을 입력해 주세요. (최대 100자)");
  }
  if (input.phone.length > 30) {
    throw new Error("연락처는 30자 이내로 입력해 주세요.");
  }
  if (
    !isCalendarDate(input.startsOn) ||
    !isCalendarDate(input.expiresOn) ||
    input.startsOn > input.expiresOn
  ) {
    throw new Error("회원권 시작일과 종료일을 확인해 주세요.");
  }
}

function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const parsed = new Date(0);
  parsed.setUTCHours(0, 0, 0, 0);
  parsed.setUTCFullYear(year, month - 1, day);
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}
