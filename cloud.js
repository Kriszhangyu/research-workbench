import { parseBackup, workspace } from './model.js?v=1.2.0';

// This is the public Web App configuration. Keep administrative credentials out of the site.
const firebaseConfig = {
  apiKey: 'AIzaSyAQY4NYLnivr3vUCanF40eH9Rnb_3YLICY',
  authDomain: 'research-workbench-4b963.firebaseapp.com',
  projectId: 'research-workbench-4b963',
  appId: '1:832473287964:web:b4b9dcd58321e6c26abed9',
};
export const cloudEnabled = Boolean(firebaseConfig);
const sdk = 'https://www.gstatic.com/firebasejs/13.4.0/';
const pieceSize = 230_000;
const accountDomain = '@research-workbench.invalid';

export function accountAddress(username) {
  const normalized = username.trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9_-]{2,31}$/.test(normalized)) {
    throw new Error('用户名须为 3–32 位英文字母、数字、下划线或连字符，且以字母或数字开头。');
  }
  // Firebase's password provider uses an email-shaped identifier. This address cannot receive mail.
  return normalized + accountDomain;
}

export function accountName(address) {
  return address?.endsWith(accountDomain) ? address.slice(0, -accountDomain.length) : '已登录';
}
const maxPieces = 12;

export class SyncConflict extends Error {}

export function workspacePieces(data) {
  const serial = JSON.stringify(data);
  const pieces = [];
  let start = 0;
  while (start < serial.length) {
    let end = Math.min(start + pieceSize, serial.length);
    // Keep a surrogate pair together when a piece ends inside an emoji.
    const tail = serial.charCodeAt(end - 1);
    if (end < serial.length && tail >= 0xD800 && tail <= 0xDBFF) end -= 1;
    pieces.push(serial.slice(start, end));
    start = end;
  }
  if (pieces.length > maxPieces) throw new Error('工作台记录超出本版本的同步容量，当前修改未保存。');
  return pieces;
}

function manifest(snapshot) {
  if (!snapshot.exists()) return { revision: 0, parts: 0 };
  const value = snapshot.data();
  if (!Number.isSafeInteger(value.revision) || value.revision < 1
    || !Number.isInteger(value.parts) || value.parts < 1 || value.parts > maxPieces) {
    throw new Error('无法读取云端工作台版本。');
  }
  return value;
}

export async function connectCloud() {
  if (!cloudEnabled) return null;
  const [appSdk, auth, fs] = await Promise.all([
    import(sdk + 'firebase-app.js'),
    import(sdk + 'firebase-auth.js'),
    import(sdk + 'firebase-firestore.js'),
  ]);
  const app = appSdk.initializeApp(firebaseConfig);
  const access = auth.getAuth(app);
  const db = fs.getFirestore(app);
  const userDoc = uid => fs.doc(db, 'workspaces', uid);
  const pieceDoc = (uid, index) => fs.doc(db, 'workspaces', uid, 'parts', String(index));
  const guard = uid => {
    if (access.currentUser?.uid !== uid) throw new Error('账号已切换，请重新操作。');
  };

  return {
    signIn: (username, password) => auth.signInWithEmailAndPassword(access, accountAddress(username), password),
    signUp: (username, password) => auth.createUserWithEmailAndPassword(access, accountAddress(username), password),
    signOut: () => auth.signOut(access),
    onUser: callback => auth.onAuthStateChanged(access, callback),
    watch(uid, changed, failed) {
      guard(uid);
      return fs.onSnapshot(userDoc(uid), { includeMetadataChanges: true }, snapshot => {
        if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return;
        try {
          changed(manifest(snapshot).revision);
        } catch (error) {
          failed(error);
        }
      }, failed);
    },
    read(uid) {
      guard(uid);
      return fs.runTransaction(db, async transaction => {
        const { revision, parts } = manifest(await transaction.get(userDoc(uid)));
        if (!parts) return { revision, data: workspace() };
        const snapshots = await Promise.all(Array.from({ length: parts },
          (_, index) => transaction.get(pieceDoc(uid, index))));
        const content = snapshots.map(snapshot => {
          const piece = snapshot.data();
          if (piece?.revision !== revision || typeof piece.content !== 'string') throw new SyncConflict();
          return piece.content;
        }).join('');
        guard(uid);
        return { revision, data: parseBackup(content) };
      }, { maxAttempts: 3 });
    },
    write(uid, expected, data) {
      guard(uid);
      const pieces = workspacePieces(data);
      return fs.runTransaction(db, async transaction => {
        const ref = userDoc(uid);
        const { revision, parts } = manifest(await transaction.get(ref));
        if (revision !== expected) throw new SyncConflict();
        guard(uid);
        const updated = revision + 1;
        transaction.set(ref, { revision: updated, parts: pieces.length });
        pieces.forEach((content, index) => transaction.set(pieceDoc(uid, index), { revision: updated, content }));
        for (let index = pieces.length; index < parts; index += 1) transaction.delete(pieceDoc(uid, index));
        return updated;
      }, { maxAttempts: 3 });
    },
  };
}

