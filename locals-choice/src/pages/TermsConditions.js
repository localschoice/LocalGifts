import React from 'react';
import '../styles/Legal.css';
import { useCmsPage } from '../hooks/useCms';

const TermsConditions = ({ onNavigate }) => {
  const t = useCmsPage('terms');

  const sections = [
    {
      title: t('s1.title', 'Your account'),
      body: [
        t('s1.p1', 'You need an account to buy a Membership Pass or redeem Choices. You are responsible for keeping your login details secure and for all activity under your account.'),
      ],
    },
    {
      title: t('s2.title', 'Membership Passes'),
      body: [
        t('s2.p1', 'A Membership Pass unlocks Choices at selected local businesses. Your pass is issued once payment is confirmed, and its validity period starts with your first valid scan, not the purchase date.'),
        t('s2.p2', 'No pass is activated until payment succeeds. If a payment fails, you can retry with iDEAL or credit card from the payment screen.'),
      ],
    },
    {
      title: t('s3.title', 'Choices and redemption'),
      body: [
        t('s3.p1', 'A Choice is a benefit offered by a partner business — a discount, freebie or perk. Each Choice shows what you get, when it is valid and which conditions apply (for example, one redemption per visit).'),
        t('s3.p2', 'A Choice is used only once the partner business confirms your QR scan. Using "Order direct" or "Book direct" sends you to the business\'s own ordering or booking system and counts as activity, not automatically as a used Choice.'),
        t('s3.p3', 'We select the businesses on the platform, but we do not control how they operate. Availability of a Choice at any given time is at the discretion of the business offering it.'),
      ],
    },
    {
      title: t('s4.title', 'Payments and refunds'),
      body: [
        t('s4.p1', 'Payments are processed by our third-party payment provider. Refund eligibility depends on your pass type and how much of it you have used — contact support and we will help you out.'),
      ],
    },
    {
      title: t('s5.title', 'Referrals and partner codes'),
      body: [
        t('s5.p1', 'If you use a referral or partner link, the associated code is stored on your device and may entitle you or the referring party to benefits described at the time. We may adjust or withdraw referral terms for future use at any time.'),
      ],
    },
    {
      title: t('s6.title', 'For business partners'),
      body: [
        t('s6.p1', 'If you list your business on Locals Choice, you are responsible for the accuracy of your listing and the Benefits you offer, and for honouring valid Choices presented by members through your partner dashboard.'),
      ],
    },
    {
      title: t('s7.title', 'Acceptable use'),
      body: [
        t('s7.p1', 'You agree not to misuse the service — including attempting to forge or duplicate passes and QR codes, reselling passes, or using the platform for any unlawful purpose.'),
      ],
    },
    {
      title: t('s8.title', 'Liability'),
      body: [
        t('s8.p1', 'Locals Choice connects members with independent local businesses. We are not responsible for the quality of goods or services provided by those businesses. To the extent permitted by law, our liability for any claim relating to the service is limited to the amount you paid for your Membership Pass.'),
      ],
    },
    {
      title: t('s9.title', 'Changes to these terms'),
      body: [
        t('s9.p1', 'We may update these Terms & Conditions from time to time. Continued use of Locals Choice after changes take effect means you accept the updated terms.'),
      ],
    },
    {
      title: t('s10.title', 'Governing law'),
      body: [
        t('s10.p1', 'These terms are governed by the laws of the Netherlands.'),
      ],
    },
    {
      title: t('s11.title', 'Contact us'),
      body: [
        t('s11.p1', 'Questions about these Terms & Conditions? Contact us at demo@gmail.com.'),
      ],
    },
  ];

  return (
    <main className="lc-legal-page">
      <button className="lc-legal-back" onClick={() => onNavigate('home')} aria-label="Go back">
        <img src="/images/Member Benefit icons/backicon.png" alt="" aria-hidden="true" />
      </button>

      <section className="lc-legal-section">
        <h1 className="lc-legal-title">{t('title', 'Terms & Conditions')}</h1>
        <p className="lc-legal-updated">{t('updated', 'Last updated: July 2026')}</p>
        <p className="lc-legal-intro">
          {t('intro', 'These Terms & Conditions govern your use of Locals Choice, including buying a Membership Pass and redeeming Choices at partner businesses. By using the service, you agree to these terms.')}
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

export default TermsConditions;
