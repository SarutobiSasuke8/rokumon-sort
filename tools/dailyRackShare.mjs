/**
 * Spoiler-free Rokumon Sort Daily Rack share line.
 * Reads the argument only. Does not touch the network, DOM, storage or files.
 */

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTH_LENGTHS = [0, 31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

function isLeapYear(year) {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

function isRealUtcDay(dayId) {
  if (typeof dayId !== "string") return false;
  const match = DATE_RE.exec(dayId);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12) return false;
  const length = MONTH_LENGTHS[month] + (month === 2 && isLeapYear(year) ? 1 : 0);
  return day >= 1 && day <= length;
}

function isWholeNumber(value) {
  return typeof value === "number" && Number.isInteger(value);
}

/**
 * @param {{ dayId: string, moves: number, par: number | null, cleared: boolean }} input
 * @returns {string}
 */
export function formatDailyShare(input) {
  if (input === null || typeof input !== "object") {
    throw new TypeError("input must be an object");
  }

  const dayId = input.dayId;
  const moves = input.moves;
  const par = input.par;
  const cleared = input.cleared;

  if (!isRealUtcDay(dayId)) {
    throw new TypeError("dayId must be a real UTC calendar date YYYY-MM-DD");
  }
  if (!isWholeNumber(moves) || moves < 0) {
    throw new TypeError("moves must be an integer greater than or equal to 0");
  }
  if (par !== null && (!isWholeNumber(par) || par < 1)) {
    throw new TypeError("par must be an integer greater than or equal to 1, or null");
  }
  if (typeof cleared !== "boolean") {
    throw new TypeError("cleared must be a boolean");
  }

  const prefix = `Rokumon Sort Daily ${dayId}: `;
  if (!cleared) return `${prefix}not cleared yet.`;

  const parClause = par === null ? "" : ` (par ${par})`;
  const perfect = moves === par ? " Perfect." : "";
  return `${prefix}cleared in ${moves} moves${parClause}.${perfect}`;
}
