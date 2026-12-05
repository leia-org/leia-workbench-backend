// One-off cleanup: clipboard events used to keep the text that was copied,
// cut or pasted (`content`) plus a preview and a hash of it. Data protection
// does not allow keeping any of that, so it is removed from events stored
// before the change. Length, lines and every other fact about the text stay.
//
//   MONGO_URI=mongodb://... node scripts/purge-clipboard-text.js           (dry run)
//   MONGO_URI=mongodb://... node scripts/purge-clipboard-text.js --apply
//
// Safe to run more than once.
import mongoose from 'mongoose';
import { pathToFileURL } from 'url';

const COLLECTION = 'events';
export const CLIPBOARD_TYPES = ['clipboard_copy', 'clipboard_cut', 'clipboard_paste'];

// Clipboard events that still hold any trace of their text.
export const WITH_TEXT = {
  type: { $in: CLIPBOARD_TYPES },
  $or: [
    { content: { $exists: true } },
    { 'payload.preview': { $exists: true } },
    { 'payload.hash': { $exists: true } },
    { hasContent: true },
  ],
};

/**
 * @param {import('mongodb').Db} db
 * @param {{ apply?: boolean }} [options] - Without `apply` nothing is written.
 * @returns {Promise<{ found: number, purged: number }>}
 */
export async function purgeClipboardText(db, { apply = false } = {}) {
  const events = db.collection(COLLECTION);
  const found = await events.countDocuments(WITH_TEXT);
  if (!apply || found === 0) return { found, purged: 0 };
  const { modifiedCount } = await events.updateMany(WITH_TEXT, {
    $unset: { content: '', 'payload.preview': '', 'payload.hash': '' },
    $set: { hasContent: false, contentTruncated: false },
  });
  return { found, purged: modifiedCount };
}

async function main() {
  const apply = process.argv.includes('--apply');
  if (!process.env.MONGO_URI) {
    console.error('MONGO_URI is required');
    process.exit(1);
  }
  await mongoose.connect(process.env.MONGO_URI);
  try {
    const { found, purged } = await purgeClipboardText(mongoose.connection.db, { apply });
    console.log(
      apply
        ? `Removed the text of ${purged} of ${found} clipboard events.`
        : `${found} clipboard events still hold text. Run again with --apply to remove it.`
    );
  } finally {
    await mongoose.disconnect();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
