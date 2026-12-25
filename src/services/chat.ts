import {
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';

import { db, requireDb } from '@/config/firebase';
import { createNotification } from '@/services/notifications';
import { ChatMessage, Conversation, ConversationParticipant } from '@/types/models';
import { stripUndefined } from '@/utils/firestore';

const CONVERSATIONS_COLLECTION = 'conversations';
const MESSAGES_SUBCOLLECTION = 'messages';

export function buildConversationId(
  uidA: string,
  uidB: string,
  rideId?: string
): string {
  const sorted = [uidA, uidB].sort().join('_');
  return rideId ? `${rideId}_${sorted}` : `dm_${sorted}`;
}

export async function getOrCreateConversation(params: {
  currentUser: ConversationParticipant;
  otherUser: ConversationParticipant;
  currentUserPhone?: string;
  rideId?: string;
  rideSummary?: Conversation['rideSummary'];
}): Promise<Conversation> {
  const firestore = requireDb();
  const id = buildConversationId(params.currentUser.uid, params.otherUser.uid, params.rideId);
  const ref = doc(firestore, CONVERSATIONS_COLLECTION, id);
  const cleanPhone = params.currentUserPhone?.trim() || undefined;
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      const data = existing.data() as Conversation;
      if (cleanPhone && data.participantPhones?.[params.currentUser.uid] !== cleanPhone) {
        updateDoc(ref, {
          [`participantPhones.${params.currentUser.uid}`]: cleanPhone,
        }).catch(() => {});
        return {
          ...data,
          participantPhones: {
            ...(data.participantPhones ?? {}),
            [params.currentUser.uid]: cleanPhone,
          },
        };
      }
      return data;
    }
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code !== 'permission-denied') throw err;
  }

  const now = Date.now();
  const conversation: Conversation = {
    id,
    rideId: params.rideId,
    rideSummary: params.rideSummary,
    participantIds: [params.currentUser.uid, params.otherUser.uid].sort(),
    participants: {
      [params.currentUser.uid]: params.currentUser,
      [params.otherUser.uid]: params.otherUser,
    },
    ...(cleanPhone
      ? {
          participantPhones: {
            [params.currentUser.uid]: cleanPhone,
          },
        }
      : {}),
    unreadBy: {
      [params.currentUser.uid]: 0,
      [params.otherUser.uid]: 0,
    },
    isClosed: false,
    createdAt: now,
    lastMessageAt: now,
  };

  await setDoc(ref, stripUndefined(conversation));
  return conversation;
}

export async function syncParticipantPhone(
  conversationId: string,
  userId: string,
  phoneNumber?: string | null
): Promise<void> {
  const clean = phoneNumber?.trim();
  if (!db || !conversationId || !userId || !clean) return;
  try {
    await updateDoc(doc(db, CONVERSATIONS_COLLECTION, conversationId), {
      [`participantPhones.${userId}`]: clean,
    });
  } catch {
    // Non-fatal
  }
}

export async function getConversationById(conversationId: string): Promise<Conversation | null> {
  if (!db) return null;
  const snap = await getDoc(doc(db, CONVERSATIONS_COLLECTION, conversationId));
  return snap.exists() ? (snap.data() as Conversation) : null;
}

export function subscribeToConversations(
  userId: string,
  onChange: (list: Conversation[]) => void,
  onError?: (err: Error) => void
) {
  if (!db) {
    onChange([]);
    return () => {};
  }

  const q = query(
    collection(db, CONVERSATIONS_COLLECTION),
    where('participantIds', 'array-contains', userId)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs
        .map((d) => d.data() as Conversation)
        .sort((a, b) => (b.lastMessageAt ?? b.createdAt) - (a.lastMessageAt ?? a.createdAt));
      onChange(list);
    },
    (err) => {
      onError?.(err);
    }
  );
}

export function subscribeToMessages(
  conversationId: string,
  onChange: (messages: ChatMessage[]) => void,
  onError?: (err: Error) => void
) {
  if (!db) {
    onChange([]);
    return () => {};
  }

  const q = query(
    collection(db, CONVERSATIONS_COLLECTION, conversationId, MESSAGES_SUBCOLLECTION),
    orderBy('createdAt', 'asc')
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const messages = snapshot.docs.map((d) => d.data() as ChatMessage);
      onChange(messages);
    },
    (err) => {
      onError?.(err);
    }
  );
}

export async function getRecentMessages(
  conversationId: string,
  count = 4
): Promise<ChatMessage[]> {
  if (!db) return [];
  try {
    const q = query(
      collection(db, CONVERSATIONS_COLLECTION, conversationId, MESSAGES_SUBCOLLECTION),
      orderBy('createdAt', 'desc'),
      limit(count)
    );
    const snapshot = await getDocs(q);
    return snapshot.docs.map((d) => d.data() as ChatMessage).reverse();
  } catch {
    return [];
  }
}

export async function markConversationRead(
  conversationId: string,
  userId: string
): Promise<void> {
  if (!db) return;
  try {
    await updateDoc(doc(db, CONVERSATIONS_COLLECTION, conversationId), {
      [`unreadBy.${userId}`]: 0,
    });
  } catch {
    // Non-fatal
  }
}

export async function closeRideConversations(
  rideId: string,
  participantId?: string
): Promise<void> {
  if (!db || !participantId) return;
  try {
    // Query satisfies Firestore security rule (rules are not filters): participantIds array-contains uid
    const snap = await getDocs(
      query(
        collection(db, CONVERSATIONS_COLLECTION),
        where('participantIds', 'array-contains', participantId)
      )
    );
    const matching = snap.docs.filter((item) => (item.data() as Conversation).rideId === rideId);
    await Promise.all(matching.map((item) => updateDoc(item.ref, { isClosed: true })));
  } catch {
    // Non-fatal
  }
}

export async function sendChatMessage(params: {
  conversationId: string;
  senderId: string;
  text: string;
  type?: ChatMessage['type'];
  location?: ChatMessage['location'];
  imageURL?: string;
}): Promise<ChatMessage> {
  const firestore = requireDb();
  const convRef = doc(firestore, CONVERSATIONS_COLLECTION, params.conversationId);
  const convSnap = await getDoc(convRef);
  let recipientId: string | undefined;
  let senderName = 'GoTogether Member';
  if (convSnap.exists()) {
    const conv = convSnap.data() as Conversation;
    if (conv.isClosed) {
      throw new Error('This ride chat is closed because the trip has ended.');
    }
    recipientId = conv.participantIds.find((id) => id !== params.senderId);
    senderName = conv.participants?.[params.senderId]?.fullName || senderName;
  }

  const now = Date.now();
  const msgRef = doc(
    collection(firestore, CONVERSATIONS_COLLECTION, params.conversationId, MESSAGES_SUBCOLLECTION)
  );

  const message: ChatMessage = {
    id: msgRef.id,
    conversationId: params.conversationId,
    senderId: params.senderId,
    type: params.type ?? 'text',
    text: params.text.trim(),
    location: params.location,
    imageURL: params.imageURL,
    createdAt: now,
  };

  await setDoc(msgRef, stripUndefined(message));

  const previewText =
    message.type === 'location'
      ? `Location: ${message.location?.label ?? 'Shared pin'}`
      : message.type === 'image'
        ? 'Shared a photo'
        : message.text;

  const convUpdate: Record<string, unknown> = {
    lastMessageText: previewText,
    lastMessageAt: now,
  };
  if (recipientId) {
    convUpdate[`unreadBy.${recipientId}`] = increment(1);
  }

  await updateDoc(convRef, convUpdate);

  // Notify recipient so Explore bell dot & Notifications tab update live
  if (recipientId) {
    createNotification({
      userId: recipientId,
      category: 'chat',
      type: 'chat_message',
      title: senderName,
      body: previewText.slice(0, 120),
      targetRoute: '/direct-messaging',
      targetParams: { conversationId: params.conversationId },
    }).catch(() => {});
  }

  return message;
}
