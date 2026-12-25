import fs from 'node:fs';
import path from 'node:path';
import nodemailer from 'nodemailer';

const logFile = path.resolve('mock-emails.log');
const useRealSmtp = Boolean(process.env.SMTP_HOST);

async function sendMail({ subject, text }) {
  const to = process.env.MANAGER_EMAIL || 'manager@example.com';

  if (useRealSmtp) {
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 587),
      secure: process.env.SMTP_SECURE === 'true',
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS
      }
    });
    return transporter.sendMail({
      from: process.env.SMTP_FROM || process.env.SMTP_USER,
      to,
      subject,
      text
    });
  }

  const entry = [
    '=== MOCK EMAIL ===',
    `Date: ${new Date().toISOString()}`,
    `To: ${to}`,
    `Subject: ${subject}`,
    '',
    text,
    ''
  ].join('\n');

  console.log(entry);
  fs.appendFileSync(logFile, entry + '\n', 'utf8');
  return { mock: true };
}

export { sendMail };