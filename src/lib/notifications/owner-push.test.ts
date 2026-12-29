import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MAX_BODY_LENGTH, sendOwnerPush } from './owner-push';

const PUSH = { title: 'T', body: 'B', url: 'https://crm.test/inbox?c=1' };
const fetchMock = vi.fn();

function sent() {
  return JSON.parse(fetchMock.mock.calls[0][1].body as string);
}

beforeEach(() => {
  vi.stubEnv('EXPO_PUSH_TOKENS', 'ExponentPushToken[a]');
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(new Response('{"data":{"status":"ok"}}'));
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('sendOwnerPush', () => {
  it('posts the Expo payload with a timeout signal', async () => {
    await sendOwnerPush(PUSH);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://exp.host/--/api/v2/push/send');
    expect(init.method).toBe('POST');
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(sent()).toEqual({
      to: 'ExponentPushToken[a]',
      title: 'T',
      body: 'B',
      sound: 'default',
      priority: 'high',
      data: { url: PUSH.url },
    });
    expect(console.warn).not.toHaveBeenCalled();
  });

  it.each(['', '  ', ' , '])('does nothing without tokens (%j)', async (v) => {
    vi.stubEnv('EXPO_PUSH_TOKENS', v);
    await sendOwnerPush(PUSH);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends to several trimmed tokens', async () => {
    vi.stubEnv(
      'EXPO_PUSH_TOKENS',
      ' ExponentPushToken[a], ExponentPushToken[b] ,',
    );
    await sendOwnerPush(PUSH);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(sent().to).toEqual([
      'ExponentPushToken[a]',
      'ExponentPushToken[b]',
    ]);
  });

  it('cuts a long body to the limit without splitting an emoji', async () => {
    await sendOwnerPush({ ...PUSH, body: '🧶'.repeat(200) });
    expect(Array.from(sent().body as string)).toHaveLength(MAX_BODY_LENGTH);
    expect(sent().body).toBe(`${'🧶'.repeat(MAX_BODY_LENGTH - 1)}…`);
  });

  it('keeps a body of exactly the limit', async () => {
    const body = 'a'.repeat(MAX_BODY_LENGTH);
    await sendOwnerPush({ ...PUSH, body });
    expect(sent().body).toBe(body);
  });

  it('does not throw on an Expo 500', async () => {
    fetchMock.mockResolvedValue(new Response('oops', { status: 500 }));
    await expect(sendOwnerPush(PUSH)).resolves.toBeUndefined();
    expect(console.warn).toHaveBeenCalled();
  });

  it('does not throw on a network error', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));
    await expect(sendOwnerPush(PUSH)).resolves.toBeUndefined();
    expect(console.warn).toHaveBeenCalled();
  });

  it('gives up after 5 seconds without throwing', async () => {
    const controller = new AbortController();
    const timeout = vi
      .spyOn(AbortSignal, 'timeout')
      .mockReturnValue(controller.signal);
    fetchMock.mockImplementation(
      (_url, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal!.addEventListener('abort', () =>
            reject(new DOMException('timed out', 'TimeoutError')),
          );
        }),
    );

    const pending = sendOwnerPush(PUSH);
    controller.abort();

    await expect(pending).resolves.toBeUndefined();
    expect(timeout).toHaveBeenCalledWith(5_000);
    expect(console.warn).toHaveBeenCalled();
  });

  it('warns about a rejected ticket in a 200 response', async () => {
    fetchMock.mockResolvedValue(
      new Response(
        '{"data":[{"status":"error","message":"DeviceNotRegistered"}]}',
      ),
    );
    await sendOwnerPush(PUSH);
    expect(console.warn).toHaveBeenCalledWith(
      expect.stringContaining('rejected'),
      'DeviceNotRegistered',
    );
  });
});
