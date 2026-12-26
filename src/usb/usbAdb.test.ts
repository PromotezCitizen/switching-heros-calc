import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { CONSTS } from '@/CONSTS';
import { connectPhone, PhoneNoAnswerError } from '@/usb/usbAdb';

const mocks = vi.hoisted(() => ({
  requestDevice: vi.fn(),
  authenticate: vi.fn(),
  readdir: vi.fn(),
}));

vi.mock('@yume-chan/adb-daemon-webusb', () => ({
  AdbDaemonWebUsbDeviceManager: { BROWSER: { requestDevice: mocks.requestDevice } },
}));
vi.mock('@yume-chan/adb-credential-web', () => ({ default: class {} }));
vi.mock('@yume-chan/adb', () => ({
  AdbDaemonTransport: { authenticate: mocks.authenticate },
  Adb: class {
    sync = async () => ({ readdir: mocks.readdir, dispose: async () => undefined });
  },
}));

const never = () => new Promise<never>(() => undefined);
const closeUsb = vi.fn(async () => undefined);
const stages: string[] = [];
const connect = () => connectPhone((stage) => stages.push(stage));

beforeEach(() => {
  vi.useFakeTimers();
  stages.length = 0;
  closeUsb.mockClear();
  mocks.requestDevice.mockResolvedValue({ serial: 'phone', connect: async () => ({}), raw: { close: closeUsb } });
  mocks.authenticate.mockResolvedValue({});
  mocks.readdir.mockResolvedValue([
    { name: 'data_a_1_Card.json', size: 10n },
    { name: 'backend.dat', size: 5n },
  ]);
});
afterEach(() => vi.useRealTimers());

it('단계를 차례로 알리고 저장 파일만 돌려준다', async () => {
  const connected = await connect();
  expect(stages).toEqual(['picking', 'approving', 'listing']);
  expect(connected?.files).toEqual([{ name: 'data_a_1_Card.json', size: 10 }]);
  expect(closeUsb).not.toHaveBeenCalled();
});

it('폰 고르기를 취소하면 undefined', async () => {
  mocks.requestDevice.mockResolvedValue(undefined);
  expect(await connect()).toBeUndefined();
  expect(stages).toEqual(['picking']);
});

it.each([
  ['허용', mocks.authenticate, 'approving'],
  ['파일 목록', mocks.readdir, 'listing'],
])('폰이 %s에 답하지 않으면 제한 시간에 멈추고 USB 를 닫는다', async (_, step, lastStage) => {
  step.mockImplementation(never);
  const result = connect().catch((error: unknown) => error);
  await vi.advanceTimersByTimeAsync(CONSTS.usb.PHONE_ANSWER_MS - 1);
  expect(closeUsb).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(await result).toBeInstanceOf(PhoneNoAnswerError);
  expect(stages.at(-1)).toBe(lastStage);
  expect(closeUsb).toHaveBeenCalledOnce();
});

it('폰을 고르는 시간은 제한하지 않는다', async () => {
  mocks.requestDevice.mockImplementation(never);
  const settled = vi.fn();
  void connect().then(settled, settled);
  await vi.advanceTimersByTimeAsync(CONSTS.usb.PHONE_ANSWER_MS * 2);
  expect(settled).not.toHaveBeenCalled();
});
