import { Router } from 'express';
import { createHash, randomUUID } from 'node:crypto';
import multer from 'multer';
import { mkdir } from 'node:fs/promises';
import { profileUploadsDir as profileUploadDir } from '../storage.js';
import { getDatabasePool } from '../db.js';

import { readFile, unlink } from 'node:fs/promises';

function hasValidImageSignature(buffer, mimeType) {
  if (!buffer || buffer.length < 12) return false;
  if (mimeType === 'image/jpeg') return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  if (mimeType === 'image/png') return buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (mimeType === 'image/webp') return buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP';
  return false;
}

const router = Router();
const hash = value => createHash('sha256').update(value).digest('hex');
const usernamePattern = /^[a-zA-Z0-9._]{3,30}$/;
const reservedUsernames = new Set(['me','admin','login','join','dashboard','account','verify-email']);
const profileImageTypes = new Set(['image/jpeg','image/png','image/webp']);
const profileUpload = multer({
  storage: multer.diskStorage({
    destination: async (_req,_file,cb) => { try { await mkdir(profileUploadDir,{recursive:true}); cb(null,profileUploadDir); } catch(error) { cb(error); } },
    filename: (_req,file,cb) => cb(null,randomUUID()+({ 'image/jpeg':'.jpg','image/png':'.png','image/webp':'.webp' }[file.mimetype]||'.img'))
  }),
  limits: { fileSize:8*1024*1024, files:1 },
  fileFilter: (_req,file,cb) => cb(profileImageTypes.has(file.mimetype)?null:new Error('Only JPG, PNG and WebP images are allowed.'),profileImageTypes.has(file.mimetype))
});


async function getSessionUser(req) {
  const raw = req.cookies?.chaksbook_session;
  if (!raw) return null;
  const [rows] = await getDatabasePool().execute(
    `SELECT u.id, u.username, u.display_name, u.email, u.avatar_url, u.cover_url, u.bio, u.location, u.website, u.role, u.account_status
     FROM user_sessions s JOIN users u ON u.id=s.user_id
     WHERE s.token_hash=? AND s.expires_at>UTC_TIMESTAMP() AND u.deleted_at IS NULL
       AND u.account_status IN ('active','pending') LIMIT 1`,
    [hash(raw)]
  );
  return rows[0] || null;
}

router.get('/me', async (req, res) => {
  const user = await getSessionUser(req);
  if (!user) return res.status(401).json({ error: 'লগইন করুন।' });
  return res.json({ profile: user });
});

router.get('/:username', async (req, res) => {
  const username = String(req.params.username || '').toLowerCase();
  const [rows] = await getDatabasePool().execute(
    `SELECT id, username, display_name, avatar_url, cover_url, bio, location, website, role, created_at
     FROM users WHERE username=? AND account_status='active' AND deleted_at IS NULL LIMIT 1`,
    [username]
  );
  if (!rows.length) return res.status(404).json({ error: 'প্রোফাইলটি পাওয়া যায়নি।' });
  const profile = rows[0];
  const [posts] = await getDatabasePool().execute(
    `SELECT id, body, published_at FROM posts
     WHERE author_id=? AND status='published' AND deleted_at IS NULL
     ORDER BY published_at DESC LIMIT 20`,
    [profile.id]
  );
  return res.json({ profile, posts });
});


router.get('/me/media', async (req,res) => {
  const user=await getSessionUser(req);
  if(!user) return res.status(401).json({error:'Log in to choose a photo.'});
  try {
    const [rows]=await getDatabasePool().query(
      `SELECT pa.media_url FROM post_attachments pa
       INNER JOIN posts p ON p.id=pa.post_id
       WHERE p.status='published' AND p.deleted_at IS NULL
         AND pa.media_url IS NOT NULL AND pa.media_url <> ''
       GROUP BY pa.media_url ORDER BY MAX(pa.created_at) DESC LIMIT 100`);
    return res.json({photos:rows.map(row=>row.media_url)});
  } catch(error) {
    console.error('Could not load member photo library:',error);
    return res.status(500).json({error:'Could not load existing group photos. You can still upload a new photo.'});
  }
});

router.post('/me/upload', async (req,res) => {
  const user=await getSessionUser(req);
  if(!user) return res.status(401).json({error:'Log in to upload a profile photo.'});
  profileUpload.single('photo')(req,res,async error=>{
    if(error) return res.status(400).json({error:error.message||'Image upload failed.'});
    if(!req.file) return res.status(400).json({error:'Choose an image first.'});
    try {
      const image = await readFile(req.file.path);
      if (!hasValidImageSignature(image, req.file.mimetype)) {
        await unlink(req.file.path);
        return res.status(400).json({error:'The uploaded file is not a valid JPEG, PNG or WebP image.'});
      }
    } catch (validationError) {
      try { await unlink(req.file.path); } catch {}
      console.error('Profile image validation failed:', validationError);
      return res.status(400).json({error:'The image could not be validated. Please try another file.'});
    }
    return res.status(201).json({url:'/uploads/profiles/'+req.file.filename});
  });
});

router.patch('/me', async (req, res) => {
  const user = await getSessionUser(req);
  if (!user) return res.status(401).json({ error: 'লগইন করুন।' });
  const username = String(req.body?.username || '').trim().toLowerCase();
  const displayName = String(req.body?.displayName || '').trim();
  const bio = String(req.body?.bio || '').trim();
  const location = String(req.body?.location || '').trim();
  const website = String(req.body?.website || '').trim();
  const avatarUrl = String(req.body?.avatarUrl || '').trim();
  const coverUrl = String(req.body?.coverUrl || '').trim();
  if (!usernamePattern.test(username) || reservedUsernames.has(username)) return res.status(400).json({ error: 'Choose a username with 3–30 letters, numbers, dots or underscores. This username may be reserved.' });
  if (displayName.length < 2 || displayName.length > 80) return res.status(400).json({ error: 'নাম ২ থেকে ৮০ অক্ষরের মধ্যে হতে হবে।' });
  if (bio.length > 500 || location.length > 120 || website.length > 255) return res.status(400).json({ error: 'প্রোফাইলের কোনো তথ্য নির্ধারিত সীমা ছাড়িয়েছে।' });
  for (const url of [avatarUrl, coverUrl]) {
    if (url && (url.length > 2048 || !/^https:\/\//i.test(url) && !url.startsWith('/uploads/'))) return res.status(400).json({ error: 'Choose a valid profile image.' });
  }
  if (website && !/^https?:\/\//i.test(website)) return res.status(400).json({ error: 'Website link must start with http:// or https://.' });
  try {
    await getDatabasePool().execute(
      'UPDATE users SET username=?, display_name=?, bio=?, location=?, website=?, avatar_url=?, cover_url=? WHERE id=?',
      [username, displayName, bio || null, location || null, website || null, avatarUrl || null, coverUrl || null, user.id]
    );
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'এই username ইতিমধ্যে ব্যবহৃত হচ্ছে। অন্যটি বেছে নিন।' });
    throw error;
  }
  const [rows] = await getDatabasePool().execute(
    'SELECT id, username, display_name, email, avatar_url, cover_url, bio, location, website, role, account_status FROM users WHERE id=? LIMIT 1',
    [user.id]
  );
  return res.json({ profile: rows[0], message: 'প্রোফাইল আপডেট করা হয়েছে।' });
});

export default router;
