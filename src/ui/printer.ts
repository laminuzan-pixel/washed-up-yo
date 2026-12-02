// Printing a slip by browser print, a Bluetooth thermal printer (Web Bluetooth) or the RawBT Android app.
// Browser only. Settings are per device (localStorage), since each tablet sits by its own printer.
import type { Paper } from './escpos';

export const METHODS = { browser: 'Print dialog', bluetooth: 'Bluetooth printer', rawbt: 'RawBT app' } as const;
export type Method = keyof typeof METHODS;
export type Settings = { method: Method; paper: Paper };
// The shop's slips are 58 mm (see receipt-slip.tsx); the print dialog stays the default until a printer is set up.
export const DEFAULTS: Settings = { method: 'browser', paper: '58' };

/** Shown to staff as is. */
const MESSAGES = {
  unsupported: 'Bluetooth printing needs Chrome on Android. Change “Print with” in Printer settings.',
  noWrite: "This printer can't take slips over Bluetooth. Try the RawBT app or the print dialog.",
  gesture: 'Tap Print to choose the printer.',
  failed: 'Couldn’t reach the printer. Check that Bluetooth and the printer are on and nearby, then try again.',
};
export class PrintError extends Error {}

const KEY = 'printer';

export function loadSettings(): Settings {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>;
    return { method: v.method && v.method in METHODS ? v.method : DEFAULTS.method, paper: v.paper === '80' ? '80' : DEFAULTS.paper };
  } catch {
    return DEFAULTS;
  }
}

export function saveSettings(s: Settings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // blocked storage: the choice lasts until the page reloads
  }
}

// Thermal printers' usual BLE "serial" services (0x18F0: most cheap 58 mm printers, e.g. VOZY P50).
// Add the printer's own if nRF Connect shows a different one: a service missing here is invisible to the page.
const SERVICES: (number | string)[] = [0x18f0, 'e7810a71-73ae-499d-8c15-faa9aef0c3f2', 0xff00, '49535343-fe7d-4ae5-8fa9-9fafd205e455'];
// shortcut: 20-byte writes fit the smallest BLE packet; ~2s a slip but safe on every printer. Raise after testing on the real one.
const CHUNK = 20;

// Just the slice of Web Bluetooth used here (TypeScript's DOM types don't include it).
type Characteristic = {
  properties: { write: boolean; writeWithoutResponse: boolean };
  writeValueWithResponse(v: Uint8Array): Promise<void>;
  writeValueWithoutResponse(v: Uint8Array): Promise<void>;
};
type Server = { getPrimaryServices(): Promise<{ getCharacteristics(): Promise<Characteristic[]> }[]> };
type Device = { gatt?: { connect(): Promise<Server> } };
type Bluetooth = { requestDevice(o: { filters: { services: (number | string)[] }[]; optionalServices: (number | string)[] }): Promise<Device> };

// Kept until the page reloads: the counter navigates client-side, so the picker shows once per app load.
let printer: Device | null = null;

/** Sends ESC/POS bytes to a BLE thermal printer. Call straight from the tap: the picker needs the user gesture. */
async function bluetoothPrint(bytes: Uint8Array) {
  const bt = (navigator as Navigator & { bluetooth?: Bluetooth }).bluetooth;
  if (!bt) throw new PrintError(MESSAGES.unsupported);
  // only devices advertising a printer service; if a printer advertises none, use { acceptAllDevices: true, optionalServices }
  printer ??= await bt.requestDevice({ filters: SERVICES.map((s) => ({ services: [s] })), optionalServices: SERVICES });
  try {
    const server = await printer.gatt!.connect();
    let target: Characteristic | undefined;
    for (const service of await server.getPrimaryServices()) {
      target = (await service.getCharacteristics()).find((c) => c.properties.write || c.properties.writeWithoutResponse);
      if (target) break;
    }
    if (!target) throw new PrintError(MESSAGES.noWrite);
    for (let i = 0; i < bytes.length; i += CHUNK) {
      const chunk = bytes.slice(i, i + CHUNK);
      // with-response writes let the printer pace us, so its buffer can't overflow
      await (target.properties.write ? target.writeValueWithResponse(chunk) : target.writeValueWithoutResponse(chunk));
    }
  } catch (e) {
    printer = null; // pick again next time
    throw e;
  }
}

/**
 * Prints by this device's chosen method. `escpos` builds the slip for the paper width; browser print uses the page.
 * Resolves quietly if staff close the Bluetooth picker; otherwise throws a PrintError with a message to show.
 */
export async function printSlip(escpos: (paper: Paper) => Uint8Array) {
  const settings = loadSettings();
  if (settings.method === 'browser') return window.print();
  const bytes = escpos(settings.paper);
  if (settings.method === 'rawbt') {
    // RawBT reads the intent's standard base64.
    window.location.href = `intent:base64,${btoa(String.fromCharCode(...bytes))}#Intent;scheme=rawbt;package=ru.a402d.rawbtprinter;end;`;
    return;
  }
  try {
    await bluetoothPrint(bytes);
  } catch (e) {
    if (e instanceof PrintError) throw e;
    // closing the picker is a NotFoundError mentioning "cancelled"; "Bluetooth adapter not available" is one too, so match the text
    if (e instanceof Error && /cancel/i.test(e.message)) return;
    // the picker opened without a tap (printing on open, before a printer was chosen)
    if (e instanceof Error && e.name === 'SecurityError') throw new PrintError(MESSAGES.gesture);
    throw new PrintError(MESSAGES.failed); // never show Chrome's raw message
  }
}
