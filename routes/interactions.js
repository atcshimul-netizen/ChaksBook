import { Router } from 'express';
import { createHash } from 'node:crypto';
import { getDatabasePool } from '../db.js';

const router = Router();
const hash = value => createHash('sha256').update(value).digest('hex');
const allowedReactions = new Set(['tea','love','haha','wow','sad','angry']);


async function resolveMentions(pool,text,authorId){
  const names=[...new Set([...String(text||'').matchAll(/@([A-Za-z0-9._]{3,30})/g)].map(match=>match[1].toLowerCase()))].slice(0,20);
  if(!names.length)return [];
  const placeholders=names.map(()=>'?').join(',');
  const [rows]=await pool.query(`SELECT id,username,display_name FROM users WHERE LOWER(username) IN (${placeholders}) AND id<>? AND account_status='active' AND deleted_at IS NULL`,[...names,authorId]);
  return rows;
}
async function storeMentions(pool,table,idColumn,id,users,actorId,entityType){
  const tableName=table==='post_mentions'?'post_mentions':'comment_mentions';
  const fk=table==='post_mentions'?'post_id':'comment_id';
  for(const person of users){
    const [inserted]=await pool.execute(`INSERT IGNORE INTO ${tableName} (${fk},mentioned_user_id) VALUES (?,?)`,[id,person.id]);
    if(inserted.affectedRows) await pool.execute("INSERT INTO notifications (recipient_id,actor_id,type,entity_type,entity_id,message) VALUES (?,?,'tag',?,?,?)",[person.id,actorId,entityType,id,'আপনাকে একটি পোস্ট বা মন্তব্যে উল্লেখ করা হয়েছে।']);
  }
}

async function currentUser(req) {
  const raw = req.cookies?.chaksbook_session;
  if (!raw) return null;
  const [rows] = await getDatabasePool().execute(
    `SELECT u.id, u.display_name, u.account_status
     FROM user_sessions s JOIN users u ON u.id=s.user_id
     WHERE s.token_hash=? AND s.expires_at>UTC_TIMESTAMP()
       AND u.deleted_at IS NULL AND u.account_status='active' LIMIT 1`,
    [hash(raw)]
  );
  return rows[0] || null;
}

router.post('/posts/:postId/reaction', async (req,res) => {
  const user = await currentUser(req);
  if (!user) return res.status(401).json({error:'রিঅ্যাকশন দিতে অনুমোদিত সদস্য হিসেবে লগইন করুন।'});
  const postId = Number(req.params.postId);
  const reaction = req.body?.reaction == null ? null : String(req.body.reaction);
  if (!Number.isSafeInteger(postId) || postId < 1 || (reaction && !allowedReactions.has(reaction))) {
    return res.status(400).json({error:'রিঅ্যাকশনটি সঠিক নয়।'});
  }
  const pool=getDatabasePool();
  const [posts]=await pool.execute("SELECT id,author_id FROM posts WHERE id=? AND status='published' AND deleted_at IS NULL LIMIT 1",[postId]);
  if(!posts.length) return res.status(404).json({error:'পোস্টটি পাওয়া যায়নি।'});
  if(reaction) {
    const [existing]=await pool.execute('SELECT reaction FROM post_reactions WHERE post_id=? AND user_id=? LIMIT 1',[postId,user.id]);
    await pool.execute(
      'INSERT INTO post_reactions (post_id,user_id,reaction) VALUES (?,?,?) ON DUPLICATE KEY UPDATE reaction=VALUES(reaction)',
      [postId,user.id,reaction]
    );
    if(!existing.length && posts[0].author_id!==user.id) {
      const [preference]=await pool.execute('SELECT enabled FROM post_notification_preferences WHERE user_id=? AND post_id=? LIMIT 1',[posts[0].author_id,postId]);
      if(!preference.length||preference[0].enabled) await pool.execute(
        "INSERT INTO notifications (recipient_id,actor_id,type,entity_type,entity_id,message) VALUES (?,?,'reaction','post',?,?)",
        [posts[0].author_id,user.id,postId,user.display_name+' আপনার পোস্টে রিঅ্যাকশন দিয়েছেন।']
      );
    }
  } else {
    await pool.execute('DELETE FROM post_reactions WHERE post_id=? AND user_id=?',[postId,user.id]);
  }
  const [[count]] = await pool.execute('SELECT COUNT(*) AS total FROM post_reactions WHERE post_id=?',[postId]);
  const [[mine]] = await pool.execute('SELECT reaction FROM post_reactions WHERE post_id=? AND user_id=? LIMIT 1',[postId,user.id]);
  return res.json({reaction:mine?.reaction || null,reactionCount:Number(count.total)});
});

router.get('/members/search',async(req,res)=>{
  const user=await currentUser(req);if(!user)return res.status(401).json({error:'লগইন করুন।'});
  const query=String(req.query.q||'').trim().replace(/^@/,'').slice(0,30);
  if(query.length<2)return res.json({members:[]});
  const [rows]=await getDatabasePool().execute("SELECT id,username,display_name,avatar_url FROM users WHERE account_status='active' AND deleted_at IS NULL AND LOWER(username) LIKE LOWER(?) ORDER BY username LIMIT 8",[`%${query}%`]);
  return res.json({members:rows});
});
router.get('/posts/:postId/comments', async (req,res) => {
  const postId=Number(req.params.postId);
  if(!Number.isSafeInteger(postId)||postId<1) return res.status(400).json({error:'পোস্টটি সঠিক নয়।'});
  const [posts]=await getDatabasePool().execute("SELECT id FROM posts WHERE id=? AND status='published' AND deleted_at IS NULL LIMIT 1",[postId]);
  if(!posts.length) return res.status(404).json({error:'পোস্টটি পাওয়া যায়নি।'});
  const user=await currentUser(req);
  const sort = ['newest','oldest'].includes(req.query.sort) ? req.query.sort : 'relevant';
  const order = sort === 'newest' ? 'c.created_at DESC,c.id DESC' : sort === 'oldest' ? 'c.created_at ASC,c.id ASC' : 'reaction_count DESC,c.created_at ASC,c.id ASC';
  const [rows]=await getDatabasePool().execute(
    `SELECT c.id,c.post_id,c.parent_id,c.body,c.status,c.created_at,c.edited_at,
            u.id AS author_id,u.username,u.display_name,u.avatar_url,
            (SELECT COUNT(*) FROM comment_reactions cr WHERE cr.comment_id=c.id) AS reaction_count,
            (SELECT reaction FROM comment_reactions cr WHERE cr.comment_id=c.id AND cr.user_id=? LIMIT 1) AS my_reaction
     FROM comments c JOIN users u ON u.id=c.author_id
     WHERE c.post_id=? AND c.status IN ('published','removed')
     ORDER BY ${order}`,
    [user?.id || 0,postId]
  );
  return res.json({comments:rows.map(c=>({
    id:c.id,parentId:c.parent_id,body:c.body,createdAt:c.created_at,edited:Boolean(c.edited_at),deleted:c.status==='removed',
    author:{id:c.author_id,username:c.username,name:c.display_name,avatarUrl:c.avatar_url},
    reactionCount:Number(c.reaction_count),myReaction:c.my_reaction || null
  }))});
});

router.post('/posts/:postId/comments', async (req,res) => {
  const user=await currentUser(req);
  if(!user) return res.status(401).json({error:'মন্তব্য করতে অনুমোদিত সদস্য হিসেবে লগইন করুন।'});
  const postId=Number(req.params.postId);
  const body=String(req.body?.body || '').trim();
  const parentId=req.body?.parentId == null ? null : Number(req.body.parentId);
  if(!Number.isSafeInteger(postId)||postId<1||!body||body.length>5000) return res.status(400).json({error:'মন্তব্য ১ থেকে ৫,০০০ অক্ষরের মধ্যে লিখুন।'});
  const pool=getDatabasePool();
  const [posts]=await pool.execute("SELECT id,author_id,comments_locked FROM posts WHERE id=? AND status='published' AND deleted_at IS NULL LIMIT 1",[postId]);
  if(!posts.length) return res.status(404).json({error:'পোস্টটি পাওয়া যায়নি।'});
  if(posts[0].comments_locked) return res.status(403).json({error:'এই পোস্টে মন্তব্য বন্ধ রাখা হয়েছে।'});
  let recipientId=posts[0].author_id;
  let type='comment';
  if(parentId!==null) {
    if(!Number.isSafeInteger(parentId)||parentId<1) return res.status(400).json({error:'রিপ্লাইয়ের তথ্য সঠিক নয়।'});
    const [parents]=await pool.execute("SELECT id,author_id FROM comments WHERE id=? AND post_id=? AND status='published' LIMIT 1",[parentId,postId]);
    if(!parents.length) return res.status(404).json({error:'যে মন্তব্যে রিপ্লাই দিচ্ছেন সেটি পাওয়া যায়নি।'});
    recipientId=parents[0].author_id;
    type='reply';
  }
  const [result]=await pool.execute(
    "INSERT INTO comments (post_id,author_id,parent_id,body,status) VALUES (?,?,?,?, 'published')",
    [postId,user.id,parentId,body]
  );
  const mentioned=await resolveMentions(pool,body,user.id);
  await storeMentions(pool,'comment_mentions','comment_id',result.insertId,mentioned,user.id,'comment');
  if(recipientId!==user.id) {
    const [preference]=await pool.execute('SELECT enabled FROM post_notification_preferences WHERE user_id=? AND post_id=? LIMIT 1',[recipientId,postId]);
    if(!preference.length||preference[0].enabled) await pool.execute(
      'INSERT INTO notifications (recipient_id,actor_id,type,entity_type,entity_id,message) VALUES (?,?,?,?,?,?)',
      [recipientId,user.id,type,'comment',result.insertId,user.display_name+(type==='reply'?' আপনার মন্তব্যে রিপ্লাই দিয়েছেন।':' আপনার পোস্টে মন্তব্য করেছেন।')]
    );
  }
  const [created]=await pool.execute(
    `SELECT c.id,c.parent_id,c.body,c.created_at,u.id AS author_id,u.username,u.display_name,u.avatar_url
     FROM comments c JOIN users u ON u.id=c.author_id WHERE c.id=? LIMIT 1`,
    [result.insertId]
  );
  const c=created[0];
  return res.status(201).json({comment:{id:c.id,parentId:c.parent_id,body:c.body,createdAt:c.created_at,edited:false,author:{id:c.author_id,username:c.username,name:c.display_name,avatarUrl:c.avatar_url},reactionCount:0,myReaction:null}});
});

router.get('/comments/:commentId/context', async (req,res) => {
  const commentId=Number(req.params.commentId);
  if(!Number.isSafeInteger(commentId)||commentId<1) return res.status(400).json({error:'মন্তব্যের তথ্য সঠিক নয়।'});
  const [rows]=await getDatabasePool().execute(
    "SELECT c.id,c.post_id FROM comments c JOIN posts p ON p.id=c.post_id WHERE c.id=? AND c.status='published' AND p.status='published' AND p.deleted_at IS NULL LIMIT 1",
    [commentId]
  );
  if(!rows.length) return res.status(404).json({error:'আলোচনাটি পাওয়া যায়নি।'});
  return res.json({postId:rows[0].post_id,commentId:rows[0].id});
});

router.patch('/comments/:commentId', async (req,res) => {
  const user=await currentUser(req);
  if(!user) return res.status(401).json({error:'মন্তব্য সম্পাদনা করতে লগইন করুন।'});
  const commentId=Number(req.params.commentId);
  const body=String(req.body?.body||'').trim();
  if(!Number.isSafeInteger(commentId)||commentId<1||!body||body.length>5000) return res.status(400).json({error:'মন্তব্য ১ থেকে ৫,০০০ অক্ষরের মধ্যে লিখুন।'});
  const [result]=await getDatabasePool().execute(
    "UPDATE comments SET body=?,edited_at=UTC_TIMESTAMP() WHERE id=? AND author_id=? AND status='published'",
    [body,commentId,user.id]
  );
  if(!result.affectedRows) return res.status(404).json({error:'মন্তব্যটি পাওয়া যায়নি অথবা আপনি এটি সম্পাদনা করতে পারবেন না।'});
  const pool=getDatabasePool();
  const mentioned=await resolveMentions(pool,body,user.id);
  const [existing]=await pool.execute('SELECT mentioned_user_id FROM comment_mentions WHERE comment_id=?',[commentId]);
  const keep=new Set(mentioned.map(person=>Number(person.id)));
  for(const item of existing) if(!keep.has(Number(item.mentioned_user_id))) await pool.execute('DELETE FROM comment_mentions WHERE comment_id=? AND mentioned_user_id=?',[commentId,item.mentioned_user_id]);
  await storeMentions(pool,'comment_mentions','comment_id',commentId,mentioned,user.id,'comment');
  const [rows]=await pool.execute('SELECT body,edited_at FROM comments WHERE id=?',[commentId]);
  return res.json({body:rows[0].body,edited:true,editedAt:rows[0].edited_at});
});

router.delete('/comments/:commentId', async (req,res) => {
  const user=await currentUser(req);
  if(!user) return res.status(401).json({error:'মন্তব্য মুছতে লগইন করুন।'});
  const commentId=Number(req.params.commentId);
  if(!Number.isSafeInteger(commentId)||commentId<1) return res.status(400).json({error:'মন্তব্যের তথ্য সঠিক নয়।'});
  const [result]=await getDatabasePool().execute(
    "UPDATE comments SET status='removed',body='এই মন্তব্যটি মুছে ফেলা হয়েছে।' WHERE id=? AND author_id=? AND status='published'",
    [commentId,user.id]
  );
  if(!result.affectedRows) return res.status(404).json({error:'মন্তব্যটি পাওয়া যায়নি অথবা আপনি এটি মুছতে পারবেন না।'});
  await getDatabasePool().execute('DELETE FROM comment_reactions WHERE comment_id=?',[commentId]);
  return res.json({message:'মন্তব্য মুছে ফেলা হয়েছে।'});
});

router.post('/comments/:commentId/reaction', async (req,res) => {
  const user=await currentUser(req);
  if(!user) return res.status(401).json({error:'রিঅ্যাকশন দিতে লগইন করুন।'});
  const commentId=Number(req.params.commentId);
  const reaction=req.body?.reaction==null?null:String(req.body.reaction);
  if(!Number.isSafeInteger(commentId)||commentId<1||(reaction&&!allowedReactions.has(reaction))) return res.status(400).json({error:'রিঅ্যাকশনটি সঠিক নয়।'});
  const [comments]=await getDatabasePool().execute("SELECT id FROM comments WHERE id=? AND status='published' LIMIT 1",[commentId]);
  if(!comments.length) return res.status(404).json({error:'মন্তব্যটি পাওয়া যায়নি।'});
  if(reaction) await getDatabasePool().execute('INSERT INTO comment_reactions (comment_id,user_id,reaction) VALUES (?,?,?) ON DUPLICATE KEY UPDATE reaction=VALUES(reaction)',[commentId,user.id,reaction]);
  else await getDatabasePool().execute('DELETE FROM comment_reactions WHERE comment_id=? AND user_id=?',[commentId,user.id]);
  const [[count]]=await getDatabasePool().execute('SELECT COUNT(*) AS total FROM comment_reactions WHERE comment_id=?',[commentId]);
  const [[mine]]=await getDatabasePool().execute('SELECT reaction FROM comment_reactions WHERE comment_id=? AND user_id=? LIMIT 1',[commentId,user.id]);
  return res.json({reaction:mine?.reaction||null,reactionCount:Number(count.total)});
});


const reportReasons=new Set(['spam','harassment','hate','misinformation','inappropriate','other']);
async function submitReport(req,res,targetType,targetId){
  const user=await currentUser(req);
  if(!user)return res.status(401).json({error:'রিপোর্ট করতে লগইন করুন।'});
  const reason=String(req.body?.reason||'').trim();
  const details=String(req.body?.details||'').trim().slice(0,1000);
  if(!reportReasons.has(reason))return res.status(400).json({error:'রিপোর্টের কারণ নির্বাচন করুন।'});
  const pool=getDatabasePool();
  const table=targetType==='post'?'posts':'comments';
  const status=targetType==='post'?"status='published' AND deleted_at IS NULL":"status='published'";
  const [targets]=await pool.execute(`SELECT id FROM ${table} WHERE id=? AND ${status} LIMIT 1`,[targetId]);
  if(!targets.length)return res.status(404).json({error:'যে বিষয়টি রিপোর্ট করছেন সেটি পাওয়া যায়নি।'});
  const [existing]=await pool.execute("SELECT id FROM reports WHERE reporter_id=? AND target_type=? AND target_id=? AND status='pending' LIMIT 1",[user.id,targetType,targetId]);
  if(existing.length)return res.status(409).json({error:'আপনি ইতিমধ্যে এই বিষয়টি রিপোর্ট করেছেন।'});
  const [result]=await pool.execute('INSERT INTO reports (reporter_id,target_type,target_id,reason,details) VALUES (?,?,?,?,?)',[user.id,targetType,targetId,reason,details||null]);
  await pool.execute("INSERT INTO notifications (recipient_id,actor_id,type,entity_type,entity_id,message) SELECT id,?,'report','report',?,'নতুন একটি রিপোর্ট পর্যালোচনার অপেক্ষায় রয়েছে।' FROM users WHERE role IN ('admin','moderator') AND account_status='active' AND deleted_at IS NULL",[user.id,result.insertId]);
  return res.status(201).json({message:'রিপোর্টটি জমা হয়েছে।'});
}
router.post('/posts/:postId/report',(req,res)=>submitReport(req,res,'post',Number(req.params.postId)));
router.post('/comments/:commentId/report',(req,res)=>submitReport(req,res,'comment',Number(req.params.commentId)));
router.post('/posts/:postId/save',async(req,res)=>{
  const user=await currentUser(req);if(!user)return res.status(401).json({error:'পোস্ট সংরক্ষণ করতে লগইন করুন।'});
  const postId=Number(req.params.postId);if(!Number.isSafeInteger(postId)||postId<1)return res.status(400).json({error:'পোস্টটি সঠিক নয়।'});
  const pool=getDatabasePool(),[posts]=await pool.execute("SELECT id FROM posts WHERE id=? AND status='published' AND deleted_at IS NULL",[postId]);
  if(!posts.length)return res.status(404).json({error:'পোস্টটি পাওয়া যায়নি।'});
  if(req.body?.saved===false)await pool.execute('DELETE FROM saved_posts WHERE user_id=? AND post_id=?',[user.id,postId]);
  else await pool.execute('INSERT IGNORE INTO saved_posts (user_id,post_id) VALUES (?,?)',[user.id,postId]);
  const [[saved]]=await pool.execute('SELECT COUNT(*) AS total FROM saved_posts WHERE user_id=? AND post_id=?',[user.id,postId]);
  return res.json({saved:Boolean(saved.total)});
});
router.post('/posts/:postId/notifications',async(req,res)=>{
  const user=await currentUser(req);if(!user)return res.status(401).json({error:'লগইন করুন।'});
  const postId=Number(req.params.postId);if(!Number.isSafeInteger(postId)||postId<1)return res.status(400).json({error:'পোস্টটি সঠিক নয়।'});
  const pool=getDatabasePool(),[posts]=await pool.execute("SELECT id FROM posts WHERE id=? AND status='published' AND deleted_at IS NULL",[postId]);
  if(!posts.length)return res.status(404).json({error:'পোস্টটি পাওয়া যায়নি।'});
  const enabled=req.body?.enabled!==false;
  await pool.execute('INSERT INTO post_notification_preferences (user_id,post_id,enabled) VALUES (?,?,?) ON DUPLICATE KEY UPDATE enabled=VALUES(enabled)',[user.id,postId,enabled?1:0]);
  return res.json({enabled});
});

export default router;
