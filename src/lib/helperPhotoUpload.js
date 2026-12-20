import { addDoc, collection } from 'firebase/firestore';
import { db, appId } from './firebase';
import { uploadPhotoToNas } from './uploadToNas';
import { guestPhotoRejection } from './guestPhotoFile';

/**
 * A helper with 上傳相片 uploads one photo to the couple's album.
 * The upload proxy checks the helper doc (active, this event,
 * canUploadPhotos); the Firestore rule checks the same before the
 * photo doc is written. uploadAuthUid lets an upload-only helper
 * list their own photos.
 */
export async function uploadHelperPhoto({ file, ownerUid, eventId, user, onProgress }) {
  const rejection = guestPhotoRejection(file);
  if (rejection) throw new Error(rejection);
  const uploaderName = user.displayName || user.email || '兄弟姊妹';
  const { url, thumbnailUrl } = await uploadPhotoToNas({
    file,
    eventId,
    guestId: user.uid,
    ownerUid,
    uploaderName,
    onProgress,
  });
  await addDoc(collection(db, 'artifacts', appId, 'users', ownerUid, 'events', eventId, 'photos'), {
    eventId,
    url,
    thumbnailUrl: thumbnailUrl || url,
    uploaderId: user.uid,
    uploaderName,
    createdAt: Date.now(),
    uploadAuthUid: user.uid,
  });
}
