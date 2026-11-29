import nodemailer from 'nodemailer';

let transporter;

export function isEmailConfigured() {
  return Boolean(
    process.env.SMTP_HOST &&
    process.env.SMTP_PORT &&
    process.env.SMTP_USER &&
    process.env.SMTP_PASSWORD &&
    process.env.EMAIL_FROM
  );
}

function getTransporter() {
  if (!isEmailConfigured()) {
    throw new Error('SMTP environment variables are not fully configured.');
  }

  if (!transporter) {
    const port = Number(process.env.SMTP_PORT);
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: process.env.SMTP_SECURE === 'true',
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASSWORD
      },
      tls: {
        minVersion: 'TLSv1.2'
      },
      pool: true,
      maxConnections: 2,
      maxMessages: 100
    });
  }

  return transporter;
}

export async function sendEmail({ to, subject, text, html }) {
  if (!to || !subject || (!text && !html)) {
    throw new Error('Email recipient, subject and message content are required.');
  }

  return getTransporter().sendMail({
    from: process.env.EMAIL_FROM,
    to,
    subject,
    text,
    html
  });
}

export async function verifyEmailTransport() {
  return getTransporter().verify();
}
