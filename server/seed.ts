// PostBoard starting data — the owner's real data from the Muse original:
// 2 groups, 3 channels, 6 library videos (the actual video files ship in
// client/public/library/). This is the Firestore replacement for the old
// db/seed.sql: /api/setup calls ensureSeed() once the Firestore database
// exists (Firestore needs no table creation — collections appear with
// their first document).
//
// Rows are left unclaimed (userId null); the first time the owner signs in
// with Google (uzair.hasan035@gmail.com) they attach to that account,
// exactly like the original. Every write is guarded by an existence
// check, so re-running setup never duplicates rows or overwrites edits.
import { Timestamp, nextId, type Db } from "./db.js";
import {
  COLLECTIONS,
  type ChannelDoc,
  type GroupDoc,
  type LibraryItemDoc,
} from "./schema.js";

const WHW_NOT_CREATED_NOTE =
  "This account has not been created yet, so there is nothing to connect. Create it on the platform first, then use Connect here and PostBoard will check it for real.";

async function findUnclaimedGroup(
  db: Db,
  name: string,
): Promise<GroupDoc | null> {
  const snap = await db
    .collection(COLLECTIONS.groups)
    .where("name", "==", name)
    .get();
  for (const doc of snap.docs) {
    const data = doc.data() as GroupDoc;
    if (data.userId == null) return data;
  }
  return null;
}

async function ensureGroup(db: Db, name: string): Promise<GroupDoc> {
  const existing = await findUnclaimedGroup(db, name);
  if (existing) return existing;
  const id = await nextId(db, COLLECTIONS.groups);
  const doc: GroupDoc = {
    id,
    name,
    userId: null,
    createdAt: Timestamp.now(),
  };
  await db.collection(COLLECTIONS.groups).doc(String(id)).set(doc);
  return doc;
}

async function ensureChannel(
  db: Db,
  channel: Omit<ChannelDoc, "id" | "userId" | "createdAt" | "avatarBlobKey" | "scheduleJson">,
): Promise<void> {
  const snap = await db
    .collection(COLLECTIONS.channels)
    .where("handle", "==", channel.handle)
    .get();
  for (const doc of snap.docs) {
    const data = doc.data() as ChannelDoc;
    if (data.platform === channel.platform && data.userId == null) return;
  }
  const id = await nextId(db, COLLECTIONS.channels);
  const doc: ChannelDoc = {
    ...channel,
    id,
    userId: null,
    avatarBlobKey: null,
    scheduleJson: "",
    createdAt: Timestamp.now(),
  };
  await db.collection(COLLECTIONS.channels).doc(String(id)).set(doc);
}

async function ensureLibraryItem(
  db: Db,
  item: Pick<
    LibraryItemDoc,
    "title" | "source" | "durationLabel" | "mediaBlobKey" | "mediaMime" | "mediaName"
  >,
): Promise<void> {
  const snap = await db
    .collection(COLLECTIONS.libraryItems)
    .where("title", "==", item.title)
    .get();
  for (const doc of snap.docs) {
    const data = doc.data() as LibraryItemDoc;
    if (data.userId == null) return;
  }
  const id = await nextId(db, COLLECTIONS.libraryItems);
  const doc: LibraryItemDoc = {
    ...item,
    id,
    userId: null,
    mediaUrl: "",
    createdAt: Timestamp.now(),
  };
  await db.collection(COLLECTIONS.libraryItems).doc(String(id)).set(doc);
}

/** Loads the starting data into Firestore. Safe to re-run. */
export async function ensureSeed(
  db: Db,
): Promise<{ groups: number; channels: number; library: number }> {
  const leonida = await ensureGroup(db, "Leonida Nights");
  const whw = await ensureGroup(db, "What Happens When");

  await ensureChannel(db, {
    platform: "youtube",
    handle: "Leonida Nights",
    displayName: "Leonida Nights",
    groupId: leonida.id,
    connected: 1,
    connectionNote: null,
  });
  await ensureChannel(db, {
    platform: "youtube",
    handle: "What Happens When",
    displayName: "What Happens When",
    groupId: whw.id,
    connected: 0,
    connectionNote: WHW_NOT_CREATED_NOTE,
  });
  await ensureChannel(db, {
    platform: "instagram",
    handle: "What Happens When",
    displayName: "What Happens When",
    groupId: whw.id,
    connected: 0,
    connectionNote: WHW_NOT_CREATED_NOTE,
  });

  const library: Pick<
    LibraryItemDoc,
    "title" | "source" | "durationLabel" | "mediaBlobKey" | "mediaMime" | "mediaName"
  >[] = [
    {
      title: "What happens if you don't sleep for 3 days?",
      source: "Google Drive · What Happens When - Videos · 01",
      durationLabel: "0:40",
      mediaBlobKey:
        "/library/01%20-%20What%20happens%20if%20you%20don%27t%20sleep%20for%203%20days.mp4",
      mediaMime: "video/mp4",
      mediaName: "01 - What happens if you don't sleep for 3 days.mp4",
    },
    {
      title: "What happens if you hold in a sneeze?",
      source: "Google Drive · What Happens When - Videos · 02",
      durationLabel: "0:35",
      mediaBlobKey:
        "/library/02%20-%20What%20happens%20if%20you%20hold%20in%20a%20sneeze.mp4",
      mediaMime: "video/mp4",
      mediaName: "02 - What happens if you hold in a sneeze.mp4",
    },
    {
      title: "What happens if you don't drink water for 3 days?",
      source: "Google Drive · What Happens When - Videos · 03",
      durationLabel: "0:40",
      mediaBlobKey:
        "/library/03%20-%20What%20happens%20if%20you%20don%27t%20drink%20water%20for%203%20days.mp4",
      mediaMime: "video/mp4",
      mediaName: "03 - What happens if you don't drink water for 3 days.mp4",
    },
    {
      title: "What happens if the Moon disappeared?",
      source: "Google Drive · What Happens When - Videos · 04",
      durationLabel: "0:39",
      mediaBlobKey:
        "/library/04%20-%20What%20happens%20if%20the%20Moon%20disappeared.mp4",
      mediaMime: "video/mp4",
      mediaName: "04 - What happens if the Moon disappeared.mp4",
    },
    {
      title: "What happens if you crack your knuckles every day?",
      source: "Google Drive · What Happens When - Videos · 05",
      durationLabel: "0:34",
      mediaBlobKey:
        "/library/05%20-%20What%20happens%20if%20you%20crack%20your%20knuckles%20every%20day.mp4",
      mediaMime: "video/mp4",
      mediaName: "05 - What happens if you crack your knuckles every day.mp4",
    },
    {
      title: "What happens if all the bees disappeared?",
      source: "Google Drive · What Happens When - Videos · 06",
      durationLabel: "0:40",
      mediaBlobKey:
        "/library/06%20-%20What%20happens%20if%20all%20the%20bees%20disappeared.mp4",
      mediaMime: "video/mp4",
      mediaName: "06 - What happens if all the bees disappeared.mp4",
    },
  ];
  for (const item of library) await ensureLibraryItem(db, item);

  return { groups: 2, channels: 3, library: 6 };
}
