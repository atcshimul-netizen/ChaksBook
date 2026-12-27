import { Router } from 'express';
import { createHash, randomUUID } from 'node:crypto';
import multer from 'multer';
import fs from 'node:fs/promises';
import path from 'node:path';
import { uploadsRoot } from '../storage.js';
import { getDatabasePool } from '../db.js';

const router = Router();
const hash = value => createHash('sha256').update(value).digest('hex');
const postUploadsDir = path.join(uploadsRoot, 'posts');
const upload = multer({ storage: multer.memoryStorage(), limits: { files: 10, fileSize: 8 * 1024 * 1024 }, fileFilter: (_req,file,callback) => callback(null, ['image/jpeg','image/png','image/webp'].includes(file.mimetype)) });

router.post('/', (req,res,next)=>upload.array('photos',10)(req,res,error=>{if(error)return res.status(400).json({error:'ছবি আপলোড করা যায়নি। JPEG, PNG বা WebP ছবি দিন (প্রতি ছবি সর্বোচ্চ ৮ MB, সর্বোচ্চ ১০টি)।'});next();}), async (req, res) => {
  try {
    const rawSession = req.cookies?.chaksbook_session;
    if (!rawSession) return res.status(401).json({ error: 'পোস্ট করতে লগইন করুন।' });
    const pool = getDatabasePool();
    const [members] = await pool.execute(
      `SELECT u.id, u.account_status, u.role FROM user_sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > UTC_TIMESTAMP()
         AND u.deleted_at IS NULL LIMIT 1`,
      [hash(rawSession)]
    );
    if (!members.length || members[0].account_status !== 'active') {
      return res.status(403).json({ error: 'শুধু অনুমোদিত সদস্যরা পোস্ট করতে পারবেন।' });
    }
    const body = String(req.body?.body || '').trim();
    const files = req.files || [];
    if ((!body && !files.length) || body.length > 10000) {
      return res.status(400).json({ error: 'পোস্টে লেখা অথবা অন্তত একটি ছবি যোগ করুন। লেখার সীমা ১০,০০০ অক্ষর।' });
    }
    if (files.some(file => !['image/jpeg','image/png','image/webp'].includes(file.mimetype))) {
      return res.status(400).json({ error: 'শুধু JPEG, PNG অথবা WebP ছবি আপলোড করা যাবে।' });
    }
    const isStaff = ['admin', 'moderator'].includes(members[0].role);
    const status = isStaff ? 'published' : 'pending';
    const [result] = await pool.execute(
      'INSERT INTO posts (author_id, body, status, published_at) VALUES (?, ?, ?, ?)',
      [members[0].id, body, status, isStaff ? new Date() : null]
    );
    if (files.length) {
      await fs.mkdir(postUploadsDir,{recursive:true});
      for (let index=0; index<files.length; index++) {
        const file=files[index];
        const extension=file.mimetype==='image/png'?'.png':file.mimetype==='image/webp'?'.webp':'.jpg';
        const filename=randomUUID()+extension;
        await fs.writeFile(path.join(postUploadsDir,filename),file.buffer,{flag:'wx'});
        await pool.execute('INSERT INTO post_attachments (post_id,media_url,media_type,original_filename,sort_order) VALUES (?, ?, \'image\', ?, ?)',[result.insertId,'/uploads/posts/'+filename,String(file.originalname||'photo').slice(0,255),index]);
      }
    }
    if (isStaff) {
      await pool.execute(
        "INSERT INTO moderation_actions (actor_id, action_type, target_type, target_id, details) VALUES (?, 'staff_post_published', 'post', ?, JSON_OBJECT('source', 'staff_composer'))",
        [members[0].id, result.insertId]
      );
    }
    return res.status(201).json({
      message: isStaff ? 'আপনার পোস্টটি সরাসরি প্রকাশ করা হয়েছে।' : 'পোস্টটি জমা হয়েছে। অনুমোদনের পর এটি গ্রুপে দেখা যাবে।',
      postId: result.insertId,
      status
    });
  } catch (error) {
    console.error('Post submission failed:', error);
    return res.status(500).json({ error: 'পোস্ট জমা দেওয়া যায়নি। আবার চেষ্টা করুন।' });
  }
});

export default router;
