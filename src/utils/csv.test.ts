/** @jest-environment jsdom */

import { Buffer } from 'node:buffer';
import { downloadCSV } from './csv';

const originalShare = Object.getOwnPropertyDescriptor(navigator, 'share');
const originalCanShare = Object.getOwnPropertyDescriptor(navigator, 'canShare');
const originalCreateObjectUrl = Object.getOwnPropertyDescriptor(
  URL,
  'createObjectURL',
);
const originalRevokeObjectUrl = Object.getOwnPropertyDescriptor(
  URL,
  'revokeObjectURL',
);

const setProperty = (target: object, name: string, value: unknown): void => {
  Object.defineProperty(target, name, { configurable: true, value });
};

const restoreProperty = (
  target: object,
  name: string,
  descriptor: PropertyDescriptor | undefined,
): void => {
  if (descriptor) Object.defineProperty(target, name, descriptor);
  else Reflect.deleteProperty(target, name);
};

const readBytes = async (blob: Blob): Promise<Uint8Array> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (!(reader.result instanceof ArrayBuffer)) {
        reject(new Error('CSV reader did not return an ArrayBuffer'));
        return;
      }
      resolve(new Uint8Array(reader.result));
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });

afterEach(() => {
  jest.restoreAllMocks();
  restoreProperty(navigator, 'share', originalShare);
  restoreProperty(navigator, 'canShare', originalCanShare);
  restoreProperty(URL, 'createObjectURL', originalCreateObjectUrl);
  restoreProperty(URL, 'revokeObjectURL', originalRevokeObjectUrl);
});

describe('TNA-T126: exported CSV stays safe for spreadsheet programs', () => {
  test('BOM, quote escaping and formula neutralization are applied to the delivered file', async () => {
    const delivery: { blob?: Blob } = {};
    setProperty(URL, 'createObjectURL', (blob: Blob) => {
      delivery.blob = blob;
      return 'blob:csv-test';
    });
    setProperty(URL, 'revokeObjectURL', jest.fn());
    jest
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);

    await expect(
      downloadCSV(
        'attendance.csv',
        [
          ['name', 'value'],
          ['=SUM(A1:A2)', 'A,"B"\nC'],
          [' \t@inject', '+command'],
        ],
        { preferShare: false },
      ),
    ).resolves.toBe('downloaded');
    const delivered = delivery.blob;
    if (!delivered) throw new Error('CSV blob was not delivered');
    const bytes = await readBytes(delivered);
    expect(Array.from(bytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
    expect(Buffer.from(bytes).toString('utf8')).toBe(
      '\ufeff"name","value"\n' +
        '"\'=SUM(A1:A2)","A,""B""\nC"\n' +
        '"\' \t@inject","\'+command"',
    );
  });
});

describe('TNA-T215: native CSV sharing and fallback', () => {
  test('successful native sharing returns shared without triggering a download', async () => {
    const share = jest.fn<Promise<void>, [ShareData]>().mockResolvedValue();
    const canShare = jest.fn<boolean, [ShareData?]>().mockReturnValue(true);
    setProperty(navigator, 'share', share);
    setProperty(navigator, 'canShare', canShare);
    const createObjectUrl = jest.fn();
    setProperty(URL, 'createObjectURL', createObjectUrl);

    await expect(
      downloadCSV('attendance.csv', [['name']], { preferShare: true }),
    ).resolves.toBe('shared');
    expect(share).toHaveBeenCalledTimes(1);
    expect(share.mock.calls[0]?.[0].files?.[0]).toBeInstanceOf(File);
    expect(createObjectUrl).not.toHaveBeenCalled();
  });

  test('native share cancellation returns cancelled without initiating a download', async () => {
    const error = Object.assign(new Error('user cancelled'), {
      name: 'AbortError',
    });
    const share = jest
      .fn<Promise<void>, [ShareData]>()
      .mockRejectedValue(error);
    setProperty(navigator, 'share', share);
    setProperty(navigator, 'canShare', () => true);
    const createObjectUrl = jest.fn();
    setProperty(URL, 'createObjectURL', createObjectUrl);

    await expect(
      downloadCSV('attendance.csv', [['name']], { preferShare: true }),
    ).resolves.toBe('cancelled');
    expect(createObjectUrl).not.toHaveBeenCalled();
  });

  test('unsupported sharing falls back to a normal file download', async () => {
    const share = jest.fn<Promise<void>, [ShareData]>().mockResolvedValue();
    setProperty(navigator, 'share', share);
    setProperty(navigator, 'canShare', () => false);
    const createObjectUrl = jest.fn(() => 'blob:csv-fallback');
    setProperty(URL, 'createObjectURL', createObjectUrl);
    setProperty(URL, 'revokeObjectURL', jest.fn());
    const click = jest
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);

    await expect(
      downloadCSV('attendance.csv', [['name']], { preferShare: true }),
    ).resolves.toBe('downloaded');
    expect(share).not.toHaveBeenCalled();
    expect(createObjectUrl).toHaveBeenCalledTimes(1);
    expect(click).toHaveBeenCalledTimes(1);
  });
});
