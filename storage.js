import path from 'node:path';

// Keep uploaded media outside Hostinger's versioned deployment directory.
// Hostinger keeps the account home directory across application releases.
export const uploadsRoot = process.env.CHAKSBOOK_UPLOADS_DIR
  ? path.resolve(process.env.CHAKSBOOK_UPLOADS_DIR)
  : path.join(process.env.HOME || '/home', 'chaksbook-uploads');

export const groupUploadsDir = path.join(uploadsRoot, 'group');
export const profileUploadsDir = path.join(uploadsRoot, 'profiles');
export const postUploadsDir = path.join(uploadsRoot, 'posts');
