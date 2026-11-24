import React from 'react';
import '../styles/Legal.css';
import { useCmsPage } from '../hooks/useCms';

const PrivacyPolicy = ({ onNavigate }) => {
  const t = useCmsPage('privacy');

  const sections = [
    {
      title: t('s1.title', 'Information we collect'),
      body: [
        t('s1.p1', 'When you create an account, we collect your name, email address and, if you sign in with Google, the basic profile information Google shares with us. If you add a profile photo, we store that too.'),
        t('s1.p2', 'When you reach out through our contact form we collect your name, email address, phone number and the message you send us.'),
        t('s1.p3', 'When you purchase a Membership Pass, payment is processed by our payment provider using iDEAL or credit card. We do not store your full card or bank details ourselves.'),
        t('s1.p4', 'We store data related to your use of the service: your Membership Pass and its validity period, Choices you redeem or save as likes, activity history, referral and partner codes, and your approximate location when you use location-based features such as finding nearby places.'),
      ],
    },
    {
      title: t('s2.title', 'Cookies and local storage'),
      body: [
        t('s2.p1', 'We use your browser\'s local storage (not third-party tracking cookies) to remember practical things like your theme preference, your active session, your pass token, and any referral or partner code you arrived with. This data stays on your device and is sent to our servers only to keep you signed in and to apply the correct pass or referral.'),
      ],
    },
    {
      title: t('s3.title', 'How we use your information'),
      body: [
        t('s3.p1', 'We use your information to create and manage your account, process pass purchases, let you redeem Choices at partner locations, respond to your contact requests, and improve the service.'),
        t('s3.p2', 'If you sign up as a business partner, we use your information to manage your partner dashboard, the Benefits you offer, and claims made against them.'),
      ],
    },
    {
      title: t('s4.title', 'Who we share it with'),
      body: [
        t('s4.p1', 'We share data with the service providers that power Locals Choice, including our backend/database provider and our payment provider, strictly to deliver the service. We share the minimum information a partner location needs to validate a Choice — for example, that a pass is valid — not your full profile.'),
        t('s4.p2', 'We do not sell your personal data.'),
      ],
    },
    {
      title: t('s5.title', 'Data retention'),
      body: [
        t('s5.p1', 'We keep your account data for as long as your account is active. If you delete your account, we remove or anonymise your personal data, except where we are required to keep records (for example, transaction records) for legal or accounting purposes.'),
      ],
    },
    {
      title: t('s6.title', 'Your rights'),
      body: [
        t('s6.p1', 'You can access and update most of your information from your account settings. You can request a copy of your data, ask us to correct it, or delete your account at any time. Deleting your account removes your profile, passes and activity history, subject to the retention rules above.'),
      ],
    },
    {
      title: t('s7.title', "Children's privacy"),
      body: [
        t('s7.p1', 'Locals Choice is not directed at children under 16. We do not knowingly collect personal data from children.'),
      ],
    },
    {
      title: t('s8.title', 'Changes to this policy'),
      body: [
        t('s8.p1', 'We may update this Privacy Policy from time to time. If we make material changes, we will let you know through the app or by email.'),
      ],
    },
    {
      title: t('s9.title', 'Contact us'),
      body: [
        t('s9.p1', 'If you have questions about this Privacy Policy or how we handle your data, contact us at demo@gmail.com.'),
      ],
    },
  ];

  return (
    <main className="lc-legal-page">
      <button className="lc-legal-back" onClick={() => onNavigate('home')} aria-label="Go back">
        <img src="/images/Member Benefit icons/backicon.png" alt="" aria-hidden="true" />
      </button>

      <section className="lc-legal-section">
        <h1 className="lc-legal-title">{t('title', 'Privacy Policy')}</h1>
        <p className="lc-legal-updated">{t('updated', 'Last updated: July 2026')}</p>
        <p className="lc-legal-intro">
          {t('intro', 'This Privacy Policy explains what personal data Locals Choice collects, why we collect it, and how you can control it. By using Locals Choice, you agree to the practices described here.')}
        </p>

        {sections.map((s, i) => (
          <div className="lc-legal-block" key={i}>
            <h2 className="lc-legal-block-title">{s.title}</h2>
            {s.body.map((p, j) => <p key={j}>{p}</p>)}
          </div>
        ))}
      </section>
    </main>
  );
};

export default PrivacyPolicy;
