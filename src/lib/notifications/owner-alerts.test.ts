import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const send = vi.hoisted(() => vi.fn());

vi.mock('./owner-push', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./owner-push')>()),
  sendOwnerPush: send,
}));

import { notifyOwnerOfTag } from './owner-alerts';

type Row = Record<string, unknown> | null;

let rows: Record<string, Row>;
let filters: Record<string, [string, unknown][]>;

const db = {
  from: vi.fn((table: string) => {
    const chain = {
      select: () => chain,
      eq: (column: string, value: unknown) => {
        (filters[table] ??= []).push([column, value]);
        return chain;
      },
      order: () => chain,
      limit: () => chain,
      maybeSingle: () => Promise.resolve({ data: rows[table], error: null }),
    };
    return chain;
  }),
};

const run = () =>
  notifyOwnerOfTag({
    db: db as never,
    accountId: 'acct-1',
    contactId: 'contact-1',
    tagId: 'tag-1',
  });

beforeEach(() => {
  vi.stubEnv('EXPO_PUSH_TOKENS', 'ExponentPushToken[a]');
  vi.stubEnv('PUSH_TAG_NAMES', '');
  vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://crm.test');
  send.mockReset();
  db.from.mockClear();
  filters = {};
  rows = {
    tags: { name: 'Cotización' },
    conversations: { id: 'conv-9' },
    contacts: { name: 'Rosa', phone: '56911111111' },
    messages: { content_type: 'text', content_text: 'Precio\npor 10?' },
  };
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('notifyOwnerOfTag', () => {
  it.each([
    ['Cotización', '📝 Piden cotización'],
    ['Reclamo', '⚠️ Reclamo'],
    ['Devolución', '↩️ Piden devolución'],
    ['Pedido en curso', '📦 Consulta por un pedido'],
  ])('sends one push for %s', async (name, title) => {
    rows.tags = { name };
    await run();
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith({
      title,
      body: 'Rosa: Precio por 10?',
      url: 'https://crm.test/inbox?c=conv-9',
    });
  });

  it('scopes tag, contact and conversation to the account', async () => {
    await run();
    for (const table of ['tags', 'contacts', 'conversations']) {
      expect(filters[table]).toContainEqual(['account_id', 'acct-1']);
    }
  });

  it('matches names ignoring case, spaces and accent encoding', async () => {
    rows.tags = { name: ' COTIZACIÓN '.normalize('NFD') };
    await run();
    expect(send.mock.calls[0][0].title).toBe('📝 Piden cotización');
  });

  it('ignores a tag that is not on the list', async () => {
    rows.tags = { name: 'VIP' };
    await run();
    expect(send).not.toHaveBeenCalled();
  });

  it('ignores a tag that does not exist', async () => {
    rows.tags = null;
    await run();
    expect(send).not.toHaveBeenCalled();
  });

  it('honours PUSH_TAG_NAMES', async () => {
    vi.stubEnv('PUSH_TAG_NAMES', 'VIP, Mayorista');
    await run();
    expect(send).not.toHaveBeenCalled();

    rows.tags = { name: 'VIP' };
    await run();
    expect(send.mock.calls[0][0].title).toBe('🏷️ VIP');
  });

  it('links to the inbox when the contact has no conversation', async () => {
    rows.conversations = null;
    await run();
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        body: 'Rosa',
        url: 'https://crm.test/inbox',
      }),
    );
  });

  it('uses only the name when the customer never wrote', async () => {
    rows.messages = null;
    await run();
    expect(send.mock.calls[0][0].body).toBe('Rosa');
  });

  it('falls back to the Vercel production host for the link', async () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', '');
    vi.stubEnv('VERCEL_PROJECT_PRODUCTION_URL', 'prod.example.app');
    await run();
    expect(send.mock.calls[0][0].url).toBe(
      'https://prod.example.app/inbox?c=conv-9',
    );
  });

  it('does not query the database without tokens', async () => {
    vi.stubEnv('EXPO_PUSH_TOKENS', '');
    await run();
    expect(db.from).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it('never throws when the database fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    db.from.mockImplementationOnce(() => {
      throw new Error('db down');
    });
    await expect(run()).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalled();
  });
});
