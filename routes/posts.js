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

async function savePostMentions(pool,postId,authorId,body){
  const names=[...new Set([...String(body||'').matchAll(/@([A-Za-z0-9._]{3,30})/g)].map(match=>match[1].toLowerCase()))].slice(0,20);
  if(!names.length)return [];
  const [members]=await pool.query(`SELECT id FROM users WHERE LOWER(username) IN (${names.map(()=>'?').join(',')}) AND id<>? AND account_status='active' AND deleted_at IS NULL`,[...names,authorId]);
  for(const member of members) await pool.execute('INSERT IGNORE INTO post_mentions (post_id,mentioned_user_id) VALUES (?,?)',[postId,member.id]);
  return members;
}
async function notifyPostMentions(pool,postId,actorId){
  await pool.execute(
    "INSERT INTO notifications (recipient_id,actor_id,type,entity_type,entity_id,message) SELECT pm.mentioned_user_id,?,'tag','post',?,'আপনাকে একটি পোস্টে উল্লেখ করা হয়েছে।' FROM post_mentions pm JOIN users u ON u.id=pm.mentioned_user_id WHERE pm.post_id=? AND pm.mentioned_user_id<>? AND u.account_status='active' AND u.deleted_at IS NULL AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.recipient_id=pm.mentioned_user_id AND n.actor_id=? AND n.type='tag' AND n.entity_type='post' AND n.entity_id=?)",
    [actorId,postId,postId,actorId,actorId,postId]
  );
}

function isValidImageFile(file) {
  const buffer = file.buffer;
  if (!buffer || buffer.length < 12) return false;

  if (file.mimetype === 'image/jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (file.mimetype === 'image/png') {
    return buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  }
  if (file.mimetype === 'image/webp') {
    return buffer.toString('ascii', 0, 4) === 'RIFF'
      && buffer.toString('ascii', 8, 12) === 'WEBP';
  }
  return false;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { files: 10, fileSize: 8 * 1024 * 1024 }
});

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
    if (files.some(file => !isValidImageFile(file))) {
      return res.status(400).json({ error: 'ছবির ফাইলটি সঠিক নয়। JPEG, PNG অথবা WebP ছবি আপলোড করুন।' });
    }
    const isStaff = ['admin', 'moderator'].includes(members[0].role);
    const status = isStaff ? 'published' : 'pending';
    const [result] = await pool.execute(
      'INSERT INTO posts (author_id, body, status, published_at) VALUES (?, ?, ?, ?)',
      [members[0].id, body, status, isStaff ? new Date() : null]
    );
    await savePostMentions(pool,result.insertId,members[0].id,body);
    if (isStaff) await notifyPostMentions(pool,result.insertId,members[0].id);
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


async function getActiveMember(req) {
  const rawSession=req.cookies?.chaksbook_session;
  if(!rawSession)return null;
  const [rows]=await getDatabasePool().execute(`SELECT u.id,u.role,u.account_status FROM user_sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>UTC_TIMESTAMP() AND u.deleted_at IS NULL LIMIT 1`,[hash(rawSession)]);
  return rows[0]||null;
}
router.patch('/:postId',async(req,res)=>{
  try{
    const member=await getActiveMember(req);if(!member||member.account_status!=='active')return res.status(403).json({error:'পোস্ট সম্পাদনা করতে অনুমোদিত সদস্য হতে হবে।'});
    const postId=Number(req.params.postId),body=String(req.body?.body??'').trim();if(!Number.isSafeInteger(postId)||postId<1||body.length>10000)return res.status(400).json({error:'পোস্টের তথ্য সঠিক নয়।'});
    const pool=getDatabasePool(),[posts]=await pool.execute('SELECT id,author_id FROM posts WHERE id=? LIMIT 1',[postId]);if(!posts.length)return res.status(404).json({error:'পোস্টটি পাওয়া যায়নি。'});
    if(Number(posts[0].author_id)!==Number(member.id))return res.status(403).json({error:'শুধু মূল পোস্টদাতা নিজের পোস্ট সম্পাদনা করতে পারবেন।'});
    if(!body){const [photos]=await pool.execute('SELECT id FROM post_attachments WHERE post_id=? LIMIT 1',[postId]);if(!photos.length)return res.status(400).json({error:'পোস্টে লেখা অথবা অন্তত একটি ছবি থাকতে হবে।'});}
    await pool.execute('UPDATE posts SET body=? WHERE id=?',[body||null,postId]);
    await pool.execute('DELETE FROM post_mentions WHERE post_id=?',[postId]);
    await savePostMentions(pool,postId,member.id,body);
    return res.json({message:'পোস্ট সম্পাদনা করা হয়েছে।',body:body||null});
  }catch(error){console.error('Post edit failed:',error);return res.status(500).json({error:'পোস্ট সম্পাদনা করা যায়নি।'});}
});
router.delete('/:postId',async(req,res)=>{
  try{
    const member=await getActiveMember(req);if(!member||member.account_status!=='active')return res.status(403).json({error:'পোস্ট মুছতে অনুমোদিত সদস্য হতে হবে。'});
    const postId=Number(req.params.postId);if(!Number.isSafeInteger(postId)||postId<1)return res.status(400).json({error:'পোস্টের তথ্য সঠিক নয়।'});
    const pool=getDatabasePool(),[posts]=await pool.execute('SELECT id,author_id FROM posts WHERE id=? LIMIT 1',[postId]);if(!posts.length)return res.status(404).json({error:'পোস্টটি পাওয়া যায়নি।'});
    if(Number(posts[0].author_id)!==Number(member.id)&&member.role!=='admin')return res.status(403).json({error:'শুধু নিজের পোস্ট অথবা অ্যাডমিন হিসেবে যেকোনো পোস্ট মুছতে পারবেন।'});
    const [attachments]=await pool.execute('SELECT media_url FROM post_attachments WHERE post_id=?',[postId]);const connection=await pool.getConnection();
    try{await connection.beginTransaction();await connection.execute('DELETE FROM post_attachments WHERE post_id=?',[postId]);await connection.execute('DELETE FROM posts WHERE id=?',[postId]);await connection.commit();}catch(error){await connection.rollback();throw error;}finally{connection.release();}
    for(const item of attachments){const url=String(item.media_url||'');if(url.startsWith('/uploads/posts/'))try{await fs.unlink(path.join(postUploadsDir,path.basename(url)));}catch(error){if(error.code!=='ENOENT')console.error('Could not remove post image:',error);}}
    return res.json({message:'পোস্টটি মুছে ফেলা হয়েছে।'});
  }catch(error){console.error('Post deletion failed:',error);return res.status(500).json({error:'পোস্ট মুছে ফেলা যায়নি।'});}
});
export default router;
