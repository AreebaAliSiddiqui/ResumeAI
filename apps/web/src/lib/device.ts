import { translate } from '@/i18n/translate';

const BROWSERS: [RegExp, string][] = [
  [/Edg\//, 'Edge'],
  [/OPR\//, 'Opera'],
  [/Firefox\/|FxiOS\//, 'Firefox'],
  [/Chrome\/|CriOS\//, 'Chrome'],
  [/Safari\//, 'Safari'],
];

const SYSTEMS: [RegExp, string][] = [
  [/iPhone|iPad/, 'iOS'],
  [/Android/, 'Android'],
  [/Windows/, 'Windows'],
  [/Mac OS X/, 'macOS'],
  [/Linux/, 'Linux'],
];

function match(table: [RegExp, string][], value: string): string | undefined {
  return table.find(([pattern]) => pattern.test(value))?.[1];
}

/** Short device name for a user agent, e.g. "Chrome on Windows". */
export function describeDevice(userAgent: string | null | undefined): string {
  const browser = match(BROWSERS, userAgent ?? '');
  const system = match(SYSTEMS, userAgent ?? '');
  if (browser && system) {
    return `${browser} on ${system}`;
  }
  return browser ?? system ?? translate('LibDevice.unknownDevice');
}

/** Readable IP address; loopback is stored as an expanded, mostly zero IPv6 address. */
export function describeIpAddress(ip: string | null | undefined): string {
  if (!ip) {
    return translate('LibDevice.unknown');
  }
  return /^[0:]+1?$/.test(ip) || ip === '127.0.0.1' ? translate('LibDevice.thisComputer') : ip;
}
