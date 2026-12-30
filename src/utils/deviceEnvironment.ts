/**
 * Device / browser environment capture for Protocol v5.2 provenance fields.
 *
 * The examiner never types any of this: it is derived from the user agent at
 * record-commit time so the analysis dataset can describe the capture
 * environment without adding a single question to the field workflow.
 *
 * Only coarse, non-identifying values are stored (device model, OS family and
 * version, browser family and version). No advertising identifier, no IMEI,
 * no account data.
 */

import { resolveSchoolId } from '../constants/protocolV64';

/** Application build label written to every record. */
export const APP_BUILD_VERSION = 'v6.4';

export interface DeviceEnvironment {
  Device_Model: string;
  OS_Version: string;
  Browser_Version: string;
}

/** "Samsung SM-A125F" / "iPhone" / "Unknown device" */
const detectDeviceModel = (ua: string): string => {
  const android = ua.match(/Android[^;)]*;\s*([^)]+?)(?:\s+Build|\))/i);
  if (android?.[1]) return android[1].trim().split(/\s+/).slice(0, 2).join(' ');
  const iphone = ua.match(/\(iPhone[^)]*\)/i);
  if (iphone) return 'iPhone';
  const ipad = ua.match(/\(iPad[^)]*\)/i);
  if (ipad) return 'iPad';
  const windows = ua.match(/Windows NT\s*([\d.]+)/i);
  if (windows) return 'Windows PC';
  const mac = ua.match(/Macintosh/i);
  if (mac) return 'Mac';
  if (/Android/i.test(ua)) return 'Android device';
  return 'Unknown device';
};

/** "Android 13" / "iOS 17.2" / "Windows 10" */
const detectOSVersion = (ua: string): string => {
  const android = ua.match(/Android\s+([\d.]+)/i);
  if (android?.[1]) return `Android ${android[1].split('.').slice(0, 2).join('.')}`;
  const ios = ua.match(/OS\s+([\d_]+)\s+like\s+Mac/i);
  if (ios?.[1]) return `iOS ${ios[1].replace(/_/g, '.')}`;
  const windows = ua.match(/Windows NT\s*([\d.]+)/i);
  if (windows?.[1]) {
    const map: Record<string, string> = { '10.0': '10', '6.1': '7', '6.2': '8', '6.3': '8.1', '6.4': '10' };
    return `Windows ${map[windows[1]] ?? windows[1]}`;
  }
  const mac = ua.match(/Mac OS X\s+([\d_.]+)/i);
  if (mac?.[1]) return `macOS ${mac[1].replace(/_/g, '.')}`;
  return 'Unknown OS';
};

/** "Chrome 120" / "Safari 17" / "Firefox 121" */
const detectBrowserVersion = (ua: string): string => {
  const edge = ua.match(/Edg\/([\d.]+)/i);
  if (edge?.[1]) return `Edge ${edge[1].split('.')[0]}`;
  const chrome = ua.match(/Chrome\/([\d.]+)/i);
  if (chrome?.[1]) return `Chrome ${chrome[1].split('.')[0]}`;
  const firefox = ua.match(/Firefox\/([\d.]+)/i);
  if (firefox?.[1]) return `Firefox ${firefox[1].split('.')[0]}`;
  const safari = ua.match(/Version\/([\d.]+).*Safari/i);
  if (safari?.[1]) return `Safari ${safari[1].split('.')[0]}`;
  return 'Unknown browser';
};

/** Capture the current environment (safe on every platform). */
export function detectDeviceEnvironment(): DeviceEnvironment {
  if (typeof navigator === 'undefined') {
    return { Device_Model: 'Unknown device', OS_Version: 'Unknown OS', Browser_Version: 'Unknown browser' };
  }
  const ua = navigator.userAgent ?? '';
  return {
    Device_Model: detectDeviceModel(ua),
    OS_Version: detectOSVersion(ua),
    Browser_Version: detectBrowserVersion(ua),
  };
}

/**
 * Stable, non-identifying school code derived from the school name.
 *
 * Protocol v6.4: a name (or code) matching the frozen 13-entry registry
 * (`SCH-01..12` + `PILOT-01`) resolves to its official registry id. Unknown
 * / provisional names fall back to the legacy deterministic hash so a typo
 * can never silently reassign a school.
 *
 * Used for cluster analysis in SPSS without exporting the free-text school
 * name (which can be identifying in small communities).
 */
export function schoolIdFromName(schoolName: string): string {
  const value = (schoolName ?? '').trim();
  if (!value) return '';
  const registryId = resolveSchoolId(value);
  if (registryId) return registryId;
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash * 31 + value.charCodeAt(i)) >>> 0;
  }
  return `SCH-${hash.toString(36).toUpperCase().padStart(6, '0').slice(0, 6)}`;
}
