import React from 'react';
import { Calendar } from 'lucide-react';

/**
 * Extracts sorted unique year strings (newest numeric year first, 'TBA' last)
 * from a list of items using an optional extractor function.
 */
export const extractAvailableYears = (items = [], getYear = (item) => item?.year) => {
  const yearSet = new Set();
  for (const item of items) {
    const raw = getYear(item);
    if (raw === null || raw === undefined) continue;
    const str = String(raw).trim();
    if (!str) continue;
    yearSet.add(str);
  }

  return Array.from(yearSet).sort((a, b) => {
    const numA = parseInt(a, 10);
    const numB = parseInt(b, 10);
    const validA = !Number.isNaN(numA);
    const validB = !Number.isNaN(numB);
    if (validA && validB) return numB - numA;
    if (validA) return -1;
    if (validB) return 1;
    return a.localeCompare(b);
  });
};

const ACCENT_STYLES = {
  indigo: 'focus:border-indigo-500 text-indigo-400',
  purple: 'focus:border-purple-500 text-purple-400',
  rose: 'focus:border-rose-500 text-rose-400',
};

const YearFilter = ({ value, onChange, years = [], accent = 'indigo' }) => {
  const accentClass = ACCENT_STYLES[accent] || ACCENT_STYLES.indigo;
  const [focusBorder, iconColor] = accentClass.split(' ');

  return (
    <div className="relative flex items-center shrink-0">
      <Calendar size={14} className={`absolute left-3 pointer-events-none ${iconColor}`} />
      <select
        aria-label="Filter by year"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`bg-gray-900/90 border border-gray-700 rounded-xl pl-8 pr-7 py-1.5 text-xs font-medium text-gray-200 ${focusBorder} focus:outline-none transition-colors cursor-pointer appearance-none`}
      >
        <option value="all">All Years</option>
        {years.map((yr) => (
          <option key={yr} value={yr}>
            {yr}
          </option>
        ))}
      </select>
      <span className="pointer-events-none absolute right-2.5 text-[10px] text-gray-400">▼</span>
    </div>
  );
};

export default YearFilter;
