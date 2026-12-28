import { FormEvent, PointerEvent, useEffect, useRef, useState } from 'react';
import { Coffee, Users, ShieldCheck, Mail, LockKeyhole, UserRound, CheckCircle2, Bell, Camera, X, MoreHorizontal } from 'lucide-react';

type AdminOverview = { counts: { pendingPosts: number; pendingMemberships: number; unresolvedReports: number }; recentActivity: Array<{ id: number; action_type: string; target_type: string; target_id: number; created_at: string; actor_name: string | null }> };
type ActivityEntry = { id: number; action_type: string; target_type: string; target_id: number; details?: string | null; created_at: string; actor_name: string | null };
type FeedPost = { id:number; body:string|null; isPinned:boolean; isFeatured:boolean; isAnnouncement:boolean; commentsLocked:boolean; publishedAt:string|null; isSaved?:boolean; notificationsEnabled?:boolean; author:{id:number;username:string;name:string;avatarUrl:string|null}; commentCount:number; reactionCount:number; myReaction:string|null; photos:string[] };
type CommentItem = { id:number; parentId:number|null; body:string; createdAt:string; edited:boolean; deleted:boolean; author:{id:number;username:string;name:string;avatarUrl:string|null}; reactionCount:number; myReaction:string|null };
type PendingPost = { id:number; body:string|null; created_at:string; author_name:string; photos:string[] };
type GroupRule = { id:number; title:string; description:string|null; sort_order?:number; is_active?:number };
type RejectionDetail = { rules:GroupRule[]; feedback:string };
type MentionMember = {id:number;username:string;display_name:string;avatar_url:string|null};
type ReportEntry = {id:number;target_type:'post'|'comment';target_id:number;reason:string;details:string|null;created_at:string;reporter_name:string;target_body:string|null;target_author:string|null};
type MembershipRequest = { request_id: number; user_id: number; display_name: string; email: string; requested_at: string };
type AdminMember = { id:number; display_name:string; email:string|null; username:string; avatar_url:string|null; role:'member'|'moderator'|'admin'; account_status:'pending'|'active'|'suspended'|'banned'; email_verified_at:string|null; created_at:string; last_login_at:string|null; ban_reason:string|null; banned_at:string|null; suspended_until:string|null };

type MemberProfile = { id:number; username:string; display_name:string; avatar_url:string|null; cover_url:string|null; bio:string|null; location:string|null; website:string|null; role:string; created_at?:string };
type ProfilePost = { id:number; body:string|null; published_at:string };
type AppNotification = { id:number; type:string; entity_type:string|null; entity_id:number|null; message:string; is_read:boolean; created_at:string; actor_name:string|null; actor_username:string|null; actor_avatar:string|null };
type User = {
  id: number;
  displayName: string;
  username: string;
  email: string;
  accountStatus: 'pending' | 'active' | 'suspended' | 'banned';
  role: 'member' | 'moderator' | 'admin';
  emailVerified: boolean;
};

const API = '/api/auth';

// API messages are currently stored in Bangla. Translate feedback for English UI.
function localiseApiMessage(value: unknown, language: 'bn' | 'en'): string {
  const message = typeof value === 'string' ? value : '';
  if (language === 'bn' || !/[\u0980-\u09FF]/.test(message)) return message;
  const translations: Array<[RegExp, string]> = [
    [/অ্যাকাউন্ট তৈরি হয়েছে.*যাচাইকরণ ইমেইল পাঠানো যায়নি/, 'Your account was created, but the verification email could not be sent. Please try resending it.'],
    [/অ্যাকাউন্ট তৈরি হয়েছে.*ইমেইলে পাঠানো লিংক দিয়ে.*যাচাই/, 'Your account has been created. Verify your email using the link we sent, then wait for admin approval.'],
    [/আপনার ইমেইল ঠিকানা যাচাই সম্পন্ন হয়েছে/, 'Your email address has been verified. Please wait for an administrator to approve your membership.'],
    [/যদি এই ইমেইলে যাচাই বাকি থাকা অ্যাকাউন্ট থাকে/, 'If an account with pending email verification exists for this address, a new verification link has been sent.'],
    [/যদি এই ইমেইলে যাচাইকৃত অ্যাকাউন্ট থাকে/, 'If a verified account exists for this address, password-reset instructions have been sent.'],
    [/পাসওয়ার্ড পরিবর্তন হয়েছে/, 'Your password has been changed. Please log in with your new password.'],
    [/লগইন সফল হয়েছে.*সদস্যপদ.*অনুমোদনের অপেক্ষায়/, 'Login successful. Your membership is still waiting for admin approval.'],
    [/লগইন সফল হয়েছে/, 'Login successful.'],
    [/আপনি লগআউট করেছেন/, 'You have logged out.'],
    [/যাচাইকরণ লিংকটি সঠিক নয়/, 'This verification link is invalid, has already been used, or has expired.'],
    [/রিসেট লিংকটি সঠিক নয়/, 'This password-reset link is invalid, has already been used, or has expired.'],
    [/পাসওয়ার্ড কমপক্ষে ১০ অক্ষরের হতে হবে/, 'Password must be at least 10 characters long.'],
    [/সঠিক ইমেইল ঠিকানা দিন/, 'Please enter a valid email address.'],
    [/এই ইমেইল দিয়ে আগে থেকেই একটি অ্যাকাউন্ট রয়েছে/, 'An account with this email address already exists. Please log in or reset your password.'],
    [/ইমেইল অথবা পাসওয়ার্ড সঠিক নয়/, 'The email address or password is incorrect.'],
    [/লগইন করার আগে ইমেইল যাচাই করুন/, 'Please verify your email before logging in.'],
    [/আপনার অ্যাকাউন্ট সাময়িকভাবে স্থগিত/, 'Your account has been temporarily suspended.'],
    [/এই অ্যাকাউন্টটি নিষিদ্ধ করা হয়েছে/, 'This account has been banned.'],
    [/অনেকবার চেষ্টা করা হয়েছে/, 'Too many attempts. Please try again in 15 minutes.'],
    [/নাম ২ থেকে ৮০ অক্ষরের মধ্যে হতে হবে/, 'Name must be between 2 and 80 characters.'],
    [/ইমেইল ও পাসওয়ার্ড দিন/, 'Please enter your email address and password.'],
    [/অনুরোধটি সম্পন্ন করা যায়নি/, 'The request could not be completed. Please try again.']
  ];
  return translations.find(([pattern]) => pattern.test(message))?.[1] || 'Something went wrong. Please try again.';
}

export default function App() {
  const [language, setLanguage] = useState<'bn' | 'en'>(() => {
    try {
      const saved = localStorage.getItem('chaksbook-language');
      return saved === 'bn' || saved === 'en' ? saved : 'en';
    } catch { return 'en'; }
  });
  function changeLanguage(next: 'bn' | 'en') {
    setLanguage(next);
    try { localStorage.setItem('chaksbook-language', next); } catch { /* storage may be unavailable */ }
    document.documentElement.lang = next;
  }
  const [mode, setMode] = useState<'home' | 'login' | 'register' | 'verify' | 'resend' | 'forgot' | 'reset' | 'account' | 'profile' | 'dashboard'>(() => {
    const path = window.location.pathname;
    if (path === '/login') return 'login';
    if (path === '/join') return 'register';
    if (path === '/dashboard') return 'dashboard';
    if (path === '/account') return 'account';
    if (path.startsWith('/u/')) return 'profile';
    if (path === '/verify-email') return 'verify';
    if (path === '/resend-verification') return 'resend';
    if (path === '/forgot-password') return 'forgot';
    if (path === '/reset-password') return 'reset';
    return 'home';
  });
  const skipNextHistoryPush = useRef(true);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [notifications,setNotifications]=useState<AppNotification[]>([]);
  const [unreadNotifications,setUnreadNotifications]=useState(0);
  const [notificationsOpen,setNotificationsOpen]=useState(false);
  const [notificationsBusy,setNotificationsBusy]=useState(false);
  const [profileUsername, setProfileUsername] = useState(() => window.location.pathname.startsWith('/u/') ? decodeURIComponent(window.location.pathname.slice(3)) : '');
  const [profile, setProfile] = useState<MemberProfile | null>(null);
  const [profilePosts, setProfilePosts] = useState<ProfilePost[]>([]);
  const [profileEditing, setProfileEditing] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profilePhotoPicker,setProfilePhotoPicker]=useState<'avatar'|'cover'|null>(null);
  const [profilePhotoChoices,setProfilePhotoChoices]=useState<string[]>([]);
  const [profilePhotoBusy,setProfilePhotoBusy]=useState(false);
  const profilePhotoInput=useRef<HTMLInputElement|null>(null);

  const [profileForm, setProfileForm] = useState({ username:'', displayName:'', bio:'', location:'', website:'', avatarUrl:'', coverUrl:'' });
  const [adminTab, setAdminTab] = useState<'overview' | 'posts' | 'members' | 'directory' | 'reports' | 'activity' | 'groupRules'>('overview');
  const [memberListTab, setMemberListTab] = useState<'all'|'suspended'|'banned'>('all');
  const [memberDirectoryQuery,setMemberDirectoryQuery]=useState('');
  const [memberDirectoryRole,setMemberDirectoryRole]=useState<'all'|'member'|'moderator'|'admin'>('all');
  const [openMemberMenu, setOpenMemberMenu] = useState<number|null>(null);
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [requests, setRequests] = useState<MembershipRequest[]>([]);
  const [adminMembers, setAdminMembers] = useState<AdminMember[]>([]);
  const [suspendedMembers, setSuspendedMembers] = useState<AdminMember[]>([]);
  const [bannedMembers, setBannedMembers] = useState<AdminMember[]>([]);
  const [groupIdentity,setGroupIdentity]=useState<{coverPhotoUrl:string|null;profilePhotoUrl:string|null}>({coverPhotoUrl:null,profilePhotoUrl:null});
  const [groupPhotoPicker,setGroupPhotoPicker]=useState<'cover'|'profile'|null>(null);
  const [groupPhotoChoices,setGroupPhotoChoices]=useState<string[]>([]);
  const [groupPhotoBusy,setGroupPhotoBusy]=useState(false);
  const groupPhotoInput=useRef<HTMLInputElement|null>(null);
  const [groupTab, setGroupTab] = useState<'discussion'|'members'|'media'|'about'|'saved'>('discussion');
  const [groupMembers, setGroupMembers] = useState<Array<{id:number;display_name:string;username:string;avatar_url:string|null;role:string}>>([]);
  const [pendingPosts, setPendingPosts] = useState<PendingPost[]>([]);
  const [pendingPostQuery,setPendingPostQuery]=useState('');
  const [pendingPostSort,setPendingPostSort]=useState<'oldest'|'newest'>('oldest');
  const [activityRows, setActivityRows] = useState<ActivityEntry[]>([]);
  const [activityQuery,setActivityQuery]=useState('');
  const [activityTargetFilter,setActivityTargetFilter]=useState<'all'|'post'|'user'|'comment'|'group_rule'>('all');
  const [activitySort,setActivitySort]=useState<'newest'|'oldest'>('newest');
  const [reportRows,setReportRows]=useState<ReportEntry[]>([]);
  const [reportQuery,setReportQuery]=useState('');
  const [reportTargetFilter,setReportTargetFilter]=useState<'all'|'post'|'comment'>('all');
  const [reportSort,setReportSort]=useState<'newest'|'oldest'>('oldest');
  const [rejectingPostId,setRejectingPostId]=useState<number|null>(null);
  const [groupRules,setGroupRules]=useState<GroupRule[]>([]);
  const [managedGroupRules,setManagedGroupRules]=useState<GroupRule[]>([]);
  const [groupRuleTitle,setGroupRuleTitle]=useState('');
  const [groupRuleDescription,setGroupRuleDescription]=useState('');
  const [groupRuleOrder,setGroupRuleOrder]=useState('0');
  const [editingGroupRuleId,setEditingGroupRuleId]=useState<number|null>(null);
  const [selectedRejectionRuleIds,setSelectedRejectionRuleIds]=useState<number[]>([]);
  const [rejectionFeedback,setRejectionFeedback]=useState('');
  const [rejectionDetail,setRejectionDetail]=useState<RejectionDetail|null>(null);
  const [adminBusy, setAdminBusy] = useState(false);
  const [adminError, setAdminError] = useState('');
  const [feedPosts, setFeedPosts] = useState<FeedPost[]>([]);
  const [memberCount, setMemberCount] = useState(0);
  const [feedSort, setFeedSort] = useState<'relevant' | 'newest'>('relevant');
  const [feedBusy, setFeedBusy] = useState(false);
  const [composerOpen, setComposerOpen] = useState(false);
  const [postDraft, setPostDraft] = useState('');
  const [postMentionMatches,setPostMentionMatches]=useState<MentionMember[]>([]);
  const [commentMentionMatches,setCommentMentionMatches]=useState<MentionMember[]>([]);
  const [postPhotos, setPostPhotos] = useState<File[]>([]);
  const [postMenuOpen,setPostMenuOpen]=useState<number|null>(null);
  const [editingPost,setEditingPost]=useState<number|null>(null);
  const [editingPostBody,setEditingPostBody]=useState('');
  const [postActionBusy,setPostActionBusy]=useState(false);
  const postPhotoInput = useRef<HTMLInputElement|null>(null);
  const [commentPost, setCommentPost] = useState<FeedPost | null>(null);
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [commentDraft, setCommentDraft] = useState('');
  const [commentBusy, setCommentBusy] = useState(false);
  const [replyTo, setReplyTo] = useState<CommentItem | null>(null);
  const [reactionMenu, setReactionMenu] = useState<number | null>(null);
  const [reactionHighlight, setReactionHighlight] = useState<string>('tea');
  const reactionHighlightRef = useRef<string>('tea');
  const reactionPointerId = useRef<number|null>(null);
  const reactionPickerRef = useRef<HTMLDivElement|null>(null);
  const reactionHoldTimer = useRef<number | null>(null);
  const reactionLongPressActivated = useRef(false);
  const suppressReactionClick = useRef(false);
  const [commentReactionMenu, setCommentReactionMenu] = useState<number | null>(null);
  const [commentSort, setCommentSort] = useState<'relevant'|'newest'|'oldest'>('relevant');
  const [editingComment, setEditingComment] = useState<number | null>(null);
  const [editCommentDraft, setEditCommentDraft] = useState('');

  function notificationMessage(n:AppNotification,language:'bn'|'en') {
  const actor=n.actor_name|| (language==='bn'?'কেউ একজন':'Someone');
  const messages:Record<string,{en:string;bn:string}> = {
    reaction:{en:`${actor} reacted to your post.`,bn:`${actor} আপনার পোস্টে রিঅ্যাকশন দিয়েছেন।`},
    comment:{en:`${actor} commented on your post.`,bn:`${actor} আপনার পোস্টে মন্তব্য করেছেন।`},
    reply:{en:`${actor} replied to your comment.`,bn:`${actor} আপনার মন্তব্যে রিপ্লাই দিয়েছেন।`},
    tag:{en:`${actor} mentioned you.`,bn:`${actor} আপনাকে উল্লেখ করেছেন।`},
    post_approved:{en:'Your post has been approved.',bn:'আপনার পোস্ট অনুমোদিত হয়েছে।'},
    post_rejected:{en:'Your post was not approved.',bn:'আপনার পোস্টটি অনুমোদিত হয়নি।'},
    membership_approved:{en:'Your membership has been approved.',bn:'আপনার সদস্যপদ অনুমোদিত হয়েছে।'},
    membership_rejected:{en:'Your membership request was declined.',bn:'আপনার সদস্যপদের আবেদন গ্রহণ করা হয়নি।'},
    report:{en:'There is an update on a report.',bn:'একটি রিপোর্টের বিষয়ে আপডেট রয়েছে।'},
    system:{en:'You have a new notification.',bn:'আপনার জন্য নতুন নোটিফিকেশন রয়েছে।'}
  };
  const item=messages[n.type]||{en:'You have a new notification.',bn:'আপনার জন্য নতুন নোটিফিকেশন রয়েছে।'};
  return language==='bn'?item.bn:item.en;
}

const verificationToken = new URLSearchParams(window.location.search).get('token');

  const pathForMode = (next: typeof mode) => ({
    home: '/', login: '/login', register: '/join', verify: '/verify-email', resend: '/resend-verification', forgot: '/forgot-password', reset: '/reset-password',
    account: '/account', profile: profileUsername ? '/u/' + encodeURIComponent(profileUsername) : '/account', dashboard: '/dashboard'
  })[next];

  useEffect(() => {
    const handlePopState = () => {
      const path = window.location.pathname;
      const next = path === '/login' ? 'login'
        : path === '/join' ? 'register'
        : path === '/dashboard' ? 'dashboard'
        : path === '/account' ? 'account'
        : path.startsWith('/u/') ? 'profile'
        : path === '/verify-email' ? 'verify'
        : path === '/resend-verification' ? 'resend'
        : path === '/forgot-password' ? 'forgot'
        : path === '/reset-password' ? 'reset' : 'home';
      skipNextHistoryPush.current = true;
      if (path.startsWith('/u/')) setProfileUsername(decodeURIComponent(path.slice(3)));
      setMode(next);
      setError('');
      setMessage('');
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    if (skipNextHistoryPush.current) {
      skipNextHistoryPush.current = false;
      return;
    }
    const nextPath = pathForMode(mode);
    if (window.location.pathname !== nextPath) {
      window.history.pushState({ chaksbook: true, mode }, '', nextPath);
    }
  }, [mode, profileUsername]);


  useEffect(() => {
    if (window.location.pathname === '/reset-password') setMode('reset');
    if (window.location.pathname === '/verify-email' && verificationToken) {
      setMode('verify');
      setBusy(true);
      fetch(`${API}/verify-email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: verificationToken })
      })
        .then(async response => {
          const data = await response.json();
          if (!response.ok) throw new Error(localiseApiMessage(data.error || 'যাচাই করা যায়নি।', language));
          setMessage(localiseApiMessage(data.message, language));
          window.history.replaceState({}, '', '/verify-email');
        })
        .catch(err => setError(err.message))
        .finally(() => setBusy(false));
      return;
    }

    fetch(`${API}/me`, { credentials: 'include' })
      .then(async response => {
        if (!response.ok) return;
        const data = await response.json();
        setUser(data.user);
        if (window.location.pathname === '/account') { setProfileUsername(data.user.username); setMode('profile'); }
      })
      .catch(() => undefined);
  }, []);


  useEffect(() => { if(user?.accountStatus==='active') loadNotifications(); else { setNotifications([]); setUnreadNotifications(0); } }, [user?.id,user?.accountStatus]);

  useEffect(() => {
    if (mode !== 'profile') return;
    let cancelled = false;
    const own = Boolean(user && (!profileUsername || profileUsername.toLowerCase() === user.username.toLowerCase()));
    const url = own ? '/api/profile/me' : '/api/profile/' + encodeURIComponent(profileUsername);
    fetch(url, { credentials: 'include' }).then(async response => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Profile could not be loaded.');
      if (cancelled) return;
      const p = data.profile;
      setProfile(p);
      setProfilePosts(data.posts || []);
      setProfileUsername(p.username);
      setProfileForm({ username:p.username, displayName:p.display_name, bio:p.bio || '', location:p.location || '', website:p.website || '', avatarUrl:p.avatar_url || '', coverUrl:p.cover_url || '' });
    }).catch(err => { if (!cancelled) setError(err instanceof Error ? err.message : 'Profile could not be loaded.'); });
    return () => { cancelled = true; };
  }, [mode, profileUsername, user && user.id]);


  async function openProfilePhotoPicker(target:'avatar'|'cover') {
    setProfilePhotoPicker(target);setError('');setMessage('');
    try {
      const response=await fetch('/api/profile/me/media',{credentials:'include'});
      const contentType=response.headers.get('content-type')||'';
      if(!contentType.includes('application/json')) throw new Error('The photo library is unavailable. You can still upload a new photo.');
      const data=await response.json();
      if(!response.ok) throw new Error(data.error||'Could not load existing photos.');
      setProfilePhotoChoices(data.photos||[]);
    } catch(err) {
      setProfilePhotoChoices([]);
      setError(err instanceof Error?err.message:'Could not load existing photos.');
    }
  }
  async function applyProfilePhoto(target:'avatar'|'cover',url:string) {
    setProfilePhotoBusy(true);setError('');setMessage('');
    const next={...profileForm,[target==='avatar'?'avatarUrl':'coverUrl']:url};
    try {
      const response=await fetch('/api/profile/me',{method:'PATCH',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify(next)});
      const contentType=response.headers.get('content-type')||'';
      if(!contentType.includes('application/json')) throw new Error(`Could not save the photo (HTTP ${response.status}). Please try again.`);
      const data=await response.json();
      if(!response.ok) throw new Error(data.error||'Could not save profile photo.');
      setProfile(data.profile);
      setProfileForm(current=>({...current,[target==='avatar'?'avatarUrl':'coverUrl']:url}));
      setProfilePhotoPicker(null);
      setMessage(language==='bn'?'প্রোফাইলের ছবি আপডেট করা হয়েছে।':'Profile photo updated.');
    } catch(err){setError(err instanceof Error?err.message:'Could not save profile photo.');}
    finally{setProfilePhotoBusy(false);}
  }
  async function uploadProfilePhoto(file:File) {
    if(!profilePhotoPicker)return;
    if(!['image/jpeg','image/png','image/webp'].includes(file.type)){setError('Please choose a JPG, PNG or WebP image.');return;}
    if(file.size>8*1024*1024){setError('Image must be 8 MB or smaller.');return;}
    setProfilePhotoBusy(true);setError('');
    try {
      const form=new FormData();form.append('photo',file);
      const response=await fetch('/api/profile/me/upload',{method:'POST',credentials:'include',body:form});
      const contentType=response.headers.get('content-type')||'';
      if(!contentType.includes('application/json'))throw new Error(`Upload endpoint returned an unexpected response (HTTP ${response.status}).`);
      const data=await response.json();if(!response.ok)throw new Error(data.error||'Upload failed.');
      await applyProfilePhoto(profilePhotoPicker,data.url);
    } catch(err){setError(err instanceof Error?err.message:'Upload failed.');}
    finally{setProfilePhotoBusy(false);if(profilePhotoInput.current)profilePhotoInput.current.value='';}
  }

  async function saveProfile(event: FormEvent) {
    event.preventDefault();
    setProfileSaving(true); setError(''); setMessage('');
    try {
      const response = await fetch('/api/profile/me', { method:'PATCH', credentials:'include', headers:{'Content-Type':'application/json'}, body:JSON.stringify(profileForm) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Profile could not be saved.');
      setProfile(data.profile);
      setProfileUsername(data.profile.username);
      setProfileEditing(false);
      setMessage(localiseApiMessage(data.message, language));
      setUser(current => current ? { ...current, displayName:data.profile.display_name, username:data.profile.username } : current);
    } catch(err) { setError(err instanceof Error ? err.message : 'Profile could not be saved.'); }
    finally { setProfileSaving(false); }
  }

  useEffect(() => {
    fetch('/api/group').then(response=>response.json()).then(data=>setGroupIdentity({coverPhotoUrl:data.coverPhotoUrl||null,profilePhotoUrl:data.profilePhotoUrl||null})).catch(()=>undefined);
  }, []);

  async function openGroupPhotoPicker(target:'cover'|'profile') {
    setGroupPhotoPicker(target);
    setError(''); setMessage('');
    try {
      const response=await fetch('/api/group/media',{credentials:'include'});
      const contentType=response.headers.get('content-type')||'';
      if(!contentType.includes('application/json')) throw new Error('The group photo library is temporarily unavailable. You can still upload a new photo below.');
      const data=await response.json();
      if(!response.ok) throw new Error(data.error||'Could not load group photos.');
      setGroupPhotoChoices(data.photos||[]);
    } catch(err) {
      setGroupPhotoChoices([]);
      setError(err instanceof Error?err.message:'The group photo library is temporarily unavailable. You can still upload a new photo below.');
    }
  }
  async function uploadGroupPhoto(file:File) {
    if(!groupPhotoPicker) return;
    if(!['image/jpeg','image/png','image/webp'].includes(file.type)){setError('Please choose a JPG, PNG or WebP image.');return;}
    if(file.size>8*1024*1024){setError('Image must be 8 MB or smaller.');return;}
    setGroupPhotoBusy(true);setError('');
    try {
      const form=new FormData();form.append('photo',file);
      const response=await fetch('/api/group/upload',{method:'POST',credentials:'include',body:form});
      const contentType=response.headers.get('content-type')||'';
      if(!contentType.includes('application/json')) throw new Error(`Upload endpoint returned an unexpected response (HTTP ${response.status}). Please check the Hostinger application deployment.`);
      const data=await response.json();if(!response.ok) throw new Error(data.error||'Upload failed.');
      await saveGroupPhoto(groupPhotoPicker,data.url);
    } catch(err){setError(err instanceof Error?err.message:'Upload failed.');}
    finally{setGroupPhotoBusy(false);if(groupPhotoInput.current)groupPhotoInput.current.value='';}
  }
  async function saveGroupPhoto(field:'cover'|'profile',url:string) {
    setGroupPhotoBusy(true);setError('');
    try {
      const response=await fetch('/api/group',{method:'PATCH',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify({field,url})});
      const contentType=response.headers.get('content-type')||'';
      if(!contentType.includes('application/json')) throw new Error(`The image uploaded, but saving the group photo failed (HTTP ${response.status}). Please try again.`);
      const data=await response.json();if(!response.ok) throw new Error(data.error||'Could not update group photo.');
      setGroupIdentity(current=>field==='cover'?{...current,coverPhotoUrl:url}:{...current,profilePhotoUrl:url});
      setGroupPhotoPicker(null);setMessage(language==='bn'?'গ্রুপের ছবি আপডেট করা হয়েছে।':'Group photo updated.');
    } catch(err){setError(err instanceof Error?err.message:'Could not update group photo.');}
    finally{setGroupPhotoBusy(false);}
  }

  useEffect(() => {
    if (mode !== 'home' || groupTab !== 'members') return;
    fetch('/api/members').then(response => response.json()).then(data => setGroupMembers(data.members || [])).catch(() => setGroupMembers([]));
  }, [mode, groupTab]);

  useEffect(() => {
    if (mode !== 'dashboard') return;
    setAdminBusy(true);
    setAdminError('');
    const load = async () => {
      try {
        const response = await fetch('/api/admin/overview', { credentials: 'include' });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'ড্যাশবোর্ড লোড করা যায়নি।');
        setOverview(data);
        if (adminTab === 'groupRules' && user?.role === 'admin') {
          const rulesResponse = await fetch('/api/admin/group-rules/manage', { credentials: 'include' });
          const rulesData = await rulesResponse.json();
          if (!rulesResponse.ok) throw new Error(rulesData.error || 'গ্রুপের নিয়ম লোড করা যায়নি।');
          setManagedGroupRules(rulesData.rules || []);
        }
        if (adminTab === 'posts') {
          const postResponse = await fetch('/api/admin/posts/pending', { credentials: 'include' });
          const postData = await postResponse.json();
          if (!postResponse.ok) throw new Error(postData.error || 'পোস্ট লোড করা যায়নি।');
          setPendingPosts(postData.posts);
          const rulesResponse = await fetch('/api/admin/group-rules', { credentials: 'include' });
          const rulesData = await rulesResponse.json();
          if (!rulesResponse.ok) throw new Error(rulesData.error || 'গ্রুপের নিয়ম লোড করা যায়নি।');
          setGroupRules(rulesData.rules || []);
        }
        if (adminTab === 'members') {
          const memberResponse = await fetch('/api/admin/membership-requests', { credentials: 'include' });
          const memberData = await memberResponse.json();
          if (!memberResponse.ok) throw new Error(memberData.error || 'সদস্যপদ অনুরোধ লোড করা যায়নি।');
          setRequests(memberData.requests);
        }
        if (adminTab === 'directory') {
          const memberResponse = await fetch('/api/admin/members', { credentials: 'include' });
          const memberData = await memberResponse.json();
          if (!memberResponse.ok) throw new Error(memberData.error || 'Member directory could not be loaded.');
          setAdminMembers(memberData.members || []);
        }
        if (adminTab === 'directory') {
          const [suspendedResponse, bannedResponse] = await Promise.all([
            fetch('/api/admin/members/suspended', { credentials: 'include' }),
            fetch('/api/admin/members/banned', { credentials: 'include' })
          ]);
          const [suspendedData, bannedData] = await Promise.all([suspendedResponse.json(), bannedResponse.json()]);
          if (!suspendedResponse.ok) throw new Error(suspendedData.error || 'Could not load suspended members.');
          if (!bannedResponse.ok) throw new Error(bannedData.error || 'Could not load banned members.');
          setSuspendedMembers(suspendedData.members || []);
          setBannedMembers(bannedData.members || []);
        }
        if (adminTab === 'reports') {
          const reportResponse=await fetch('/api/admin/reports',{credentials:'include'});
          const reportData=await reportResponse.json();
          if(!reportResponse.ok)throw new Error(reportData.error||'Reports could not be loaded.');
          setReportRows(reportData.reports||[]);
        }
        if (adminTab === 'activity') {
          const activityResponse = await fetch('/api/admin/activity', { credentials: 'include' });
          const activityData = await activityResponse.json();
          if (!activityResponse.ok) throw new Error(activityData.error || 'অ্যাক্টিভিটি লগ লোড করা যায়নি।');
          setActivityRows(activityData.activity);
        }
      } catch (err) {
        setAdminError(err instanceof Error ? err.message : 'একটি সমস্যা হয়েছে।');
      } finally {
        setAdminBusy(false);
      }
    };
    load();
  }, [mode, adminTab, memberListTab]);

  async function decideReport(reportId:number,decision:'keep'|'remove') {
    if(decision==='remove'&&!window.confirm('Remove the reported content?'))return;
    setAdminBusy(true);setAdminError('');
    try{const response=await fetch('/api/admin/reports/'+reportId+'/decision',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify({decision})});const data=await response.json();if(!response.ok)throw new Error(data.error||'Could not review report.');setReportRows(rows=>rows.filter(row=>row.id!==reportId));setMessage(data.message);}
    catch(err){setAdminError(err instanceof Error?err.message:'Could not review report.');}
    finally{setAdminBusy(false);}
  }

  function resetGroupRuleForm() {
    setEditingGroupRuleId(null);
    setGroupRuleTitle('');
    setGroupRuleDescription('');
    setGroupRuleOrder('0');
  }

  function editGroupRule(rule:GroupRule) {
    setEditingGroupRuleId(rule.id);
    setGroupRuleTitle(rule.title);
    setGroupRuleDescription(rule.description || '');
    setGroupRuleOrder(String(rule.sort_order ?? 0));
    setAdminError('');
    window.scrollTo({top:0,behavior:'smooth'});
  }

  async function saveGroupRule(event:FormEvent) {
    event.preventDefault();
    setAdminBusy(true);setAdminError('');
    try {
      const editing = editingGroupRuleId !== null;
      const response = await fetch(editing ? '/api/admin/group-rules/'+editingGroupRuleId : '/api/admin/group-rules', {
        method: editing ? 'PATCH' : 'POST',
        credentials:'include',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({title:groupRuleTitle,description:groupRuleDescription,sortOrder:Number(groupRuleOrder),isActive:editing ? (managedGroupRules.find(rule=>rule.id===editingGroupRuleId)?.is_active !== 0) : true})
      });
      const data=await response.json();
      if(!response.ok)throw new Error(data.error||'গ্রুপের নিয়ম সংরক্ষণ করা যায়নি।');
      const refreshed=await fetch('/api/admin/group-rules/manage',{credentials:'include'});
      const refreshedData=await refreshed.json();
      if(!refreshed.ok)throw new Error(refreshedData.error||'গ্রুপের নিয়ম রিফ্রেশ করা যায়নি।');
      setManagedGroupRules(refreshedData.rules||[]);
      setGroupRules((refreshedData.rules||[]).filter((rule:GroupRule)=>rule.is_active!==0));
      setMessage(localiseApiMessage(data.message,language));
      resetGroupRuleForm();
    } catch(err) { setAdminError(err instanceof Error?err.message:'গ্রুপের নিয়ম সংরক্ষণ করা যায়নি।'); }
    finally { setAdminBusy(false); }
  }

  async function toggleGroupRule(rule:GroupRule) {
    setAdminBusy(true);setAdminError('');
    try {
      const response=await fetch('/api/admin/group-rules/'+rule.id,{method:'PATCH',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify({title:rule.title,description:rule.description||'',sortOrder:rule.sort_order??0,isActive:rule.is_active===0})});
      const data=await response.json();
      if(!response.ok)throw new Error(data.error||'নিয়মের অবস্থা পরিবর্তন করা যায়নি।');
      const refreshed=await fetch('/api/admin/group-rules/manage',{credentials:'include'});
      const refreshedData=await refreshed.json();
      if(!refreshed.ok)throw new Error(refreshedData.error||'গ্রুপের নিয়ম রিফ্রেশ করা যায়নি।');
      setManagedGroupRules(refreshedData.rules||[]);
      setGroupRules((refreshedData.rules||[]).filter((item:GroupRule)=>item.is_active!==0));
      setMessage(localiseApiMessage(data.message,language));
    } catch(err) { setAdminError(err instanceof Error?err.message:'নিয়মের অবস্থা পরিবর্তন করা যায়নি।'); }
    finally { setAdminBusy(false); }
  }

  async function refreshPendingPosts() {
    setAdminBusy(true); setAdminError('');
    try {
      const response = await fetch('/api/admin/posts/pending', { credentials: 'include' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'পোস্ট লোড করা যায়নি।');
      setPendingPosts(data.posts || []);
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'পোস্ট লোড করা যায়নি।');
    } finally { setAdminBusy(false); }
  }

  async function decidePost(postId: number, decision: 'approve' | 'reject', ruleIds:number[]=[], feedback='') {
    setAdminBusy(true); setAdminError('');
    try {
      const response = await fetch('/api/admin/posts/' + postId + '/decision', {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision, ruleIds, feedback })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'সিদ্ধান্ত সংরক্ষণ করা যায়নি।');
      setMessage(localiseApiMessage(data.message, language));
      setRejectingPostId(null);setSelectedRejectionRuleIds([]);setRejectionFeedback('');
      const queue = await fetch('/api/admin/posts/pending', { credentials: 'include' });
      if (queue.ok) setPendingPosts((await queue.json()).posts);
      const summary = await fetch('/api/admin/overview', { credentials: 'include' });
      if (summary.ok) setOverview(await summary.json());
      const feed = await fetch('/api/feed?sort=' + feedSort);
      if (feed.ok) setFeedPosts((await feed.json()).posts);
    } catch (err) { setAdminError(err instanceof Error ? err.message : 'একটি সমস্যা হয়েছে।'); }
    finally { setAdminBusy(false); }
  }
  async function manageMember(memberId:number, action:'suspend'|'ban'|'restore') {
    const reason = action === 'restore' ? '' : window.prompt(action === 'ban' ? 'Why are you banning this member?' : 'Why are you suspending this member?');
    if (action !== 'restore' && !reason?.trim()) return;
    let durationHours: number | undefined;
    if (action === 'suspend') {
      const choice = window.prompt('Suspension duration:\
1. 12 hours\
2. 24 hours\
3. 3 days\
4. 7 days\
5. 15 days\
6. 30 days', '2');
      const durations: Record<string, number> = {'1':12,'2':24,'3':72,'4':168,'5':360,'6':720};
      if (!choice || !durations[choice.trim()]) return;
      durationHours = durations[choice.trim()];
    }
    setAdminBusy(true); setAdminError('');
    try {
      const response = await fetch('/api/admin/members/' + memberId + '/status', { method:'PATCH', credentials:'include', headers:{'Content-Type':'application/json'}, body:JSON.stringify({action,reason,durationHours}) });
      const data = await response.json();
      if (!response.ok) throw new Error(localiseApiMessage(data.error || 'Could not update member.', language));
      setMessage(localiseApiMessage(data.message, language));
      const refreshed = await fetch('/api/admin/members', {credentials:'include'});
      const refreshedData = await refreshed.json();
      if (refreshed.ok) setAdminMembers(refreshedData.members || []);
      const suspended = await fetch('/api/admin/members/suspended', {credentials:'include'});
      if (suspended.ok) setSuspendedMembers((await suspended.json()).members || []);
      const banned = await fetch('/api/admin/members/banned', {credentials:'include'});
      if (banned.ok) setBannedMembers((await banned.json()).members || []);
    } catch(err) { setAdminError(err instanceof Error ? err.message : 'Could not update member.'); }
    finally { setAdminBusy(false); }
  }

  async function changeMemberRole(memberId:number, role:'member'|'moderator'|'admin') {
    const label = role === 'admin' ? 'administrator' : role === 'moderator' ? 'moderator' : 'regular member';
    if (!window.confirm('Change this member to '+label+'?')) return;
    setAdminBusy(true); setAdminError(''); setOpenMemberMenu(null);
    try {
      const response = await fetch('/api/admin/members/'+memberId+'/role', {method:'PATCH',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify({role})});
      const data = await response.json();
      if (!response.ok) throw new Error(localiseApiMessage(data.error || 'Could not change member role.', language));
      setMessage(localiseApiMessage(data.message, language));
      const refreshed = await fetch('/api/admin/members',{credentials:'include'});
      if (refreshed.ok) setAdminMembers((await refreshed.json()).members || []);
    } catch(err) { setAdminError(err instanceof Error ? err.message : 'Could not change member role.'); }
    finally { setAdminBusy(false); }
  }

  async function decideMembership(requestId: number, decision: 'approve' | 'reject') {
    const reason = decision === 'reject' ? window.prompt('আবেদন প্রত্যাখ্যানের কারণ লিখুন:') : '';
    if (decision === 'reject' && !reason?.trim()) return;
    setAdminBusy(true);
    setAdminError('');
    try {
      const response = await fetch(`/api/admin/membership-requests/${requestId}/decision`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision, reason })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'সিদ্ধান্ত সংরক্ষণ করা যায়নি।');
      setMessage(localiseApiMessage(data.message, language));
      const refreshed = await fetch('/api/admin/membership-requests', { credentials: 'include' });
      const refreshedData = await refreshed.json();
      if (refreshed.ok) setRequests(refreshedData.requests);
      const summary = await fetch('/api/admin/overview', { credentials: 'include' });
      if (summary.ok) setOverview(await summary.json());
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'একটি সমস্যা হয়েছে।');
    } finally {
      setAdminBusy(false);
    }
  }

  useEffect(() => {
    if (mode !== 'home') return;
    setFeedBusy(true);
    fetch(`/api/feed?sort=${feedSort}${groupTab==='saved'?'&saved=1':''}`)
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Feed could not be loaded.');
        setFeedPosts(data.posts);
        setMemberCount(data.memberCount);
      })
      .catch(err => setError(err instanceof Error ? err.message : 'Feed could not be loaded.'))
      .finally(() => setFeedBusy(false));
  }, [mode, feedSort, groupTab]);

  const reactionChoices = [{value:'tea',label:'Tea',emoji:'☕'},{value:'love',label:'Love',emoji:'❤️'},{value:'haha',label:'Haha',emoji:'😂'},{value:'wow',label:'Wow',emoji:'😮'},{value:'sad',label:'Sad',emoji:'😢'},{value:'angry',label:'Angry',emoji:'😡'}];
  function reactionPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!reactionLongPressActivated.current || !reactionPickerRef.current) return;
    // On touch, horizontal movement anywhere on the screen previews the six reactions.
    // The pointer must still be released over an actual emoji to commit it.
    if (event.pointerType === 'touch') {
      const tray = reactionPickerRef.current.getBoundingClientRect();
      // Map the full horizontal width of the visible tray, regardless of finger height.
      if (event.clientX < tray.left || event.clientX > tray.right) return;
      const ratio = Math.max(0, Math.min(0.999, (event.clientX - tray.left) / Math.max(1, tray.width)));
      const index = Math.floor(ratio * reactionChoices.length);
      const next = reactionChoices[index]?.value || 'tea';
      reactionHighlightRef.current = next;
      setReactionHighlight(next);
      return;
    }
    const buttons = Array.from(reactionPickerRef.current.querySelectorAll<HTMLButtonElement>('button[data-reaction]'));
    const hovered = buttons.find(button => {
      const rect = button.getBoundingClientRect();
      return event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom;
    });
    if (hovered?.dataset.reaction) {
      reactionHighlightRef.current = hovered.dataset.reaction;
      setReactionHighlight(hovered.dataset.reaction);
    }
  }
  function startReactionPress(event: PointerEvent<HTMLDivElement>,postId:number) {
    // Desktop uses hover + click; long-press is reserved for touch devices.
    if (event.pointerType !== 'touch') return;
    reactionPointerId.current=event.pointerId;
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* capture may be unavailable */ }
    reactionLongPressActivated.current=false;
    suppressReactionClick.current=false;
    reactionHighlightRef.current='tea';
    setReactionHighlight('tea');
    reactionHoldTimer.current=window.setTimeout(()=>{
      reactionLongPressActivated.current=true;
      suppressReactionClick.current=true;
      reactionHighlightRef.current='tea';
      setReactionHighlight('tea');
      setReactionMenu(postId);
    },320);
  }
  function finishReactionPress(postId:number,event:PointerEvent<HTMLDivElement>) {
    if(reactionHoldTimer.current!==null){window.clearTimeout(reactionHoldTimer.current);reactionHoldTimer.current=null;}
    if(reactionLongPressActivated.current){
      const tray = reactionPickerRef.current?.getBoundingClientRect();
      // Touch release may be above/below the emoji row; desktop release must be on an emoji.
      let releasedOnEmoji = false;
      if (tray && event.clientX >= tray.left && event.clientX <= tray.right) {
        if (event.pointerType === 'touch') {
          releasedOnEmoji = true;
        } else {
          const buttons = Array.from(reactionPickerRef.current?.querySelectorAll<HTMLButtonElement>('button[data-reaction]') || []);
          releasedOnEmoji = buttons.some(button => {
            const rect = button.getBoundingClientRect();
            return event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom;
          });
        }
      }
      const selected=reactionHighlightRef.current;
      reactionLongPressActivated.current=false;
      suppressReactionClick.current=true;
      if (releasedOnEmoji) choosePostReaction(postId,selected);
      else setReactionMenu(null);
    }
    reactionPointerId.current=null;
  }
  function cancelReactionPress() {
    if(reactionHoldTimer.current!==null){window.clearTimeout(reactionHoldTimer.current);reactionHoldTimer.current=null;}
    reactionLongPressActivated.current=false;
    reactionPointerId.current=null;
  }
  
  async function choosePostReaction(postId:number,reaction:string|null) {
    if (!user || user.accountStatus !== 'active') { setMode('login'); return; }
    setReactionMenu(null);
    try { const response=await fetch('/api/posts/'+postId+'/reaction',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify({reaction})}); const data=await response.json(); if(!response.ok) throw new Error(data.error||'Reaction failed.'); setFeedPosts(rows=>rows.map(p=>p.id===postId?{...p,myReaction:data.reaction,reactionCount:data.reactionCount}:p)); } catch(err) { setError(err instanceof Error?err.message:'Reaction failed.'); }
  }
  async function chooseCommentReaction(commentId:number,reaction:string|null) {
    if(!user||user.accountStatus!=='active'){setMode('login');return;}
    setCommentReactionMenu(null);
    try { const response=await fetch('/api/comments/'+commentId+'/reaction',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify({reaction})}); const data=await response.json(); if(!response.ok) throw new Error(data.error||'Reaction failed.'); setComments(rows=>rows.map(c=>c.id===commentId?{...c,myReaction:data.reaction,reactionCount:data.reactionCount}:c)); } catch(err) { setError(err instanceof Error?err.message:'Reaction failed.'); }
  }
  async function openComments(post:FeedPost) {
    setCommentPost(post); setComments([]); setCommentDraft(''); setReplyTo(null); setCommentSort('relevant');
    try { const response=await fetch('/api/posts/'+post.id+'/comments?sort=relevant',{credentials:'include'}); const data=await response.json(); if(!response.ok) throw new Error(data.error||'Comments could not be loaded.'); setComments(data.comments); } catch(err) { setError(err instanceof Error?err.message:'Comments could not be loaded.'); }
  }
  async function reloadComments(postId:number,sort=commentSort) { const response=await fetch('/api/posts/'+postId+'/comments?sort='+sort,{credentials:'include'}); const data=await response.json(); if(!response.ok) throw new Error(data.error||'Comments could not be loaded.'); setComments(data.comments); }
  async function changeCommentSort(next:'relevant'|'newest'|'oldest') { setCommentSort(next); if(commentPost) { try { await reloadComments(commentPost.id,next); } catch(err) { setError(err instanceof Error?err.message:'Could not sort comments.'); } } }
  async function saveCommentEdit(commentId:number) { try { const response=await fetch('/api/comments/'+commentId,{method:'PATCH',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify({body:editCommentDraft})}); const data=await response.json(); if(!response.ok) throw new Error(data.error||'Could not edit comment.'); setComments(rows=>rows.map(c=>c.id===commentId?{...c,body:data.body,edited:true}:c)); setEditingComment(null); } catch(err) { setError(err instanceof Error?err.message:'Could not edit comment.'); } }
  async function deleteComment(commentId:number) { if(!window.confirm(language==='bn'?'মন্তব্যটি মুছে ফেলবেন?':'Delete this comment?')) return; try { const response=await fetch('/api/comments/'+commentId,{method:'DELETE',credentials:'include'}); const data=await response.json(); if(!response.ok) throw new Error(data.error||'Could not delete comment.'); setComments(rows=>rows.filter(c=>c.id!==commentId&&c.parentId!==commentId)); if(commentPost) setFeedPosts(rows=>rows.map(p=>p.id===commentPost.id?{...p,commentCount:Math.max(0,p.commentCount-1)}:p)); } catch(err) { setError(err instanceof Error?err.message:'Could not delete comment.'); } }
  async function submitComment(event:FormEvent) {
    event.preventDefault(); if(!commentPost||!commentDraft.trim()) return; setCommentBusy(true);
    try { const response=await fetch('/api/posts/'+commentPost.id+'/comments',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify({body:commentDraft,parentId:replyTo?.id??null})}); const data=await response.json(); if(!response.ok) throw new Error(data.error||'Comment could not be sent.'); setComments(rows=>[...rows,data.comment]); setCommentDraft(''); setReplyTo(null); setFeedPosts(rows=>rows.map(p=>p.id===commentPost.id?{...p,commentCount:p.commentCount+1}:p)); } catch(err) { setError(err instanceof Error?err.message:'Comment could not be sent.'); } finally { setCommentBusy(false); }
  }
  function compressPostPhoto(file:File):Promise<File> {
    return new Promise((resolve,reject)=>{
      const image=new Image();
      const objectUrl=URL.createObjectURL(file);
      image.onload=async()=>{
        URL.revokeObjectURL(objectUrl);
        const base=(file.name.replace(/\\.[^.]+$/,'')||'photo').slice(0,80);
        const targetBytes=250*1024;
        const maxDimension=1920;
        const initialScale=Math.min(1,maxDimension/Math.max(image.naturalWidth,image.naturalHeight));
        const qualities=[0.82,0.76,0.70,0.64,0.58,0.52];
        let smallestBlob:Blob|null=null;
        try {
          // Reduce quality first, then dimensions, aiming for 250 KB without
          // treating that target as a reason to destroy image quality.
          for(const dimensionScale of [1,0.9,0.8,0.7,0.6]) {
            const scale=initialScale*dimensionScale;
            const canvas=document.createElement('canvas');
            canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));
            canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
            const context=canvas.getContext('2d');
            if(!context) throw new Error('Could not process this image.');
            context.drawImage(image,0,0,canvas.width,canvas.height);
            for(const quality of qualities) {
              const blob=await new Promise<Blob|null>(done=>canvas.toBlob(done,'image/webp',quality));
              if(!blob) throw new Error('Could not compress this image.');
              if(!smallestBlob||blob.size<smallestBlob.size) smallestBlob=blob;
              if(blob.size<=targetBytes) {
                resolve(new File([blob],base+'.webp',{type:'image/webp',lastModified:Date.now()}));
                return;
              }
            }
          }
          // If a detailed image still exceeds the target, keep the best
          // result rather than repeatedly shrinking it to an unusable size.
          if(!smallestBlob) throw new Error('Could not compress this image.');
          resolve(new File([smallestBlob],base+'.webp',{type:'image/webp',lastModified:Date.now()}));
        } catch(error) {
          reject(error instanceof Error?error:new Error('Could not compress this image.'));
        }
      };
      image.onerror=()=>{URL.revokeObjectURL(objectUrl);reject(new Error('One of the selected images could not be opened.'));};
      image.src=objectUrl;
    });
  }
  async function toggleSavedPost(post:FeedPost) {
    try { const response=await fetch('/api/posts/'+post.id+'/save',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify({saved:!post.isSaved})}); const data=await response.json(); if(!response.ok) throw new Error(data.error||'Could not update saved post.'); setFeedPosts(rows=>groupTab==='saved'&&!data.saved?rows.filter(row=>row.id!==post.id):rows.map(row=>row.id===post.id?{...row,isSaved:data.saved}:row)); setMessage(data.saved?'Post saved.':'Post removed from saved posts.'); }
    catch(err) { setError(err instanceof Error?err.message:'Could not update saved post.'); }
  }
  async function reportPost(postId:number) {
    const reasons=['spam','harassment','hate','misinformation','inappropriate','other'];
    const selected=window.prompt('Choose a report reason: 1 Spam, 2 Harassment, 3 Hate, 4 Misinformation, 5 Inappropriate, 6 Other');
    if(!selected)return; const index=Number(selected)-1; if(!Number.isInteger(index)||index<0||index>=reasons.length){setError('Choose a valid report reason.');return;}
    const details=window.prompt('Additional details (optional):')||'';
    try { const response=await fetch('/api/posts/'+postId+'/report',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify({reason:reasons[index],details})}); const data=await response.json(); if(!response.ok)throw new Error(data.error||'Could not submit report.'); setPostMenuOpen(null); setMessage('Report submitted.'); }
    catch(err) { setError(err instanceof Error?err.message:'Could not submit report.'); }
  }
  async function reportComment(commentId:number) {
    const reasons=['spam','harassment','hate','misinformation','inappropriate','other'];
    const selected=window.prompt('Choose a report reason: 1 Spam, 2 Harassment, 3 Hate, 4 Misinformation, 5 Inappropriate, 6 Other');
    if(!selected)return;const index=Number(selected)-1;if(!Number.isInteger(index)||index<0||index>=reasons.length){setError('Choose a valid report reason.');return;}
    const details=window.prompt('Additional details (optional):')||'';
    try{const response=await fetch('/api/comments/'+commentId+'/report',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify({reason:reasons[index],details})});const data=await response.json();if(!response.ok)throw new Error(data.error||'Could not submit report.');setMessage('Report submitted.');}
    catch(err){setError(err instanceof Error?err.message:'Could not submit report.');}
  }
  async function togglePostNotifications(post:FeedPost) {
    try { const response=await fetch('/api/posts/'+post.id+'/notifications',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify({enabled:!post.notificationsEnabled})}); const data=await response.json(); if(!response.ok)throw new Error(data.error||'Could not update notifications.'); setFeedPosts(rows=>rows.map(row=>row.id===post.id?{...row,notificationsEnabled:data.enabled}:row)); setMessage(data.enabled?'Post notifications turned on.':'Post notifications turned off.'); }
    catch(err) { setError(err instanceof Error?err.message:'Could not update notifications.'); }
  }

  async function savePostEdit(postId:number) {
    setPostActionBusy(true);setError('');
    try{const response=await fetch('/api/posts/'+postId,{method:'PATCH',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify({body:editingPostBody})});const data=await response.json();if(!response.ok)throw new Error(data.error||'Could not edit post.');setFeedPosts(rows=>rows.map(post=>post.id===postId?{...post,body:data.body}:post));setEditingPost(null);setPostMenuOpen(null);setMessage(language==='bn'?'পোস্ট সম্পাদনা করা হয়েছে।':'Post updated.');}
    catch(err){setError(err instanceof Error?err.message:'Could not edit post.');}finally{setPostActionBusy(false);}
  }
  async function deletePost(postId:number) {
    if(!window.confirm(language==='bn'?'পোস্টটি স্থায়ীভাবে মুছে ফেলবেন?':'Permanently delete this post?'))return;
    setPostActionBusy(true);setError('');
    try{const response=await fetch('/api/posts/'+postId,{method:'DELETE',credentials:'include'});const data=await response.json();if(!response.ok)throw new Error(data.error||'Could not delete post.');setFeedPosts(rows=>rows.filter(post=>post.id!==postId));setPostMenuOpen(null);setMessage(language==='bn'?'পোস্টটি মুছে ফেলা হয়েছে।':'Post deleted.');}
    catch(err){setError(err instanceof Error?err.message:'Could not delete post.');}finally{setPostActionBusy(false);}
  }

  function renderMentionText(value:string) { return value.split(/(@[A-Za-z0-9._]{3,30})/g).map((part,index)=>part.startsWith('@')?<a key={index} className="mention-link" href={'/u/'+encodeURIComponent(part.slice(1))}>{part}</a>:part); }
  async function findMentionMatches(value:string,setMatches:(items:MentionMember[])=>void){
    const match=value.match(/(?:^|\\s)@([A-Za-z0-9._]{2,30})$/);
    if(!match){setMatches([]);return;}
    try{const response=await fetch('/api/members/search?q='+encodeURIComponent(match[1]),{credentials:'include'});const data=await response.json();setMatches(response.ok?data.members||[]:[]);}
    catch{setMatches([]);}
  }
  function insertMention(value:string,member:MentionMember,setValue:(next:string)=>void,setMatches:(items:MentionMember[])=>void){
    const next=value.replace(/(?:^|\\s)@([A-Za-z0-9._]{2,30})$/,matched=>matched.startsWith(' ')?' @'+member.username+' ':'@'+member.username+' ');
    setValue(next);setMatches([]);
  }
  async function submitPost(event: FormEvent) {
    event.preventDefault();
    if(!postDraft.trim() && postPhotos.length===0)return;
    setBusy(true); setError(''); setMessage('');
    try {
      const compressed=await Promise.all(postPhotos.map(compressPostPhoto));
      const formData=new FormData();
      formData.append('body',postDraft);
      compressed.forEach(file=>formData.append('photos',file,file.name));
      const response=await fetch('/api/posts',{method:'POST',credentials:'include',body:formData});
      const data=await response.json();
      if(!response.ok) throw new Error(localiseApiMessage(data.error||'পোস্ট জমা দেওয়া যায়নি।',language));
      setPostDraft('');setPostPhotos([]);setComposerOpen(false);
      if(postPhotoInput.current)postPhotoInput.current.value='';
      setMessage(localiseApiMessage(data.message,language));
      const feedResponse=await fetch('/api/feed?sort='+feedSort);
      if(feedResponse.ok){const feedData=await feedResponse.json();setFeedPosts(feedData.posts||[]);setMemberCount(feedData.memberCount||0);}
    } catch(err) {
      setError(localiseApiMessage(err instanceof Error?err.message:'একটি সমস্যা হয়েছে।',language));
    } finally {setBusy(false);}
  }

  async function submitEmailAction(event: FormEvent, action: 'resend-verification' | 'request-password-reset') {
    event.preventDefault(); setBusy(true); setError(''); setMessage('');
    try {
      const response = await fetch(`${API}/${action}`, { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({email}) });
      const data = await response.json();
      if (!response.ok) throw new Error(localiseApiMessage(data.error || 'অনুরোধটি সম্পন্ন করা যায়নি।', language));
      setMessage(localiseApiMessage(data.message, language));
    } catch (err) { setError(localiseApiMessage(err instanceof Error ? err.message : 'একটি সমস্যা হয়েছে।', language)); }
    finally { setBusy(false); }
  }

  async function submitPasswordReset(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setMessage('');
    const token = new URLSearchParams(window.location.search).get('token') || '';
    try {
      const response = await fetch(`${API}/reset-password`, { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({token,password:newPassword}) });
      const data = await response.json();
      if (!response.ok) throw new Error(localiseApiMessage(data.error || 'পাসওয়ার্ড পরিবর্তন করা যায়নি।', language));
      setMessage(localiseApiMessage(data.message, language)); setNewPassword('');
    } catch (err) { setError(localiseApiMessage(err instanceof Error ? err.message : 'একটি সমস্যা হয়েছে।', language)); }
    finally { setBusy(false); }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const endpoint = mode === 'register' ? 'register' : 'login';
      const body = mode === 'register'
        ? { displayName: name, email, password }
        : { email, password };
      const response = await fetch(`${API}/${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(body)
      });
      const data = await response.json();
      if (!response.ok) throw new Error(localiseApiMessage(data.error || 'অনুরোধটি সম্পন্ন করা যায়নি।', language));
      if (mode === 'register') {
        setMessage(localiseApiMessage(data.message, language));
        setPassword('');
      } else {
        setUser(data.user);
        setMode('home');
        setMessage(localiseApiMessage(data.message, language));
      }
    } catch (err) {
      setError(localiseApiMessage(err instanceof Error ? err.message : 'একটি সমস্যা হয়েছে।', language));
    } finally {
      setBusy(false);
    }
  }

  async function loadNotifications() {
    if(!user || user.accountStatus!=='active') return;
    setNotificationsBusy(true);
    try {
      const response=await fetch('/api/notifications',{credentials:'include'});
      const data=await response.json();
      if(!response.ok) throw new Error(data.error||'Notifications could not be loaded.');
      setNotifications(data.notifications||[]);
      setUnreadNotifications(data.unreadCount||0);
    } catch(err) { setError(err instanceof Error?err.message:'Notifications could not be loaded.'); }
    finally { setNotificationsBusy(false); }
  }

  async function openNotification(item:AppNotification) {
    setNotificationsOpen(false);
    if(!item.is_read) {
      await fetch('/api/notifications/'+item.id+'/read',{method:'PATCH',credentials:'include'});
      setNotifications(rows=>rows.map(n=>n.id===item.id?{...n,is_read:true}:n));
      setUnreadNotifications(n=>Math.max(0,n-1));
    }
    if(item.type==='post_rejected') {
      try {
        const response=await fetch('/api/notifications/'+item.id+'/rejection-details',{credentials:'include'});
        const data=await response.json();
        if(!response.ok) throw new Error(data.error||'Could not load the rejection details.');
        setRejectionDetail({rules:data.rules||[],feedback:data.feedback||''});
      } catch(err) {
        setError(err instanceof Error?err.message:'Could not load the rejection details.');
      }
      return;
    }
    if(item.entity_type==='post' && item.entity_id) {
      const post=feedPosts.find(p=>p.id===item.entity_id);
      if(post) openComments(post);
      else setMode('home');
    } else if(item.entity_type==='comment' && item.entity_id) {
      try {
        const response=await fetch('/api/comments/'+item.entity_id+'/context',{credentials:'include'});
        const data=await response.json();
        if(response.ok) {
          setMode('home');
          const post=feedPosts.find(p=>p.id===data.postId);
          if(post) openComments(post);
          else setMessage(language==='bn'?'সংশ্লিষ্ট পোস্টটি ফিডে পাওয়া যায়নি।':'The related post is not currently in the loaded feed.');
        }
      } catch { setError(language==='bn'?'মন্তব্যটি খোলা যায়নি।':'Could not open this comment.'); }
    }
  }

  async function markAllNotificationsRead() {
    const response=await fetch('/api/notifications/read-all',{method:'PATCH',credentials:'include'});
    if(response.ok) { setNotifications(rows=>rows.map(n=>({...n,is_read:true}))); setUnreadNotifications(0); }
  }

  async function logout() {
    setBusy(true);
    try {
      await fetch(`${API}/logout`, { method: 'POST', credentials: 'include' });
      setUser(null);
      setMode('home');
      setMessage(language === 'bn' ? 'আপনি লগআউট করেছেন।' : 'You have logged out.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-page">
      <header className="topbar">
        <a className="brand" href="/" aria-label="ChaksBook home">
          <span className="brand-mark"><Coffee size={21} strokeWidth={2.4} /></span>
          <span>ChaksBook</span>
        </a>
        <div className="header-tools"><span className="topbar-note">{language === 'bn' ? 'চা-খোর কল্যাণ সমিতি' : 'Chakosh Community'}</span>{user?.accountStatus==='active' && <div className="notification-wrap"><button className="notification-bell" aria-label="Notifications" onClick={()=>{const opening=!notificationsOpen;setNotificationsOpen(opening);if(opening)loadNotifications();}}><Bell size={20}/>{unreadNotifications>0 && <span className="notification-count">{unreadNotifications>99?'99+':unreadNotifications}</span>}</button>{notificationsOpen && <div className="notification-popover"><div className="notification-heading"><button type="button" className="notification-back" aria-label="Back to group" onClick={()=>setNotificationsOpen(false)}>←</button><strong>{language==='bn'?'নোটিফিকেশন' : 'Notifications'}</strong><button onClick={markAllNotificationsRead} disabled={!unreadNotifications}>{language==='bn'?'সব পড়া হয়েছে' : 'Mark all read'}</button></div>{notificationsBusy?<p className="notification-empty">Loading…</p>:notifications.length===0?<p className="notification-empty">{language==='bn'?'এখনো কোনো নোটিফিকেশন নেই।':'You have no notifications yet.'}</p>:<div className="notification-list">{notifications.map(n=><button key={n.id} className={'notification-item '+(!n.is_read?'unread':'')} onClick={()=>openNotification(n)}><span className="notification-avatar">{n.actor_avatar?<img src={n.actor_avatar} alt=""/>:(n.actor_name||'C').slice(0,1)}</span><span className="notification-copy"><span>{notificationMessage(n,language)}</span><small>{n.actor_name && n.actor_name+' · '}{new Date(n.created_at).toLocaleString(language==='bn'?'bn-BD':'en-GB')}</small></span>{!n.is_read && <i/>}</button>)}</div>}</div>}</div>}<div className="language-switch" aria-label="Language"><button type="button" className={language === 'bn' ? 'active' : ''} onClick={() => changeLanguage('bn')}>বাংলা</button><button type="button" className={language === 'en' ? 'active' : ''} onClick={() => changeLanguage('en')}>English</button></div></div>
      </header>
      {rejectionDetail && <div className="group-photo-modal-backdrop" role="presentation" onMouseDown={event=>{if(event.target===event.currentTarget)setRejectionDetail(null);}}>
        <section className="group-photo-modal moderation-reject-modal" role="dialog" aria-modal="true" aria-labelledby="rejection-detail-title">
          <header><h3 id="rejection-detail-title">{language==='bn'?'পোস্ট প্রত্যাখ্যানের কারণ':'Why your post was declined'}</h3><button type="button" onClick={()=>setRejectionDetail(null)} aria-label={language==='bn'?'বন্ধ করুন':'Close'}><X size={20}/></button></header>
          {rejectionDetail.rules.length>0 && <div className="moderation-reason-list">{rejectionDetail.rules.map(rule=><div key={rule.id}><strong>{rule.title}</strong>{rule.description&&<small>{rule.description}</small>}</div>)}</div>}
          {rejectionDetail.feedback && <div className="moderation-feedback-label"><strong>{language==='bn'?'মডারেটরের feedback':'Moderator feedback'}</strong><p>{rejectionDetail.feedback}</p></div>}
          {!rejectionDetail.rules.length&&!rejectionDetail.feedback&&<p className="admin-muted">{language==='bn'?'কোনো অতিরিক্ত ব্যাখ্যা দেওয়া হয়নি।':'No additional explanation was provided.'}</p>}
          <div className="request-actions moderation-dialog-actions"><button type="button" onClick={()=>setRejectionDetail(null)}>{language==='bn'?'বন্ধ করুন':'Close'}</button></div>
        </section>
      </div>}
      <section className="auth-shell">
        <div className="auth-intro">
          <div className="eyebrow"><span className="status-dot" /> {language === 'bn' ? 'THE CHAKOSH COMMUNITY' : 'THE CHAKOSH COMMUNITY'}</div>
          <h1>{language === 'bn' ? <>চা-খোরদের নিজস্ব <span>ঠিকানা।</span></> : <>Your community, <span>your place.</span></>}</h1>
          <p>{language === 'bn' ? 'চাকস-এর নিজস্ব অনলাইন কমিউনিটিতে যোগ দিন। পরিচিত মানুষ, আড্ডা আর চায়ের গল্প—সবকিছু এক জায়গায়।' : 'Join Chakosh’s own online community. Familiar faces, conversations and tea stories—all in one place.'}</p>
          <div className="feature-row">
            <div className="feature"><Users size={17} /><span>{language === 'bn' ? 'একটি কমিউনিটি' : 'One community'}</span></div>
            <div className="feature"><ShieldCheck size={17} /><span>{language === 'bn' ? 'মডারেটেড পরিবেশ' : 'Moderated community'}</span></div>
          </div>
        </div>

        <section className="auth-card">
          {mode === 'home' ? (
            <div className="group-page">
              <section className="group-cover">
                <div className="cover-art">{groupIdentity.coverPhotoUrl && <img className="cover-art-image" src={groupIdentity.coverPhotoUrl} alt="" onError={event=>{event.currentTarget.style.display='none';}}/>}<div className="cover-emblem"><Coffee size={42}/></div><span>CHAKSBOOK</span>{user?.role==='admin' && <button type="button" className="group-photo-edit cover-photo-edit" aria-label={language==='bn'?'কভার ছবি পরিবর্তন':'Change cover photo'} onClick={()=>openGroupPhotoPicker('cover')}><Camera size={19}/><span>{language==='bn'?'কভার ছবি সম্পাদনা':'Edit cover photo'}</span></button>}</div>
                <div className="group-identity">
                  <div className="group-avatar">{groupIdentity.profilePhotoUrl && <img src={groupIdentity.profilePhotoUrl} alt="Group profile" onError={event=>{event.currentTarget.style.display='none';}}/>}<Coffee className="group-avatar-fallback" size={30}/>{user?.role==='admin' && <button type="button" className="group-photo-edit avatar-photo-edit" aria-label={language==='bn'?'গ্রুপের প্রোফাইল ছবি পরিবর্তন':'Change group profile photo'} onClick={()=>openGroupPhotoPicker('profile')}><Camera size={16}/></button>}</div>
                  <div className="group-title"><h1>চা-খোর কল্যাণ সমিতি (চাকস)</h1><p>{language === 'bn' ? 'চা-খোরদের নিজস্ব অনলাইন কমিউনিটি' : 'The online community for tea lovers'}</p><small><Users size={14}/> {memberCount.toLocaleString()} {language === 'bn' ? 'জন সদস্য' : 'members'} · {language === 'bn' ? 'পাবলিক গ্রুপ' : 'Public group'}</small>{user && (user.role === 'admin' || user.role === 'moderator') && <button className="group-dashboard-button" onClick={() => { setMode('dashboard'); setAdminTab('overview'); setMessage(''); }}>{language === 'bn' ? 'ড্যাশবোর্ড' : 'Dashboard'}</button>}</div>
                  <div className="group-actions">{user ? <><button className="join-button" onClick={() => { setProfileUsername(user?.username || ''); setMode('profile'); }}>{language === 'bn' ? 'আপনার অ্যাকাউন্ট' : 'Your Account'}</button><button className="login-link" onClick={logout}>{language === 'bn' ? 'লগআউট' : 'Log Out'}</button></> : <><button className="join-button" onClick={() => setMode('register')}>{language === 'bn' ? 'যোগ দিন' : 'Join Group'}</button><button className="login-link" onClick={() => setMode('login')}>{language === 'bn' ? 'লগইন' : 'Log In'}</button></>}</div>
                </div>
                {groupPhotoPicker && <div className="group-photo-modal-backdrop" role="dialog" aria-modal="true" aria-label="Choose group photo"><section className="group-photo-modal"><header><h3>{groupPhotoPicker==='cover'?(language==='bn'?'কভার ছবি পরিবর্তন':'Change cover photo'):(language==='bn'?'প্রোফাইল ছবি পরিবর্তন':'Change profile photo')} </h3><button type="button" onClick={()=>setGroupPhotoPicker(null)} aria-label="Close"><X size={20}/></button></header><p>{language==='bn'?'গ্রুপে আগে শেয়ার করা ছবি বেছে নিন অথবা নতুন ছবি আপলোড করুন।':'Choose a photo already shared in the group, or upload a new one.'}</p><button type="button" className="join-button" disabled={groupPhotoBusy} onClick={()=>groupPhotoInput.current?.click()}><Camera size={16}/> {language==='bn'?'ছবি আপলোড করুন':'Upload a photo'}</button><input ref={groupPhotoInput} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={event=>{const file=event.target.files?.[0];if(file)uploadGroupPhoto(file);}}/>{groupPhotoChoices.length>0 && <><h4>{language==='bn'?'গ্রুপের বিদ্যমান ছবি':'Photos already shared in the group'}</h4><div className="group-photo-choices">{groupPhotoChoices.map((url,index)=><button type="button" key={url+'-'+index} disabled={groupPhotoBusy} onClick={()=>saveGroupPhoto(groupPhotoPicker,url)}><img src={url} alt="Existing group photo"/></button>)}</div></>}{groupPhotoBusy && <p className="admin-muted">{language==='bn'?'ছবি সংরক্ষণ হচ্ছে…':'Saving photo…'}</p>}{error && <p className="error-message">{error}</p>}</section></div>}
                <nav className="group-nav"><button className={groupTab==='discussion'?'active':''} onClick={()=>setGroupTab('discussion')}>{language === 'bn' ? 'আলোচনা' : 'Discussion'}</button><button className={groupTab==='members'?'active':''} onClick={()=>setGroupTab('members')}>{language === 'bn' ? 'সদস্য' : 'Members'}</button><button className={groupTab==='media'?'active':''} onClick={()=>setGroupTab('media')}>{language === 'bn' ? 'মিডিয়া' : 'Media'}</button><button className={groupTab==='about'?'active':''} onClick={()=>setGroupTab('about')}>{language === 'bn' ? 'সম্পর্কে' : 'About'}</button>{user?.accountStatus==='active' && <button className={groupTab==='saved'?'active':''} onClick={()=>setGroupTab('saved')}>{language==='bn'?'সংরক্ষিত':'Saved'}</button>}</nav>
              </section>
              <div className="group-content">
                 {groupTab === 'saved' ? <section className="group-feed"><div className="admin-panel"><h2>{language==='bn'?'সংরক্ষিত পোস্ট':'Saved posts'}</h2>{feedBusy?<p>Loading…</p>:feedPosts.length===0?<p className="admin-muted">{language==='bn'?'এখনো কোনো পোস্ট সংরক্ষণ করেননি।':'You have not saved any posts yet.'}</p>:feedPosts.map(post=><article className="post-card" key={post.id}><div className="post-author"><strong>{post.author.name}</strong></div>{post.body&&<p className="post-body">{renderMentionText(post.body)}</p>}{post.photos.length>0&&<div className={post.photos.length>1?'post-photos multi':'post-photos'}>{post.photos.map((photo,index)=><img key={index} src={photo} alt="Post attachment"/>)}</div>}<button type="button" className="saved-remove" onClick={()=>toggleSavedPost(post)}>Remove from saved</button></article>)}</div></section> : groupTab === 'members' ? <section className="group-feed"><div className="admin-panel"><h2>{language==='bn'?'সদস্য':'Members'}</h2>{groupMembers.length ? groupMembers.map(m=><div className="request-row" key={m.id}><div className="request-person"><strong>{m.display_name}</strong><span>@{m.username} · {m.role}</span></div></div>) : <p className="admin-muted">{language==='bn'?'কোনো অনুমোদিত সদস্য পাওয়া যায়নি।':'No approved members found.'}</p>}</div></section> : groupTab === 'media' ? <section className="group-feed"><div className="admin-panel"><h2>{language==='bn'?'মিডিয়া':'Media'}</h2>{feedPosts.filter(p=>p.photos.length).map(p=><article className="post-card" key={p.id}><strong>{p.author.name}</strong><div className="post-photos multi">{p.photos.map((photo,i)=><img key={i} src={photo} alt="Post media"/>)}</div></article>)}{!feedPosts.some(p=>p.photos.length) && <p className="admin-muted">{language==='bn'?'এখনো কোনো ছবি নেই।':'No photos have been shared yet.'}</p>}</div></section> : groupTab === 'about' ? <section className="group-feed"><div className="admin-panel"><h2>{language==='bn'?'সম্পর্কে':'About'}</h2><p>{language==='bn'?'চা, আড্ডা, গল্প আর ভালো লাগার মানুষের মিলনস্থল। চা-খোর কল্যাণ সমিতি (চাকস)-এর নিজস্ব অনলাইন কমিউনিটি।':'A place for tea, conversations, stories and good company. The official online community of Chakosh.'}</p><h3>{language==='bn'?'গ্রুপের নিয়ম':'Group Rules'}</h3><p>{language==='bn'?'সদস্যদের জন্য প্রযোজ্য নিয়মাবলি এখানে প্রকাশ করা হবে।':'Community rules will be published here.'}</p></div></section> : <>

                <aside className="group-sidebar">
                  <section className="side-card"><h3>{language === 'bn' ? 'গ্রুপ সম্পর্কে' : 'About'}</h3><p>{language === 'bn' ? 'চা, আড্ডা, গল্প আর ভালো লাগার মানুষের মিলনস্থল। চা-খোর কল্যাণ সমিতি (চাকস)-এর নিজস্ব অনলাইন কমিউনিটি।' : 'A place for tea, conversations, stories and good company. The official online community of Chakosh.'}</p><div className="side-meta"><Users size={16}/><span>{memberCount.toLocaleString()} {language === 'bn' ? 'জন সদস্য' : 'members'}</span></div><div className="side-meta"><ShieldCheck size={16}/><span>{language === 'bn' ? 'সবার জন্য উন্মুক্ত' : 'Public group'}</span></div></section>
                  <section className="side-card"><h3>{language === 'bn' ? 'গ্রুপের নিয়ম' : 'Group Rules'}</h3><p>{language === 'bn' ? 'সদস্যদের জন্য প্রযোজ্য নিয়মাবলি এখানে প্রকাশ করা হবে।' : 'Community rules will be published here.'}</p></section>
                  <p className="side-foot">ChaksBook · {language === 'bn' ? 'চাকস কমিউনিটির নিজস্ব প্ল্যাটফর্ম' : 'The home of the Chakosh community'}</p>
                </aside>
                <section className="group-feed">
                  
                  <div className="composer-card">{user?.accountStatus === 'active' ? <><button className="create-post" onClick={() => setComposerOpen(true)}><div className="mini-avatar">{user.displayName.slice(0,1)}</div><span>{language === 'bn' ? 'আপনার মনে কী আছে?' : 'What’s on your mind?'}</span></button>{composerOpen && <form className="post-composer" onSubmit={submitPost}><textarea value={postDraft} onChange={event => {setPostDraft(event.target.value);findMentionMatches(event.target.value,setPostMentionMatches);}} maxLength={10000} placeholder={language === 'bn' ? 'আপনার পোস্ট লিখুন…' : 'Write your post…'}/>{postMentionMatches.length>0 && <div className="mention-suggestions">{postMentionMatches.map(member=><button type="button" key={member.id} onClick={()=>insertMention(postDraft,member,setPostDraft,setPostMentionMatches)}><strong>{member.display_name}</strong><small>@{member.username}</small></button>)}</div>}<div className="post-photo-tools"><button type="button" className="post-photo-add" disabled={busy} onClick={()=>postPhotoInput.current?.click()}><Camera size={17}/> {language==='bn'?'ছবি যোগ করুন':'Add photos'}</button><input ref={postPhotoInput} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={event=>{const selected=Array.from(event.target.files||[]);if(selected.length+postPhotos.length>10){setError(language==='bn'?'একটি পোস্টে সর্বোচ্চ ১০টি ছবি যোগ করা যাবে।':'You can add up to 10 photos per post.');event.target.value='';return;}setPostPhotos(current=>[...current,...selected]);event.target.value='';}}/></div>{postPhotos.length>0 && <div className="post-photo-preview">{postPhotos.map((file,index)=><div className="post-photo-preview-item" key={file.name+'-'+file.lastModified+'-'+index}><img src={URL.createObjectURL(file)} alt={file.name}/><button type="button" aria-label="Remove photo" onClick={()=>setPostPhotos(current=>current.filter((_,i)=>i!==index))}>×</button><small>{file.name}</small></div>)}</div>}<div className="composer-footer"><small>{postDraft.length.toLocaleString()} / 10,000 · {postPhotos.length}/10 {language==='bn'?'ছবি':'photos'}</small><button type="button" className="login-link" onClick={() => {setComposerOpen(false);setPostDraft('');setPostPhotos([]);if(postPhotoInput.current)postPhotoInput.current.value='';}}>{language === 'bn' ? 'বাতিল' : 'Cancel'}</button><button type="submit" className="join-button" disabled={busy || (!postDraft.trim()&&!postPhotos.length)}>{busy ? (language==='bn'?'ছবি প্রস্তুত হচ্ছে…':'Preparing photos…') : (language === 'bn' ? 'পোস্ট জমা দিন' : 'Submit post')}</button></div><small className="composer-hint">{user.role === 'admin' || user.role === 'moderator' ? (language === 'bn' ? 'আপনার পোস্ট সরাসরি প্রকাশিত হবে।' : 'Your posts will be published immediately.') : (language === 'bn' ? 'প্রতিটি পোস্ট প্রকাশের আগে মডারেটর অনুমোদন করবেন।' : 'Every post is reviewed before publication.')}</small></form>}</> : <div className="visitor-note"><span>{language === 'bn' ? 'কমিউনিটিতে পোস্ট করতে যোগ দিন।' : 'Join the community to create posts.'}</span><button onClick={() => setMode('register')}>{language === 'bn' ? 'যোগ দিন' : 'Join'}</button></div>}</div><div className="feed-toolbar"><h2>{language === 'bn' ? 'পোস্ট' : 'Posts'}</h2><div className="sort-switch"><button className={feedSort === 'relevant' ? 'active' : ''} onClick={() => setFeedSort('relevant')}>{language === 'bn' ? 'প্রাসঙ্গিক' : 'Most Relevant'}</button><button className={feedSort === 'newest' ? 'active' : ''} onClick={() => setFeedSort('newest')}>{language === 'bn' ? 'সাম্প্রতিক' : 'Newest'}</button></div></div>
                  {feedBusy && <div className="empty-feed">{language === 'bn' ? 'পোস্ট লোড হচ্ছে…' : 'Loading posts…'}</div>}
                  {!feedBusy && feedPosts.length === 0 && <div className="empty-feed"><Coffee size={28}/><strong>{language === 'bn' ? 'এখনো কোনো পোস্ট নেই' : 'No posts yet'}</strong><span>{language === 'bn' ? 'অনুমোদিত পোস্ট এখানে দেখা যাবে।' : 'Approved posts will appear here.'}</span></div>}
                  {feedPosts.map(post => <article className="post-card" key={post.id}>
                    {(post.isAnnouncement || post.isFeatured || post.isPinned) && <div className="post-label">{post.isAnnouncement ? (language === 'bn' ? 'ঘোষণা' : 'Announcement') : post.isFeatured ? 'Featured' : (language === 'bn' ? 'পিন করা পোস্ট' : 'Pinned post')}</div>}
                    <div className="post-header-row"><div className="post-author"><div className="post-avatar">{post.author.avatarUrl ? <img src={post.author.avatarUrl} alt=""/> : post.author.name.slice(0,1)}</div><div><button className="post-author-link" onClick={() => { setProfileUsername(post.author.username); setMode('profile'); }}>{post.author.name}</button><small>{post.publishedAt ? new Date(post.publishedAt).toLocaleString(language === 'bn' ? 'bn-BD' : 'en-GB') : ''}</small></div></div>{user?.accountStatus==='active' && <div className="post-menu-wrap"><button type="button" className="post-menu-button" aria-label={language==='bn'?'পোস্টের বিকল্প':'Post options'} aria-expanded={postMenuOpen===post.id} onClick={()=>setPostMenuOpen(postMenuOpen===post.id?null:post.id)}><MoreHorizontal size={21}/></button>{postMenuOpen===post.id && <div className="post-menu-dropdown">{user.id===post.author.id && <button type="button" disabled={postActionBusy} onClick={()=>{setEditingPost(post.id);setEditingPostBody(post.body||'');setPostMenuOpen(null);}}>{language==='bn'?'সম্পাদনা':'Edit post'}</button>}<button type="button" onClick={()=>toggleSavedPost(post)}>{post.isSaved?'Unsave post':'Save post'}</button><button type="button" onClick={()=>togglePostNotifications(post)}>{post.notificationsEnabled?'Turn off notifications':'Turn on notifications'}</button>{user.id!==post.author.id && <button type="button" onClick={()=>reportPost(post.id)}>Report post</button>}{(user.id===post.author.id || user.role==='admin') && <button type="button" className="post-menu-delete" disabled={postActionBusy} onClick={()=>deletePost(post.id)}>{language==='bn'?'পোস্ট মুছুন':'Delete post'}</button>}</div>}</div>}</div>
{editingPost===post.id ? <div className="post-edit-box"><textarea value={editingPostBody} onChange={e=>setEditingPostBody(e.target.value)} maxLength={10000} placeholder={language==='bn'?'পোস্ট লিখুন…':'Write your post…'}/><div><button type="button" disabled={postActionBusy} onClick={()=>setEditingPost(null)}>{language==='bn'?'বাতিল':'Cancel'}</button><button type="button" className="post-edit-save" disabled={postActionBusy||(!editingPostBody.trim()&&!post.photos.length)} onClick={()=>savePostEdit(post.id)}>{postActionBusy?(language==='bn'?'সংরক্ষণ হচ্ছে…':'Saving…'):(language==='bn'?'সেভ':'Save')}</button></div></div> : post.body && <p className="post-body">{renderMentionText(post.body)}</p>}
                    {post.photos.length > 0 && <div className={post.photos.length > 1 ? 'post-photos multi' : 'post-photos'}>{post.photos.map((photo,index) => <img key={index} src={photo} alt="Post attachment"/>)}</div>}
                    <div className="post-stats"><span>{post.reactionCount.toLocaleString()} {language === 'bn' ? 'রিঅ্যাকশন' : 'reactions'}</span><button className="comment-count-link" onClick={()=>openComments(post)}>{post.commentCount.toLocaleString()} {language === 'bn' ? 'মন্তব্য' : 'comments'}</button></div>
                    <div className="post-actions"><div className="reaction-control" onMouseEnter={()=>{if(window.matchMedia('(hover: hover) and (pointer: fine)').matches)setReactionMenu(post.id);}} onMouseLeave={e=>{if(window.matchMedia('(hover: hover) and (pointer: fine)').matches){const next=e.relatedTarget as Node|null;if(!next||!e.currentTarget.contains(next))setReactionMenu(current=>current===post.id?null:current);}}} onPointerDown={e=>startReactionPress(e,post.id)} onPointerMove={reactionPointerMove} onPointerUp={e=>finishReactionPress(post.id,e)} onPointerCancel={cancelReactionPress}><button className={post.myReaction?'reacted':''} aria-pressed={Boolean(post.myReaction)} onContextMenu={e=>e.preventDefault()} onClick={()=>{if(suppressReactionClick.current){suppressReactionClick.current=false;return;}if(post.myReaction){choosePostReaction(post.id,null);return;}choosePostReaction(post.id,'tea');}}>{reactionChoices.find(r=>r.value===post.myReaction)?.emoji||'☕'} {reactionChoices.find(r=>r.value===post.myReaction)?.label|| (language==='bn'?'চা':'Tea')}</button>{reactionMenu===post.id && <div className="reaction-picker" ref={reactionPickerRef}>{reactionChoices.map(r=><button data-reaction={r.value} className={reactionHighlight===r.value?'highlighted':''} key={r.value} title={r.label} aria-label={r.label} onPointerEnter={()=>setReactionHighlight(r.value)} onClick={()=>choosePostReaction(post.id,r.value)}>{r.emoji}</button>)}</div>}</div><button onClick={()=>openComments(post)}>💬 {language === 'bn' ? 'মন্তব্য' : 'Comment'}</button><button onClick={()=>{navigator.clipboard?.writeText(window.location.origin+'/#post-'+post.id);setMessage(language==='bn'?'পোস্টের লিংক কপি হয়েছে।':'Post link copied.');}}>↗ {language === 'bn' ? 'শেয়ার' : 'Share'}</button></div>
                  </article>)}
                </section>
                 </>}
               </div>
              {commentPost && <div className="comments-overlay" role="dialog" aria-modal="true" aria-label="Post comments"><div className="comments-sheet">
                <header className="comments-header"><button onClick={()=>{setCommentPost(null);setReplyTo(null);}}>←</button><div><strong>{language==='bn'?'মন্তব্য':'Comments'}</strong><small>{commentPost.author.name} · {commentPost.commentCount}</small></div><button onClick={()=>setCommentPost(null)}>✕</button></header>
                <div className="comments-post-context">{commentPost.body ? renderMentionText(commentPost.body) : ''}</div><div className="comments-sort"><span>{language==='bn'?'মন্তব্য সাজান':'Sort comments'}</span><select value={commentSort} onChange={e=>changeCommentSort(e.target.value as 'relevant'|'newest'|'oldest')}><option value="relevant">{language==='bn'?'প্রাসঙ্গিক':'Most relevant'}</option><option value="newest">{language==='bn'?'নতুন':'Newest'}</option><option value="oldest">{language==='bn'?'পুরোনো':'Oldest'}</option></select></div><div className="comments-list">
                  {comments.length===0 ? <p className="admin-muted">{language==='bn'?'এখনো কোনো মন্তব্য নেই।':'No comments yet.'}</p> : comments.filter(c=>!c.parentId).map(c=><div className="comment-thread" key={c.id}>
                    <div className="comment-item"><div className="mini-avatar">{c.author.name.slice(0,1)}</div><div className="comment-bubble"><strong>{c.author.name}</strong>{editingComment===c.id?<><textarea className="comment-edit-input" value={editCommentDraft} onChange={e=>setEditCommentDraft(e.target.value)}/><div className="comment-edit-actions"><button onClick={()=>saveCommentEdit(c.id)}>{language==='bn'?'সেভ':'Save'}</button><button onClick={()=>setEditingComment(null)}>{language==='bn'?'বাতিল':'Cancel'}</button></div></>:<><p>{c.deleted?(language==='bn'?'এই মন্তব্যটি মুছে ফেলা হয়েছে।':'This comment was deleted.'):renderMentionText(c.body)}</p><small>{new Date(c.createdAt).toLocaleString(language==='bn'?'bn-BD':'en-GB')}{c.edited?' · Edited':''}</small></>}</div></div>
                    <div className="comment-tools">{!c.deleted && user?.id!==c.author.id && <button onClick={()=>reportComment(c.id)}>{language==='bn'?'রিপোর্ট':'Report'}</button>}{!c.deleted && <button onClick={()=>setReplyTo(c)}>{language==='bn'?'রিপ্লাই':'Reply'}</button>}{user?.id===c.author.id && !c.deleted && <><button onClick={()=>{setEditingComment(c.id);setEditCommentDraft(c.body);}}>{language==='bn'?'সম্পাদনা':'Edit'}</button><button onClick={()=>deleteComment(c.id)}>{language==='bn'?'মুছুন':'Delete'}</button></>}<button className={c.myReaction?'comment-reacted':''} onClick={()=>chooseCommentReaction(c.id,c.myReaction?null:'tea')}>{c.myReaction==='love'?'❤️':c.myReaction==='haha'?'😂':c.myReaction==='wow'?'😮':c.myReaction==='sad'?'😢':c.myReaction==='angry'?'😡':'☕'} {c.reactionCount||''}</button><button type="button" className="comment-reaction-more" aria-label={language==='bn'?'রিঅ্যাকশন বেছে নিন':'Choose a reaction'} aria-expanded={commentReactionMenu===c.id} onClick={()=>setCommentReactionMenu(commentReactionMenu===c.id?null:c.id)}>{language==='bn'?'আরও':'More'}</button>{commentReactionMenu===c.id && <span className="comment-reaction-picker">{reactionChoices.map(r=><button type="button" key={r.value} title={r.label} aria-label={r.label} onClick={()=>chooseCommentReaction(c.id,r.value)}>{r.emoji}</button>)}</span>}</div>
                    {comments.filter(reply=>reply.parentId===c.id).map(reply=><div className="comment-reply" key={reply.id}><div className="mini-avatar">{reply.author.name.slice(0,1)}</div><div className="comment-bubble"><strong>{reply.author.name}</strong><p>{renderMentionText(reply.body)}</p><small>{new Date(reply.createdAt).toLocaleString(language==='bn'?'bn-BD':'en-GB')}</small></div></div>)}
                  </div>)}
                </div>
                {commentPost.commentsLocked ? <p className="comments-locked">{language==='bn'?'এই পোস্টে মন্তব্য বন্ধ রাখা হয়েছে।':'Comments are turned off.'}</p> : user?.accountStatus==='active' ? <form className="comment-composer" onSubmit={submitComment}>{replyTo && <div className="replying-to">{language==='bn'?'রিপ্লাই দিচ্ছেন':'Replying to'} {replyTo.author.name} <button type="button" onClick={()=>setReplyTo(null)}>×</button></div>}<textarea value={commentDraft} onChange={e=>{setCommentDraft(e.target.value);findMentionMatches(e.target.value,setCommentMentionMatches);}} placeholder={language==='bn'?'মন্তব্য লিখুন…':'Write a comment…'} maxLength={5000}/>{commentMentionMatches.length>0 && <div className="mention-suggestions">{commentMentionMatches.map(member=><button type="button" key={member.id} onClick={()=>insertMention(commentDraft,member,setCommentDraft,setCommentMentionMatches)}><strong>{member.display_name}</strong><small>@{member.username}</small></button>)}</div>}<button type="submit" disabled={commentBusy||!commentDraft.trim()}>{commentBusy?'…':(language==='bn'?'পোস্ট করুন':'Comment')}</button></form> : <div className="comments-locked">{language==='bn'?'মন্তব্য করতে লগইন করুন।':'Log in to comment.'}<button onClick={()=>{setCommentPost(null);setMode('login');}}>Log in</button></div>}
              </div></div>}
            </div>
          ) : mode === 'resend' || mode === 'forgot' ? (
            <div className="auth-result">
              <span className="result-icon"><Mail size={23} /></span>
              <h2>{mode === 'resend' ? (language === 'bn' ? 'যাচাইকরণ ইমেইল আবার পাঠান' : 'Resend verification email') : (language === 'bn' ? 'পাসওয়ার্ড ভুলে গেছেন?' : 'Forgot password?')}</h2>
              <p>{mode === 'resend' ? (language === 'bn' ? 'আপনার অ্যাকাউন্টের ইমেইল ঠিকানাটি দিন।' : 'Enter the email address used for your account.') : (language === 'bn' ? 'আপনার যাচাইকৃত ইমেইলে পাসওয়ার্ড রিসেটের লিংক পাঠানো হবে।' : 'We’ll send a password reset link if the email belongs to a verified account.')}</p>
              <form onSubmit={event => submitEmailAction(event, mode === 'resend' ? 'resend-verification' : 'request-password-reset')}>
                <label className="field"><span>{language === 'bn' ? 'ইমেইল ঠিকানা' : 'Email Address'}</span><div className="input-wrap"><Mail size={18}/><input type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="name@example.com" required autoComplete="email"/></div></label>
                {error && <p className="error-message" role="alert">{error}</p>}{message && <p className="success-message" role="status">{message}</p>}
                <button className="primary-button" type="submit" disabled={busy}>{busy ? '…' : (mode === 'resend' ? (language === 'bn' ? 'আবার পাঠান' : 'Send verification email') : (language === 'bn' ? 'রিসেট লিংক পাঠান' : 'Send reset link'))}</button>
              </form>
              <button className="login-link" onClick={()=>{setMode('login');setError('');setMessage('');}}>{language === 'bn' ? 'লগইনে ফিরে যান' : 'Back to Log In'}</button>
            </div>
          ) : mode === 'reset' ? (
            <div className="auth-result">
              <span className="result-icon"><LockKeyhole size={23}/></span><h2>{language === 'bn' ? 'নতুন পাসওয়ার্ড দিন' : 'Set a new password'}</h2>
              <form onSubmit={submitPasswordReset}>
                <label className="field"><span>{language === 'bn' ? 'নতুন পাসওয়ার্ড' : 'New password'}</span><div className="input-wrap"><LockKeyhole size={18}/><input type="password" value={newPassword} onChange={e=>setNewPassword(e.target.value)} minLength={10} maxLength={72} required autoComplete="new-password" placeholder={language === 'bn' ? 'কমপক্ষে ১০ অক্ষর' : 'At least 10 characters'}/></div></label>
                {error && <p className="error-message" role="alert">{error}</p>}{message && <p className="success-message" role="status">{message}</p>}
                <button className="primary-button" type="submit" disabled={busy}>{busy ? '…' : (language === 'bn' ? 'পাসওয়ার্ড পরিবর্তন করুন' : 'Change password')}</button>
              </form>
              <button className="login-link" onClick={()=>{setMode('login');setError('');setMessage('');}}>{language === 'bn' ? 'লগইনে ফিরে যান' : 'Back to Log In'}</button>
            </div>
          ) : mode === 'verify' ? (
            <div className="auth-result">
              <span className="result-icon"><Mail size={23} /></span>
              <h2>{language === 'bn' ? 'ইমেইল যাচাই' : 'Email Verification'}</h2>
              {busy && <p>{language === 'bn' ? 'আপনার ইমেইল যাচাই করা হচ্ছে…' : 'Verifying your email…'}</p>}
              {message && <p className="success-message">{message}</p>}
              {error && <p className="error-message">{error}</p>}
              <button className="primary-button" onClick={() => { setMode('login'); setError(''); setMessage(''); window.history.replaceState({}, '', '/'); }}>{language === 'bn' ? 'লগইন পেজে যান' : 'Go to Login'}</button>
            </div>

          ) : mode === 'profile' && profile ? (
            <div className="member-profile">
              <div className="profile-cover">
                {profile.cover_url ? <img className="profile-cover-image" src={profile.cover_url} alt="" /> : <span>CHAKSBOOK</span>}
                {user && user.id===profile.id && <button type="button" className="profile-photo-edit profile-cover-edit" onClick={()=>openProfilePhotoPicker('cover')} aria-label="Change cover photo"><Camera size={17}/><span>Change cover photo</span></button>}
                <div className="profile-avatar">{profile.avatar_url ? <img src={profile.avatar_url} alt="" /> : profile.display_name.slice(0,1)}{user && user.id===profile.id && <button type="button" className="profile-photo-edit profile-avatar-edit" onClick={()=>openProfilePhotoPicker('avatar')} aria-label="Change profile photo"><Camera size={16}/></button>}</div>
              </div>
              <div className="profile-heading"><div><h1>{profile.display_name}</h1><p>@{profile.username}</p>{profile.bio && <div className="profile-bio">{profile.bio}</div>}<div className="profile-details">{profile.location && <span>📍 {profile.location}</span>}{profile.website && <a href={profile.website} target="_blank" rel="noreferrer">{profile.website}</a>}</div></div>
                {user && user.id === profile.id && <button className="join-button" onClick={() => setProfileEditing(v => !v)}>{profileEditing ? 'Cancel editing' : 'Edit profile'}</button>}
              </div>
              {profilePhotoPicker && user && user.id===profile.id && <div className="group-photo-modal-backdrop" role="dialog" aria-modal="true" aria-label="Choose profile photo"><section className="group-photo-modal profile-photo-modal"><header><h3>{profilePhotoPicker==='cover'?'Change cover photo':'Change profile photo'}</h3><button type="button" onClick={()=>setProfilePhotoPicker(null)} aria-label="Close"><X size={20}/></button></header><p>Choose a photo already shared in the group, or upload a new one.</p><button type="button" className="join-button" disabled={profilePhotoBusy} onClick={()=>profilePhotoInput.current?.click()}><Camera size={16}/> Upload a photo</button><input ref={profilePhotoInput} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={event=>{const file=event.target.files?.[0];if(file)uploadProfilePhoto(file);}}/>{profilePhotoChoices.length>0 && <><h4>Photos already shared in the group</h4><div className="group-photo-choices">{profilePhotoChoices.map((url,index)=><button type="button" key={url+'-'+index} disabled={profilePhotoBusy} onClick={()=>applyProfilePhoto(profilePhotoPicker,url)}><img src={url} alt="Existing group photo"/></button>)}</div></>}{profilePhotoBusy && <p className="admin-muted">Saving photo…</p>}{error && <p className="error-message">{error}</p>}</section></div>}
              {profileEditing && user && user.id === profile.id && <form className="profile-edit-form" onSubmit={saveProfile}>
                <h3>Edit profile</h3>
                <label>Username<input value={profileForm.username} onChange={e=>setProfileForm(v=>({...v,username:e.target.value}))} minLength={3} maxLength={30} pattern="[A-Za-z0-9._]+" required/><small>Unique link: chaksbook.nisorgo.com/u/{profileForm.username || 'username'}</small></label>
                <label>Name<input value={profileForm.displayName} onChange={e=>setProfileForm(v=>({...v,displayName:e.target.value}))} minLength={2} maxLength={80} required/></label>
                <label>Bio<textarea value={profileForm.bio} onChange={e=>setProfileForm(v=>({...v,bio:e.target.value}))} maxLength={500}/></label>
                <p className="profile-photo-hint">Use the camera buttons on your profile cover and profile picture to upload or choose photos.</p>
                <label>Location<input value={profileForm.location} onChange={e=>setProfileForm(v=>({...v,location:e.target.value}))} maxLength={120}/></label>
                <label>Website<input type="url" value={profileForm.website} onChange={e=>setProfileForm(v=>({...v,website:e.target.value}))} placeholder="https://…"/></label>
                <div className="profile-form-actions"><button type="button" className="login-link" onClick={()=>setProfileEditing(false)}>Cancel</button><button className="join-button" type="submit" disabled={profileSaving}>{profileSaving ? 'Saving…' : 'Save changes'}</button></div>
              </form>}
              {message && <p className="success-message">{message}</p>}{error && <p className="error-message">{error}</p>}
              <div className="profile-posts"><h2>Posts</h2>{profilePosts.length ? profilePosts.map(post=><article className="post-card" key={post.id}>{post.body && <p className="post-body">{post.body}</p>}<small>{new Date(post.published_at).toLocaleString()}</small></article>) : <p className="admin-muted">No published posts yet.</p>}</div>
            </div>
          ) : mode === 'dashboard' && user && (user.role === 'admin' || user.role === 'moderator') ? (
            <div className="admin-dashboard">
              <div className="admin-heading">
                <div className="admin-heading-brand"><span className="admin-kicker">{language === 'bn' ? 'গ্রুপ পরিচালনা' : 'GROUP MANAGEMENT'}</span><h2>{language === 'bn' ? 'অ্যাডমিন টুলস' : 'Admin Tools'}</h2><p>চা-খোর কল্যাণ সমিতি (চাকস) · {user.displayName} · {user.role === 'admin' ? (language === 'bn' ? 'অ্যাডমিন' : 'Admin') : (language === 'bn' ? 'মডারেটর' : 'Moderator')}</p></div>
                <button className="back-button" onClick={() => { setMode('home'); setMessage(''); }}>{language === 'bn' ? 'গ্রুপে ফিরে যান' : 'View Group'}</button>
              </div>
              {rejectingPostId!==null && <div className="group-photo-modal-backdrop" role="presentation" onMouseDown={event=>{if(event.target===event.currentTarget&&!adminBusy)setRejectingPostId(null);}}>
                <section className="group-photo-modal moderation-reject-modal" role="dialog" aria-modal="true" aria-labelledby="reject-post-title">
                  <header><h3 id="reject-post-title">{language==='bn'?'পোস্ট প্রত্যাখ্যান করুন':'Decline post'}</h3><button type="button" disabled={adminBusy} onClick={()=>setRejectingPostId(null)} aria-label={language==='bn'?'বন্ধ করুন':'Close'}><X size={20}/></button></header>
                  <p>{groupRules.length?(language==='bn'?'পোস্ট প্রত্যাখ্যান করতে অন্তত একটি প্রযোজ্য গ্রুপের নিয়ম নির্বাচন করুন। নিচে অতিরিক্ত feedback-ও দিতে পারেন।':'Select at least one applicable group rule to decline this post. You can also add written feedback below.'):(language==='bn'?'এখন কোনো সক্রিয় গ্রুপের নিয়ম নেই। পোস্ট প্রত্যাখ্যান করতে লিখিত feedback আবশ্যক।':'There are no active group rules. Written feedback is required to decline this post.')}</p>
                  {groupRules.length ? <>
                    <div className="moderation-selection-summary" aria-live="polite">
                      <strong>{language==='bn'?selectedRejectionRuleIds.length+'টি নিয়ম নির্বাচিত':selectedRejectionRuleIds.length+' of '+groupRules.length+' rules selected'}</strong>
                      <span>{language==='bn'?'পোস্টের ক্ষেত্রে প্রযোজ্য সব নিয়ম নির্বাচন করুন।':'Select every rule that applies to this post.'}</span>
                    </div>
                    <div className="moderation-reason-list">{groupRules.map(rule=><label className={selectedRejectionRuleIds.includes(rule.id)?'selected':''} key={rule.id}><input type="checkbox" checked={selectedRejectionRuleIds.includes(rule.id)} onChange={event=>setSelectedRejectionRuleIds(current=>event.target.checked?[...current,rule.id]:current.filter(id=>id!==rule.id))}/><span><strong>{rule.title}</strong>{rule.description&&<small>{rule.description}</small>}</span></label>)}</div>
                  </> : <p className="admin-muted">{language==='bn'?'এখনো কোনো সক্রিয় গ্রুপের নিয়ম যোগ করা হয়নি। পোস্ট প্রত্যাখ্যান করতে লিখিত feedback দিন।':'No active group rules have been added yet. Written feedback is required to decline this post.'}</p>}
                  <label className="moderation-feedback-label">{language==='bn'?(groupRules.length?'অতিরিক্ত feedback (ঐচ্ছিক)':'লিখিত feedback (আবশ্যক)'):(groupRules.length?'Additional feedback (optional)':'Written feedback (required)')}
                    <textarea rows={4} maxLength={1000} value={rejectionFeedback} onChange={event=>setRejectionFeedback(event.target.value)} placeholder={language==='bn'?'সদস্যকে কেন পোস্টটি প্রত্যাখ্যান করা হয়েছে তা বুঝিয়ে লিখুন…':'Explain why the post is being declined…'}/>
                    <small className="moderation-character-count">{rejectionFeedback.length}/1000</small>
                  </label>
                  <div className="request-actions moderation-dialog-actions"><button type="button" disabled={adminBusy||(groupRules.length>0?!selectedRejectionRuleIds.length:!rejectionFeedback.trim())} onClick={()=>decidePost(rejectingPostId,'reject',selectedRejectionRuleIds,rejectionFeedback)}>{adminBusy?(language==='bn'?'সংরক্ষণ হচ্ছে…':'Submitting…'):(language==='bn'?'প্রত্যাখ্যান ও কারণ পাঠান':'Decline & notify member')}</button><button type="button" className="reject-button" disabled={adminBusy} onClick={()=>setRejectingPostId(null)}>{language==='bn'?'বাতিল':'Cancel'}</button></div>
                </section>
              </div>}
              <nav className="admin-tabs">
                <button className={adminTab === 'overview' ? 'selected' : ''} onClick={() => { setAdminTab('overview'); setMessage(''); }}>{language === 'bn' ? 'ওভারভিউ' : 'Overview'}</button>
                <button className={adminTab === 'posts' ? 'selected' : ''} onClick={() => { setAdminTab('posts'); setMessage(''); }}>{language === 'bn' ? 'পোস্ট' : 'Posts'}</button>
                <button className={adminTab === 'members' ? 'selected' : ''} onClick={() => { setAdminTab('members'); setMessage(''); }}>{language === 'bn' ? 'সদস্যপদ অনুরোধ' : 'Membership Requests'}</button>
                <button className={adminTab === 'directory' ? 'selected' : ''} onClick={() => { setAdminTab('directory'); setMemberListTab('all'); setMessage(''); }}>{language === 'bn' ? 'সকল সদস্য' : 'All Members'}</button>
                <button className={adminTab === 'reports' ? 'selected' : ''} onClick={() => { setAdminTab('reports'); setMessage(''); }}>{language === 'bn' ? 'রিপোর্ট' : 'Reports'}</button>
                <button className={adminTab === 'activity' ? 'selected' : ''} onClick={() => { setAdminTab('activity'); setMessage(''); }}>{language === 'bn' ? 'অ্যাক্টিভিটি লগ' : 'Activity Log'}</button>
                {user.role==='admin' && <button className={adminTab === 'groupRules' ? 'selected' : ''} onClick={() => { setAdminTab('groupRules'); setMessage(''); resetGroupRuleForm(); }}>{language === 'bn' ? 'গ্রুপের নিয়ম' : 'Group Rules'}</button>}
              </nav>
              {adminBusy && <p className="admin-muted">{language === 'bn' ? 'তথ্য লোড হচ্ছে…' : 'Loading…'}</p>}
              {adminError && <p className="error-message">{adminError}</p>}
              {message && <p className="success-message">{message}</p>}
              {adminTab === 'overview' && overview && (
                <>
                  <div className="admin-stat-grid">
                    <div className="admin-stat"><span>{language === 'bn' ? 'অপেক্ষমাণ পোস্ট' : 'Pending Posts'}</span><strong>{overview.counts.pendingPosts}</strong></div>
                    <div className="admin-stat"><span>{language === 'bn' ? 'সদস্যপদ অনুরোধ' : 'Membership Requests'}</span><strong>{overview.counts.pendingMemberships}</strong></div>
                    <div className="admin-stat"><span>{language === 'bn' ? 'অমীমাংসিত রিপোর্ট' : 'Unresolved Reports'}</span><strong>{overview.counts.unresolvedReports}</strong></div>
                  </div>
                  <div className="admin-panel"><h3>{language === 'bn' ? 'সাম্প্রতিক মডারেশন কার্যক্রম' : 'Recent Moderation Activity'}</h3>{overview.recentActivity.length ? overview.recentActivity.map(item => <div className="activity-row" key={item.id}><strong>{item.actor_name || 'System'}</strong><span>{item.action_type.replaceAll('_',' ')}</span><small>{new Date(item.created_at).toLocaleString()}</small></div>) : <p className="admin-muted">{language === 'bn' ? 'এখনো কোনো কার্যক্রম নেই।' : 'No activity yet.'}</p>}</div>
                </>
              )}
              {adminTab === 'posts' && <div className="admin-panel">
                <div className="pending-post-heading"><div><h3>{language === 'bn' ? 'অনুমোদনের অপেক্ষায় থাকা পোস্ট' : 'Pending Posts'}</h3><small>{pendingPosts.length} {language==='bn'?'টি পোস্ট অপেক্ষমাণ':'posts awaiting review'}</small></div><button type="button" className="pending-refresh-button" disabled={adminBusy} onClick={refreshPendingPosts}>{language==='bn'?'রিফ্রেশ':'Refresh'}</button></div>
                {pendingPosts.length>0 && <div className="pending-post-tools"><input type="search" value={pendingPostQuery} onChange={event=>setPendingPostQuery(event.target.value)} placeholder={language==='bn'?'সদস্য বা পোস্ট খুঁজুন…':'Search member or post…'} aria-label={language==='bn'?'সদস্য বা পোস্ট খুঁজুন':'Search member or post'}/><select value={pendingPostSort} onChange={event=>setPendingPostSort(event.target.value as 'oldest'|'newest')} aria-label={language==='bn'?'পোস্ট সাজান':'Sort pending posts'}><option value="oldest">{language==='bn'?'পুরোনো আগে':'Oldest first'}</option><option value="newest">{language==='bn'?'নতুন আগে':'Newest first'}</option></select></div>}
                {pendingPosts.length ? (()=>{const query=pendingPostQuery.trim().toLocaleLowerCase();const visible=[...pendingPosts].filter(post=>!query||post.author_name.toLocaleLowerCase().includes(query)||(post.body||'').toLocaleLowerCase().includes(query)).sort((a,b)=>pendingPostSort==='oldest'?new Date(a.created_at).getTime()-new Date(b.created_at).getTime():new Date(b.created_at).getTime()-new Date(a.created_at).getTime());return visible.length? <>{visible.map(post => <div className="pending-post-row" key={post.id}><strong>{post.author_name}</strong>{post.body && <p>{post.body}</p>}{post.photos?.length > 0 && <div className={`pending-post-photos ${post.photos.length > 1 ? 'multi' : ''}`}>{post.photos.map((photo,index) => <a key={photo+index} href={photo} target="_blank" rel="noreferrer" aria-label={language === 'bn' ? 'ছবি পূর্ণ আকারে দেখুন' : 'Open full-size photo'}><img src={photo} alt={language === 'bn' ? 'পর্যালোচনার অপেক্ষায় থাকা পোস্টের ছবি' : 'Pending post attachment'} loading="lazy" /></a>)}</div>}<small>{new Date(post.created_at).toLocaleString(language==='bn'?'bn-BD':'en-GB')}</small><div className="request-actions"><button disabled={adminBusy} onClick={() => decidePost(post.id, 'approve')}>{language === 'bn' ? 'অনুমোদন ও প্রকাশ' : 'Approve & Publish'}</button><button className="reject-button" disabled={adminBusy} onClick={() => {setRejectingPostId(post.id);setSelectedRejectionRuleIds([]);setRejectionFeedback('');setAdminError('');}}>{language === 'bn' ? 'প্রত্যাখ্যান' : 'Decline'}</button></div></div>)}</>:<p className="admin-muted pending-empty-filter">{language==='bn'?'এই অনুসন্ধানে কোনো পোস্ট পাওয়া যায়নি।':'No pending posts match your search.'}</p>})() : <p className="admin-muted">{language === 'bn' ? 'এখন কোনো পোস্ট অনুমোদনের অপেক্ষায় নেই।' : 'No posts are waiting for approval.'}</p>}
              </div>}
              {adminTab === 'members' && (
                <div className="admin-panel"><h3>{language === 'bn' ? 'সদস্যপদ অনুরোধ' : 'Membership Requests'}</h3>{requests.length ? requests.map(item => <div className="request-row" key={item.request_id}><div className="request-person"><strong>{item.display_name}</strong><span>{item.email}</span><small>{new Date(item.requested_at).toLocaleDateString()}</small></div><div className="request-actions"><button disabled={adminBusy} onClick={() => decideMembership(item.request_id, 'approve')}>{language === 'bn' ? 'অনুমোদন' : 'Approve'}</button><button className="reject-button" disabled={adminBusy} onClick={() => decideMembership(item.request_id, 'reject')}>{language === 'bn' ? 'প্রত্যাখ্যান' : 'Decline'}</button></div></div>) : <p className="admin-muted">{language === 'bn' ? 'এখন কোনো অপেক্ষমাণ যাচাইকৃত আবেদন নেই।' : 'No verified membership requests are waiting for approval.'}</p>}</div>
              )}
              {adminTab === 'directory' && (
                <div className="admin-panel">
                  <nav className="member-subtabs">
                    <button className={memberListTab==='all'?'selected':''} onClick={()=>{setOpenMemberMenu(null);setMemberListTab('all');}}>{language==='bn'?'সকল সদস্য':'All Members'}</button>
                    <button className={memberListTab==='suspended'?'selected':''} onClick={()=>{setOpenMemberMenu(null);setMemberListTab('suspended');}}>{language==='bn'?'স্থগিত':'Suspended'} ({suspendedMembers.length})</button>
                    <button className={memberListTab==='banned'?'selected':''} onClick={()=>{setOpenMemberMenu(null);setMemberListTab('banned');}}>{language==='bn'?'নিষিদ্ধ':'Banned'} ({bannedMembers.length})</button>
                  </nav>
                   {(() => {
                     const sourceMembers=memberListTab==='all'?adminMembers:memberListTab==='suspended'?suspendedMembers:bannedMembers;
                     const query=memberDirectoryQuery.trim().toLocaleLowerCase();
                     const visibleMembers=sourceMembers.filter(member=>{
                       const matchesQuery=!query||[member.display_name,member.username,member.email||''].some(value=>value.toLocaleLowerCase().includes(query));
                       return matchesQuery&&(memberDirectoryRole==='all'||member.role===memberDirectoryRole);
                     });
                     return <>
                       <div className="member-directory-tools">
                         <input type="search" value={memberDirectoryQuery} onChange={event=>setMemberDirectoryQuery(event.target.value)} placeholder={language==='bn'?'নাম, ইউজারনেম বা ইমেইল দিয়ে খুঁজুন…':'Search name, username or email…'} aria-label={language==='bn'?'সদস্য খুঁজুন':'Search members'}/>
                         <select value={memberDirectoryRole} onChange={event=>setMemberDirectoryRole(event.target.value as 'all'|'member'|'moderator'|'admin')} aria-label={language==='bn'?'ভূমিকা অনুযায়ী ফিল্টার':'Filter by role'}>
                           <option value="all">{language==='bn'?'সব ভূমিকা':'All roles'}</option><option value="member">{language==='bn'?'সদস্য':'Members'}</option><option value="moderator">{language==='bn'?'মডারেটর':'Moderators'}</option><option value="admin">{language==='bn'?'অ্যাডমিন':'Admins'}</option>
                         </select>
                       </div>
                       <div className="member-directory-result-count">{language==='bn'?'দেখানো হচ্ছে ':'Showing '}{visibleMembers.length}{language==='bn'?' / ':' of '}{sourceMembers.length}{language==='bn'?' জন সদস্য':' members'}</div>
                       <h3>{memberListTab==='all'?(language==='bn'?'সকল সদস্য':'Member Directory') : memberListTab==='suspended'?(language==='bn'?'স্থগিত সদস্য':'Suspended Members'):(language==='bn'?'নিষিদ্ধ সদস্য':'Banned Members')} ({visibleMembers.length})</h3>
                       {visibleMembers.length ? visibleMembers.map(member=><div className="request-row member-directory-row" key={member.id}>
                    <div className="request-person"><strong>{member.display_name}</strong><span>{member.email||'—'} · @{member.username}</span>
                      <small>{language==='bn'?'অবস্থা: ':'Status: '}{member.account_status} · {language==='bn'?'ভূমিকা: ':'Role: '}{member.role} · {language==='bn'?'যোগ দিয়েছেন: ':'Joined: '}{new Date(member.created_at).toLocaleDateString()}</small>
                      {memberListTab==='suspended' && <small>{language==='bn'?'স্থগিতের শেষ সময়: ':'Suspension ends: '}{member.suspended_until?new Date(member.suspended_until).toLocaleString():'—'}</small>}
                      {memberListTab==='banned' && <small>{language==='bn'?'নিষেধাজ্ঞার কারণ: ':'Ban reason: '}{member.ban_reason||'—'}</small>}
                    </div>
                    <div className="member-row-menu-wrap">
                      <button type="button" className="member-more-button" aria-label={language==='bn'?'সদস্যের বিকল্প':'Member options'} aria-expanded={openMemberMenu===member.id} disabled={adminBusy} onClick={()=>setOpenMemberMenu(openMemberMenu===member.id?null:member.id)}><span aria-hidden="true">⋮</span></button>
                      {openMemberMenu===member.id && <div className="member-action-menu">
                        <button type="button" onClick={()=>{setOpenMemberMenu(null);window.location.href='/u/'+encodeURIComponent(member.username);}}>{language==='bn'?'প্রোফাইল দেখুন':'View profile'}</button>
                        {user.role==='admin' && member.role!=='admin' && <>
                          {member.role==='member' && <><button type="button" onClick={()=>changeMemberRole(member.id,'moderator')}>{language==='bn'?'মডারেটর করুন':'Make moderator'}</button><button type="button" onClick={()=>changeMemberRole(member.id,'admin')}>{language==='bn'?'অ্যাডমিন করুন':'Make admin'}</button></>}
                          {member.role==='moderator' && <button type="button" onClick={()=>changeMemberRole(member.id,'member')}>{language==='bn'?'মডারেটর পদ সরান':'Remove moderator role'}</button>}
                          {member.account_status==='suspended' || member.account_status==='banned' ? <button type="button" onClick={()=>{setOpenMemberMenu(null);manageMember(member.id,'restore');}}>{language==='bn'?'অ্যাক্সেস ফিরিয়ে দিন':'Restore access'}</button> : <>
                            <button type="button" onClick={()=>{setOpenMemberMenu(null);manageMember(member.id,'suspend');}}>{language==='bn'?'সাময়িক স্থগিত করুন':'Suspend member'}</button>
                            <button type="button" className="danger" onClick={()=>{setOpenMemberMenu(null);manageMember(member.id,'ban');}}>{language==='bn'?'নিষিদ্ধ করুন':'Ban member'}</button>
                          </>}
                        </>}
                      </div>}
                    </div>
                  </div>) : <p className="admin-muted">{language==='bn'?'এই ফিল্টারে কোনো সদস্য পাওয়া যায়নি।':'No members match these filters.'}</p>}
                     </>;
                   })()}
                </div>
              )}
              {adminTab === 'reports' && (
                <div className="admin-panel">
                  <div className="pending-post-heading"><div><h3>{language==='bn'?'অমীমাংসিত রিপোর্ট':'Unresolved Reports'}</h3><small>{reportRows.length} {language==='bn'?'টি অপেক্ষমাণ রিপোর্ট':'pending reports'}</small></div><button type="button" className="pending-refresh-button" disabled={adminBusy} onClick={async()=>{setAdminBusy(true);setAdminError('');try{const response=await fetch('/api/admin/reports',{credentials:'include'});const data=await response.json();if(!response.ok)throw new Error(data.error||'Could not refresh reports.');setReportRows(data.reports||[]);}catch(err){setAdminError(err instanceof Error?err.message:'Could not refresh reports.');}finally{setAdminBusy(false);}}}>{language==='bn'?'রিফ্রেশ':'Refresh'}</button></div>
                  <div className="report-tools">
                    <input type="search" value={reportQuery} onChange={event=>setReportQuery(event.target.value)} placeholder={language==='bn'?'রিপোর্টার, লেখক, কারণ বা কনটেন্ট খুঁজুন…':'Search reporter, author, reason or content…'} aria-label={language==='bn'?'রিপোর্ট খুঁজুন':'Search reports'}/>
                    <select value={reportTargetFilter} onChange={event=>setReportTargetFilter(event.target.value as 'all'|'post'|'comment')} aria-label={language==='bn'?'কনটেন্টের ধরন':'Filter content type'}>
                      <option value="all">{language==='bn'?'সব ধরনের কনটেন্ট':'All content types'}</option><option value="post">{language==='bn'?'পোস্ট':'Posts'}</option><option value="comment">{language==='bn'?'মন্তব্য':'Comments'}</option>
                    </select>
                    <select value={reportSort} onChange={event=>setReportSort(event.target.value as 'newest'|'oldest')} aria-label={language==='bn'?'সময় অনুযায়ী সাজান':'Sort by date'}>
                      <option value="oldest">{language==='bn'?'পুরোনো আগে':'Oldest first'}</option><option value="newest">{language==='bn'?'নতুন আগে':'Newest first'}</option>
                    </select>
                  </div>
                  {(() => {
                    const query=reportQuery.trim().toLocaleLowerCase();
                    const visible=[...reportRows].filter(report=>{
                      const searchable=[report.reporter_name,report.target_author||'',report.target_body||'',report.reason,report.details||'',report.target_type,String(report.target_id),String(report.id)].join(' ').toLocaleLowerCase();
                      return (!query||searchable.includes(query))&&(reportTargetFilter==='all'||report.target_type===reportTargetFilter);
                    }).sort((a,b)=>reportSort==='newest'?new Date(b.created_at).getTime()-new Date(a.created_at).getTime():new Date(a.created_at).getTime()-new Date(b.created_at).getTime());
                    return <><p className="activity-result-count">{language==='bn'?'দেখানো হচ্ছে ':'Showing '}{visible.length}{language==='bn'?' / ':' of '}{reportRows.length}</p>
                      {visible.length?visible.map(report=><div className="pending-post-row report-row" key={report.id}>
                        <div className="report-row-heading"><strong>{report.target_type==='post'?(language==='bn'?'পোস্ট':'Post'):(language==='bn'?'মন্তব্য':'Comment')} · {report.target_author|| (language==='bn'?'অজানা লেখক':'Unknown author')}</strong><small>#{report.id} · {new Date(report.created_at).toLocaleString(language==='bn'?'bn-BD':'en-GB')}</small></div>
                        <p>{report.target_body|| (language==='bn'?'কনটেন্ট পাওয়া যায়নি':'Content unavailable')}</p>
                        <div className="report-meta"><span>{language==='bn'?'রিপোর্ট করেছেন: ':'Reported by: '}<strong>{report.reporter_name}</strong></span><span>{language==='bn'?'কারণ: ':'Reason: '}<strong>{report.reason.replaceAll('_',' ')}</strong></span></div>
                        {report.details&&<div className="report-details"><strong>{language==='bn'?'বিস্তারিত':'Details'}:</strong> {report.details}</div>}
                        <div className="request-actions"><button disabled={adminBusy} onClick={()=>decideReport(report.id,'keep')}>{language==='bn'?'কনটেন্ট রাখুন':'Keep content'}</button><button className="reject-button" disabled={adminBusy} onClick={()=>decideReport(report.id,'remove')}>{language==='bn'?'কনটেন্ট সরান':'Remove content'}</button></div>
                      </div>):<p className="admin-muted">{language==='bn'?'এই ফিল্টারে কোনো রিপোর্ট পাওয়া যায়নি।':'No reports match these filters.'}</p>}
                    </>;
                  })()}
                </div>
              )}
              {adminTab === 'activity' && (
                <div className="admin-panel">
                  <div className="pending-post-heading"><div><h3>{language==='bn'?'অ্যাক্টিভিটি লগ':'Activity Log'}</h3><small>{activityRows.length} {language==='bn'?'টি সাম্প্রতিক কার্যক্রম':'recent entries (up to 100)'}</small></div><button type="button" className="pending-refresh-button" disabled={adminBusy} onClick={async()=>{setAdminBusy(true);setAdminError('');try{const response=await fetch('/api/admin/activity',{credentials:'include'});const data=await response.json();if(!response.ok)throw new Error(data.error||'Could not refresh activity.');setActivityRows(data.activity||[]);}catch(err){setAdminError(err instanceof Error?err.message:'Could not refresh activity.');}finally{setAdminBusy(false);}}}>{language==='bn'?'রিফ্রেশ':'Refresh'}</button></div>
                  <div className="activity-log-tools">
                    <input type="search" value={activityQuery} onChange={event=>setActivityQuery(event.target.value)} placeholder={language==='bn'?'অ্যাডমিন, কার্যক্রম বা টার্গেট খুঁজুন…':'Search admin, action or target…'} aria-label={language==='bn'?'অ্যাক্টিভিটি খুঁজুন':'Search activity'}/>
                    <select value={activityTargetFilter} onChange={event=>setActivityTargetFilter(event.target.value as 'all'|'post'|'user'|'comment'|'group_rule')} aria-label={language==='bn'?'টার্গেটের ধরন':'Filter target type'}>
                      <option value="all">{language==='bn'?'সব ধরনের কার্যক্রম':'All target types'}</option><option value="post">{language==='bn'?'পোস্ট':'Posts'}</option><option value="comment">{language==='bn'?'মন্তব্য':'Comments'}</option><option value="user">{language==='bn'?'সদস্য':'Members'}</option><option value="group_rule">{language==='bn'?'গ্রুপের নিয়ম':'Group rules'}</option>
                    </select>
                    <select value={activitySort} onChange={event=>setActivitySort(event.target.value as 'newest'|'oldest')} aria-label={language==='bn'?'সময় অনুযায়ী সাজান':'Sort by date'}>
                      <option value="newest">{language==='bn'?'নতুন আগে':'Newest first'}</option><option value="oldest">{language==='bn'?'পুরোনো আগে':'Oldest first'}</option>
                    </select>
                  </div>
                  {(() => {
                    const query=activityQuery.trim().toLocaleLowerCase();
                    const visible=[...activityRows].filter(item=>{
                      const searchable=[item.actor_name||'',item.action_type,item.target_type,String(item.target_id),item.details||''].join(' ').toLocaleLowerCase();
                      return (!query||searchable.includes(query))&&(activityTargetFilter==='all'||item.target_type===activityTargetFilter);
                    }).sort((a,b)=>activitySort==='newest'?new Date(b.created_at).getTime()-new Date(a.created_at).getTime():new Date(a.created_at).getTime()-new Date(b.created_at).getTime());
                    return <><p className="activity-result-count">{language==='bn'?'দেখানো হচ্ছে ':'Showing '}{visible.length}{language==='bn'?' / ':' of '}{activityRows.length}</p>
                      {visible.length?visible.map(item=><div className="activity-row" key={item.id}><strong>{item.actor_name||'System'}</strong><span>{item.action_type.replaceAll('_',' ')} · {item.target_type} #{item.target_id}</span><small>{new Date(item.created_at).toLocaleString(language==='bn'?'bn-BD':'en-GB')}</small></div>):<p className="admin-muted">{language==='bn'?'এই ফিল্টারে কোনো কার্যক্রম পাওয়া যায়নি।':'No activity matches these filters.'}</p>}
                    </>;
                  })()}
                </div>
              )}
              {adminTab === 'groupRules' && user.role==='admin' && (
                <div className="admin-panel group-rules-panel">
                  <h3>{language==='bn'?'গ্রুপের নিয়ম পরিচালনা':'Manage Group Rules'}</h3>
                  <p className="admin-muted">{language==='bn'?'এখানে যোগ করা সক্রিয় নিয়মগুলো পোস্ট মডারেশনের সময় নির্বাচন করা যাবে। নিষ্ক্রিয় নিয়ম পুরোনো রেকর্ডে থাকবে, তবে নতুন করে নির্বাচন করা যাবে না।':'Active rules appear in the post moderation dialog. Inactive rules remain in existing records but cannot be selected for new decisions.'}</p>
                  <form className="group-rule-form" onSubmit={saveGroupRule}>
                    <label className="field"><span>{language==='bn'?'নিয়মের শিরোনাম':'Rule title'}</span><input value={groupRuleTitle} onChange={event=>setGroupRuleTitle(event.target.value)} maxLength={160} required placeholder={language==='bn'?'যেমন: অপ্রাসঙ্গিক পোস্ট নিষিদ্ধ':'e.g. No unrelated posts'}/></label>
                    <label className="field"><span>{language==='bn'?'বিস্তারিত (ঐচ্ছিক)':'Description (optional)'}</span><textarea rows={3} maxLength={2000} value={groupRuleDescription} onChange={event=>setGroupRuleDescription(event.target.value)} placeholder={language==='bn'?'নিয়মটি সহজভাবে ব্যাখ্যা করুন':'Explain the rule clearly'}/></label>
                    <label className="field group-rule-order"><span>{language==='bn'?'প্রদর্শনের ক্রম':'Display order'}</span><input type="number" min="0" max="65535" step="1" value={groupRuleOrder} onChange={event=>setGroupRuleOrder(event.target.value)} required/></label>
                    <div className="request-actions"><button type="submit" disabled={adminBusy||!groupRuleTitle.trim()||!/^\d+$/.test(groupRuleOrder)}>{adminBusy?(language==='bn'?'সংরক্ষণ হচ্ছে…':'Saving…'):(editingGroupRuleId!==null?(language==='bn'?'নিয়ম আপডেট করুন':'Update rule'):(language==='bn'?'নিয়ম যোগ করুন':'Add rule'))}</button>{editingGroupRuleId!==null&&<button type="button" className="reject-button" disabled={adminBusy} onClick={resetGroupRuleForm}>{language==='bn'?'বাতিল':'Cancel edit'}</button>}</div>
                  </form>
                  <h3>{language==='bn'?'নিয়মের তালিকা':'Rules'} ({managedGroupRules.length})</h3>
                  {managedGroupRules.length?managedGroupRules.map(rule=><div className="request-row group-rule-row" key={rule.id}>
                    <div className="request-person"><strong>{rule.title}</strong>{rule.description&&<span>{rule.description}</span>}<small>{language==='bn'?'ক্রম: ':'Order: '}{rule.sort_order??0} · {rule.is_active===0?(language==='bn'?'নিষ্ক্রিয়':'Inactive'):(language==='bn'?'সক্রিয়':'Active')}</small></div>
                    <div className="request-actions"><button type="button" disabled={adminBusy} onClick={()=>editGroupRule(rule)}>{language==='bn'?'সম্পাদনা':'Edit'}</button><button type="button" className={rule.is_active===0?'':'reject-button'} disabled={adminBusy} onClick={()=>toggleGroupRule(rule)}>{rule.is_active===0?(language==='bn'?'সক্রিয় করুন':'Activate'):(language==='bn'?'নিষ্ক্রিয় করুন':'Deactivate')}</button></div>
                  </div>):<p className="admin-muted">{language==='bn'?'এখনো কোনো নিয়ম যোগ করা হয়নি।':'No rules have been added yet.'}</p>}
                </div>
              )}

            </div>
          ) : mode === 'account' && user ? (
            <div className="auth-result">
              <span className="result-icon"><CheckCircle2 size={24} /></span>
              <h2>{language === 'bn' ? 'স্বাগতম' : 'Welcome'}, {user.displayName}</h2>
              <p>{user.email}</p>
              <div className="status-panel">
                <strong>{user.accountStatus === 'active' ? 'Membership Approved' : 'Membership Pending Approval'}</strong>
                <span>{user.accountStatus === 'active' ? 'You are a ChaksBook member.' : 'Your email is verified. You can post and comment once an admin approves your membership.'}</span>
              </div>
              {(user.role === 'admin' || user.role === 'moderator') && <button className="primary-button admin-launch" onClick={() => { setMode('dashboard'); setAdminTab('overview'); setMessage(''); }}>{language === 'bn' ? 'ড্যাশবোর্ড খুলুন' : 'Open Dashboard'}</button>}
              <button className="primary-button" onClick={logout} disabled={busy}>{language === 'bn' ? 'লগআউট' : 'Log Out'}</button>
            </div>
          ) : (
            <>
              <div className="auth-tabs">
                <button className={mode === 'login' ? 'active' : ''} onClick={() => { setMode('login'); setError(''); setMessage(''); }}>{language === 'bn' ? 'লগইন' : 'Log In'}</button>
                <button className={mode === 'register' ? 'active' : ''} onClick={() => { setMode('register'); setError(''); setMessage(''); }}>{language === 'bn' ? 'নতুন অ্যাকাউন্ট' : 'Create Account'}</button>
              </div>
              <h2>{mode === 'register' ? 'Join ChaksBook' : 'Log in to your account'}</h2>
              <p className="form-subtitle">{mode === 'register' ? 'Create an account and verify your email address.' : 'Welcome back to the Chakosh community.'}</p>
              {mode === 'login' && <div className="auth-extra-links"><button type="button" className="login-link" onClick={()=>{setMode('forgot');setError('');setMessage('');}}>Forgot password?</button><button type="button" className="login-link" onClick={()=>{setMode('resend');setError('');setMessage('');}}>Resend verification email</button></div>}
              <form onSubmit={submit}>
                {mode === 'register' && (
                  <label className="field">
                    <span>{language === 'bn' ? 'আপনার নাম' : 'Your Name'}</span>
                    <div className="input-wrap"><UserRound size={18} /><input value={name} onChange={e => setName(e.target.value)} placeholder={language === 'bn' ? 'নাম লিখুন' : 'Enter your name'} minLength={2} maxLength={80} required autoComplete="name" /></div>
                  </label>
                )}
                <label className="field">
                  <span>{language === 'bn' ? 'ইমেইল ঠিকানা' : 'Email Address'}</span>
                  <div className="input-wrap"><Mail size={18} /><input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="name@example.com" required autoComplete="email" /></div>
                </label>
                <label className="field">
                  <span>{language === 'bn' ? 'পাসওয়ার্ড' : 'Password'}</span>
                  <div className="input-wrap"><LockKeyhole size={18} /><input type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder={mode === 'register' ? (language === 'bn' ? 'কমপক্ষে ১০ অক্ষর' : 'At least 10 characters') : (language === 'bn' ? 'পাসওয়ার্ড লিখুন' : 'Enter your password')} minLength={mode === 'register' ? 10 : 1} required autoComplete={mode === 'register' ? 'new-password' : 'current-password'} /></div>
                </label>
                {error && <p className="error-message" role="alert">{error}</p>}
                {message && <p className="success-message" role="status">{message}</p>}
                <button className="primary-button" type="submit" disabled={busy}>{busy ? (language === 'bn' ? 'অপেক্ষা করুন…' : 'Please wait…') : mode === 'register' ? 'Create Account' : 'Log In'}</button>
              </form>
              {mode === 'register' && <button type="button" className="login-link" onClick={()=>{setMode('resend');setError('');setMessage('');}}>{language === 'bn' ? 'যাচাইকরণ ইমেইল পাননি? আবার পাঠান' : 'Didn’t receive the verification email? Resend it'}</button>}
              <p className="form-footnote">{language === 'bn' ? 'ইমেইল যাচাই এবং অ্যাডমিনের সদস্যপদ অনুমোদন ছাড়া পোস্ট বা মন্তব্য করা যাবে না।' : 'You must verify your email and have your membership approved by an admin before you can post or comment.'}</p>
            </>
          )}
        </section>
      </section>
      <footer>{language === 'bn' ? 'চা-খোর কল্যাণ সমিতি (চাকস)' : 'Chakosh Community'} <span>·</span> ChaksBook</footer>
    </main>
  );
}
