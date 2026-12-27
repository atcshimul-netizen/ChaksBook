import { Router } from 'express';
import multer from 'multer';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { groupUploadsDir as uploadDir } from '../storage.js';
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
const allowed = new Set(['image/jpeg','image/png','image/webp']);
const upload = multer({
  storage: multer.diskStorage({
    destination: async (_req,_file,cb) => { try { await mkdir(uploadDir,{recursive:true}); cb(null,uploadDir); } catch(error) { cb(error); } },
    filename: (_req,file,cb) => cb(null, randomUUID()+({ 'image/jpeg':'.jpg','image/png':'.png','image/webp':'.webp' }[file.mimetype] || '.img'))
  }),
  limits: { fileSize: 8*1024*1024, files: 1 },
  fileFilter: (_req,file,cb) => cb(allowed.has(file.mimetype) ? null : new Error('Only JPG, PNG and WebP images are allowed.'), allowed.has(file.mimetype))
});
async function getUser(req) {
  const token=req.cookies?.chaksbook_session;
  if(!token) return null;
  const [rows]=await getDatabasePool().execute(
    `SELECT u.id,u.role,u.account_status FROM user_sessions s JOIN users u ON u.id=s.user_id
     WHERE s.token_hash=? AND s.expires_at>UTC_TIMESTAMP() AND u.deleted_at IS NULL LIMIT 1`,[hash(token)]);
  return rows[0] || null;
}
async function requireAdmin(req,res,next) {
  try { const user=await getUser(req); if(!user || user.account_status!=='active') return res.status(401).json({error:'Log in with an active admin account.'}); if(user.role!=='admin') return res.status(403).json({error:'Only admins can update group photos.'}); req.admin=user; next(); }
  catch(error){next(error);}
}
router.get('/',async(_req,res)=>{
  const [rows]=await getDatabasePool().query("SELECT setting_key,setting_value FROM group_settings WHERE setting_key IN ('cover_photo_url','profile_photo_url')");
  const decode = value => {
    if (value == null) return null;
    try { return JSON.parse(value); } catch { return value; }
  };
  const settings=Object.fromEntries(rows.map(row=>[row.setting_key,decode(row.setting_value)]));
  res.json({coverPhotoUrl:settings.cover_photo_url||null,profilePhotoUrl:settings.profile_photo_url||null});
});
router.get('/media',requireAdmin,async(_req,res)=>{
  try {
    const [rows]=await getDatabasePool().query(
      `SELECT pa.media_url
       FROM post_attachments pa
       INNER JOIN posts p ON p.id=pa.post_id
       WHERE p.status='published' AND p.deleted_at IS NULL
         AND pa.media_url IS NOT NULL AND pa.media_url <> ''
       GROUP BY pa.media_url
       ORDER BY MAX(pa.created_at) DESC
       LIMIT 100`);
    return res.json({photos:rows.map(row=>row.media_url)});
  } catch(error) {
    console.error('Could not load existing group photos:',error);
    return res.status(500).json({error:'Could not load existing group photos. You can still upload a new photo.'});
  }
});
router.post('/upload',requireAdmin,(req,res)=>{
  upload.single('photo')(req,res,async error=>{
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
      console.error('Group image validation failed:', validationError);
      return res.status(400).json({error:'The image could not be validated. Please try another file.'});
    }
    return res.status(201).json({url:'/uploads/group/'+req.file.filename});
  });
});
router.patch('/',requireAdmin,async(req,res)=>{
  try {
    const field=req.body?.field, url=String(req.body?.url||'').trim();
    const keys={cover:'cover_photo_url',profile:'profile_photo_url'};
    if(!keys[field] || !url || url.length>2048 || !/^https?:\/\//i.test(url) && !url.startsWith('/uploads/group/')) return res.status(400).json({error:'Choose a valid group image.'});
    await getDatabasePool().execute(
      `INSERT INTO group_settings (setting_key,setting_value,updated_by) VALUES (?,?,?)
       ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value),updated_by=VALUES(updated_by)`,
      [keys[field],JSON.stringify(url),req.admin.id]);
    await getDatabasePool().execute(
      "INSERT INTO moderation_actions (actor_id,action_type,target_type,target_id,details) VALUES (?,?,'group',NULL,?)",
      [req.admin.id,field==='cover'?'group_cover_photo_updated':'group_profile_photo_updated',JSON.stringify({url})]);
    return res.json({field,url,message:'Group photo updated.'});
  } catch(error) {
    console.error('Could not save group photo:',error);
    return res.status(500).json({error:'The photo was uploaded, but ChaksBook could not save the group photo setting. Please try again.'});
  }
});
export default router;
