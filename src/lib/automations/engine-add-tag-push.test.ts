import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ add: vi.fn(), notify: vi.fn() }));

vi.mock('@/lib/contacts/tag-write', () => ({
  addContactTagIfAbsent: mocks.add,
}));
vi.mock('@/lib/notifications/owner-alerts', () => ({
  notifyOwnerOfTag: mocks.notify,
}));
vi.mock('./meta-send', () => ({
  engineSendText: vi.fn(),
  engineSendTemplate: vi.fn(),
  engineSendInteractive: vi.fn(),
}));
vi.mock('./admin-client', () => {
  const rows: Record<string, unknown> = {
    contacts: { id: 'contact-1' },
    automations: [
      {
        id: 'auto-1',
        account_id: 'acct-1',
        user_id: 'user-1',
        trigger_type: 'new_message_received',
        trigger_config: {},
        is_active: true,
      },
    ],
    automation_steps: [
      {
        id: 'step-1',
        automation_id: 'auto-1',
        step_type: 'add_tag',
        step_config: { tag_id: 'tag-1' },
        position: 0,
        parent_step_id: null,
        branch: null,
      },
    ],
    automation_logs: { id: 'log-1', steps_executed: [], status: 'success' },
  };

  const builder = (table: string) => {
    const result = { data: rows[table] ?? null, error: null };
    const b: unknown = new Proxy(
      {},
      {
        get: (_target, method) => {
          if (method === 'then') {
            return (resolve: (v: unknown) => unknown) =>
              Promise.resolve(result).then(resolve);
          }
          if (method === 'single' || method === 'maybeSingle') {
            return () => Promise.resolve(result);
          }
          return () => b;
        },
      },
    );
    return b;
  };

  return {
    supabaseAdmin: () => ({
      from: builder,
      rpc: () => Promise.resolve({ error: null }),
    }),
  };
});

import { runAutomationsForTrigger } from './engine';

const run = () =>
  runAutomationsForTrigger({
    accountId: 'acct-1',
    triggerType: 'new_message_received',
    contactId: 'contact-1',
  });

beforeEach(() => {
  mocks.add.mockReset();
  mocks.notify.mockReset();
});

describe('add_tag step — owner push', () => {
  it('alerts once when the tag is new', async () => {
    // The mock returns this automation for the chained tag_added dispatch
    // too, where the tag is already there.
    mocks.add.mockResolvedValue(false).mockResolvedValueOnce(true);
    await run();
    expect(mocks.notify).toHaveBeenCalledTimes(1);
    expect(mocks.notify).toHaveBeenCalledWith(
      expect.objectContaining({
        accountId: 'acct-1',
        contactId: 'contact-1',
        tagId: 'tag-1',
      }),
    );
  });

  it('does not alert when the contact already had the tag', async () => {
    mocks.add.mockResolvedValue(false);
    await run();
    expect(mocks.add).toHaveBeenCalled();
    expect(mocks.notify).not.toHaveBeenCalled();
  });
});
