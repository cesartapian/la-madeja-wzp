// The events worth a push to the owner: a bot handoff and a few contact tags.
import type { SupabaseClient } from '@supabase/supabase-js';

import { getPushTokens, sendOwnerPush } from './owner-push';

const HANDOFF_TITLE = '🙋 El bot te derivó un chat';

const TAG_TITLES: Record<string, string> = {
  cotización: '📝 Piden cotización',
  reclamo: '⚠️ Reclamo',
  devolución: '↩️ Piden devolución',
  'pedido en curso': '📦 Consulta por un pedido',
};

const DEFAULT_TAG_NAMES = 'Cotización,Reclamo,Devolución,Pedido en curso';

const MEDIA_LABELS: Record<string, string> = {
  image: '📷 Foto',
  audio: '🎤 Audio',
  video: '🎬 Video',
  document: '📄 Documento',
  location: '📍 Ubicación',
};

function normalize(name: string): string {
  return name.normalize('NFC').trim().toLowerCase();
}

function watchedTagNames(): Set<string> {
  const raw = process.env.PUSH_TAG_NAMES?.trim() || DEFAULT_TAG_NAMES;
  return new Set(raw.split(',').map(normalize).filter(Boolean));
}

function inboxUrl(conversationId: string | null): string {
  const vercelHost = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  const base = (
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    (vercelHost ? `https://${vercelHost}` : '')
  ).replace(/\/+$/, '');
  return conversationId
    ? `${base}/inbox?c=${conversationId}`
    : `${base}/inbox`;
}

/** "<name or phone>: <last inbound message>" */
async function alertBody(
  db: SupabaseClient,
  accountId: string,
  contactId: string,
  conversationId: string | null,
): Promise<string> {
  const { data: contact } = await db
    .from('contacts')
    .select('name, phone')
    .eq('id', contactId)
    .eq('account_id', accountId)
    .maybeSingle();
  const who = contact?.name?.trim() || contact?.phone || 'Clienta';
  if (!conversationId) return who;

  const { data: message } = await db
    .from('messages')
    .select('content_type, content_text')
    .eq('conversation_id', conversationId)
    .eq('sender_type', 'customer')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  const text =
    message?.content_text?.replace(/\s+/g, ' ').trim() ||
    MEDIA_LABELS[message?.content_type ?? ''];
  return text ? `${who}: ${text}` : who;
}

/** The bot handed a conversation over to a person. Never throws. */
export async function notifyOwnerOfHandoff(input: {
  db: SupabaseClient;
  accountId: string;
  contactId: string;
  conversationId: string;
}): Promise<void> {
  if (getPushTokens().length === 0) return;
  const { db, accountId, contactId, conversationId } = input;
  try {
    await sendOwnerPush({
      title: HANDOFF_TITLE,
      body: await alertBody(db, accountId, contactId, conversationId),
      url: inboxUrl(conversationId),
    });
  } catch (err) {
    console.warn('[owner push] handoff alert failed:', err);
  }
}

/**
 * A tag was newly added to a contact. Call it only for a new join, so
 * re-applying a tag never alerts twice. Never throws.
 */
export async function notifyOwnerOfTag(input: {
  db: SupabaseClient;
  accountId: string;
  contactId: string;
  tagId: string;
}): Promise<void> {
  if (getPushTokens().length === 0) return;
  const { db, accountId, contactId, tagId } = input;
  try {
    const { data: tag, error } = await db
      .from('tags')
      .select('name')
      .eq('id', tagId)
      .eq('account_id', accountId)
      .maybeSingle();
    if (error) console.warn('[owner push] tag lookup failed:', error);
    if (!tag?.name || !watchedTagNames().has(normalize(tag.name))) return;

    const { data: conversation } = await db
      .from('conversations')
      .select('id')
      .eq('account_id', accountId)
      .eq('contact_id', contactId)
      .order('last_message_at', { ascending: false, nullsFirst: false })
      .limit(1)
      .maybeSingle();
    const conversationId: string | null = conversation?.id ?? null;

    await sendOwnerPush({
      title: TAG_TITLES[normalize(tag.name)] ?? `🏷️ ${tag.name}`,
      body: await alertBody(db, accountId, contactId, conversationId),
      url: inboxUrl(conversationId),
    });
  } catch (err) {
    console.warn('[owner push] tag alert failed:', err);
  }
}
