import { Coffee, ShieldCheck, Users } from 'lucide-react';

export default function App() {
  return (
    <main className="page">
      <header className="topbar">
        <a className="brand" href="/" aria-label="ChaksBook home">
          <span className="brand-mark"><Coffee size={21} strokeWidth={2.4} /></span>
          <span>ChaksBook</span>
        </a>
        <span className="topbar-note">চা-খোর কল্যাণ সমিতি</span>
      </header>

      <section className="hero">
        <div className="eyebrow"><span className="status-dot" /> THE CHAKOSH COMMUNITY</div>
        <h1>চা-খোরদের নিজস্ব <span>ঠিকানা।</span></h1>
        <p className="intro">
          চাকস-এর নিজস্ব অনলাইন কমিউনিটি তৈরি হচ্ছে। পরিচিত মানুষ, আড্ডা আর চায়ের গল্প—
          সবকিছু এক জায়গায়।
        </p>

        <div className="feature-row">
          <div className="feature"><Users size={18} /><span>একটি কমিউনিটি</span></div>
          <div className="feature"><ShieldCheck size={18} /><span>মডারেটেড পরিবেশ</span></div>
          <div className="feature"><Coffee size={18} /><span>চায়ের আড্ডা</span></div>
        </div>

        <div className="notice">
          <span className="notice-icon"><Coffee size={19} /></span>
          <div>
            <strong>কাজ চলছে</strong>
            <p>ChaksBook-এর ভিত্তি তৈরি হচ্ছে। খুব শিগগিরই এখানে দেখা হবে।</p>
          </div>
        </div>
      </section>

      <footer>চা-খোর কল্যাণ সমিতি (চাকস) <span>·</span> ChaksBook</footer>
    </main>
  );
}