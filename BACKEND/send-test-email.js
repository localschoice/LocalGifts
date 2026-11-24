import dotenv from 'dotenv';
dotenv.config();

import { sendLgGiftReceivedEmail } from './lib/email.js';

async function testEmail() {
  try {
    const res = await sendLgGiftReceivedEmail({
      to: 'talhasifat11@gmail.com',
      recipientName: 'Talha',
      senderName: 'Sifat',
      giftTitle: 'Dinner for Two',
      secureToken: 'test-token-1234',
      occasion: 'Birthday',
      locale: 'en',
    });
    console.log('Email sent successfully:', res);
  } catch (err) {
    console.error('Error sending email:', err);
  }
}

testEmail();
