// 獨立 Firebase 專案 (notes-board-9f253) + Cloudinary $0 無卡圖床設定
export const FIREBASE_CONFIG = {
  apiKey: "AIzaSyBw6GtY4VGmbctqF1zDTxKEyhW4fAOFsc4",
  authDomain: "notes-board-9f253.firebaseapp.com",
  projectId: "notes-board-9f253",
  appId: "1:976763573672:web:bef5614b287fcba2d3f99d"
};

export const FIRESTORE_ROOT = 'notes_boards';

export const CLOUDINARY_CONFIG = {
  cloudName: "",
  uploadPreset: ""
};

export function isFirebaseReady() {
  return Boolean(FIREBASE_CONFIG.apiKey && FIREBASE_CONFIG.projectId);
}

export function isCloudinaryReady() {
  return Boolean(CLOUDINARY_CONFIG.cloudName && CLOUDINARY_CONFIG.uploadPreset);
}
