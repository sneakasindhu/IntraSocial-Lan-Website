const nodemailer = require('nodemailer');

function getTransport() {
  if (!process.env.SMTP_HOST) return null;
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true',
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } : undefined,
  });
}

async function sendPasswordReset(email, token, frontendUrl) {
  const transport = getTransport();
  const resetUrl = `${frontendUrl || process.env.FRONTEND_URL || 'http://localhost:5173'}/reset-password?token=${encodeURIComponent(token)}`;
  if (!transport) return { delivered: false, resetUrl };
  await transport.sendMail({
    from: process.env.SMTP_FROM || 'IntraSocial <no-reply@intrasocial.local>',
    to: email,
    subject: 'Reset your IntraSocial password',
    text: `Use this link within 30 minutes to reset your password: ${resetUrl}`,
  });
  return { delivered: true };
}

module.exports = { sendPasswordReset };