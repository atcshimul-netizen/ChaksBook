import { Router } from 'express';
import { createHash } from 'node:crypto';
import { getDatabasePool } from '../db.js';

const router=Router();
const hash=value=>createHash('sha256').update(value).digest('hex');

async function getUser(req){
  const raw=req.cookies?.chaksbook_session;
  if(!raw) return null;
  const [rows]=await getDatabasePool().execute(
    `SELECT u.id,u.account_status FROM user_sessions s
     JOIN users u ON u.id=s.user_id
     WHERE s.token_hash=? AND s.expires_at>UTC_TIMESTAMP()
       AND u.deleted_at IS NULL AND u.account_status='active' LIMIT 1`,
    [hash(raw)]
  );
  return rows[0]||null;
}

router.get('/',async(req,res)=>{
  const user=await getUser(req);
  if(!user) return res.status(401).json({error:'লগইন করুন।'});
  const pool=getDatabasePool();
  const [rows]=await pool.execute(
    `SELECT n.id,n.type,n.entity_type,n.entity_id,n.message,n.is_read,n.created_at,
            u.display_name AS actor_name,u.username AS actor_username,u.avatar_url AS actor_avatar
     FROM notifications n LEFT JOIN users u ON u.id=n.actor_id
     WHERE n.recipient_id=? ORDER BY n.created_at DESC,n.id DESC LIMIT 40`,
    [user.id]
  );
  const [[counts]]=await pool.execute('SELECT COUNT(*) AS unread FROM notifications WHERE recipient_id=? AND is_read=0',[user.id]);
  return res.json({notifications:rows.map(n=>({...n,is_read:Boolean(n.is_read)})),unreadCount:Number(counts.unread)});
});

router.get('/:id/rejection-details', async (req, res) => {
  const user = await getUser(req);
  if (!user) return res.status(401).json({ error: 'লগইন করুন।' });
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) {
    return res.status(400).json({ error: 'নোটিফিকেশনটি সঠিক নয়।' });
  }
  const [notifications] = await getDatabasePool().execute(
    "SELECT id, entity_id FROM notifications WHERE id = ? AND recipient_id = ? AND type = 'post_rejected' AND entity_type = 'post' LIMIT 1",
    [id, user.id]
  );
  if (!notifications.length) return res.status(404).json({ error: 'প্রত্যাখ্যানের বিস্তারিত পাওয়া যায়নি।' });
  const [actions] = await getDatabasePool().execute(
    "SELECT details FROM moderation_actions WHERE target_type = 'post' AND target_id = ? AND action_type = 'post_rejected' ORDER BY id DESC LIMIT 1",
    [notifications[0].entity_id]
  );
  if (!actions.length) return res.status(404).json({ error: 'প্রত্যাখ্যানের বিস্তারিত পাওয়া যায়নি।' });
  let details = actions[0].details;
  if (typeof details === 'string') {
    try { details = JSON.parse(details); } catch { details = {}; }
  }
  return res.json({
    rules: Array.isArray(details?.rules) ? details.rules : [],
    feedback: typeof details?.feedback === 'string' ? details.feedback : ''
  });
});

router.patch('/read-all',async(req,res)=>{
  const user=await getUser(req);
  if(!user) return res.status(401).json({error:'লগইন করুন।'});
  await getDatabasePool().execute('UPDATE notifications SET is_read=1,read_at=UTC_TIMESTAMP() WHERE recipient_id=? AND is_read=0',[user.id]);
  return res.json({message:'সব নোটিফিকেশন পড়া হয়েছে।',unreadCount:0});
});

router.patch('/:id/read',async(req,res)=>{
  const user=await getUser(req);
  if(!user) return res.status(401).json({error:'লগইন করুন।'});
  const id=Number(req.params.id);
  if(!Number.isSafeInteger(id)||id<1) return res.status(400).json({error:'নোটিফিকেশনটি সঠিক নয়।'});
  await getDatabasePool().execute('UPDATE notifications SET is_read=1,read_at=UTC_TIMESTAMP() WHERE id=? AND recipient_id=?',[id,user.id]);
  return res.json({message:'নোটিফিকেশন পড়া হয়েছে।'});
});

export default router;
