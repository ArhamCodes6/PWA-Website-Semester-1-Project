const fs = require('fs');
const path = require('path');
const webpush = require('web-push');

const VAPID_STORE_PATH = path.join(__dirname, '..', '..', '.vapid-keys.json');
let vapidConfig = null;

function initVapid() {
  if (vapidConfig) return vapidConfig;

  let publicKey = (process.env.VAPID_PUBLIC_KEY || '').trim();
  let privateKey = (process.env.VAPID_PRIVATE_KEY || '').trim();
  const subject = (process.env.VAPID_SUBJECT || 'mailto:alerts@pricetrail.app').trim();

  if (!publicKey || !privateKey) {
    if (fs.existsSync(VAPID_STORE_PATH)) {
      try {
        const saved = JSON.parse(fs.readFileSync(VAPID_STORE_PATH, 'utf8'));
        if (saved.publicKey && saved.privateKey) {
          publicKey = saved.publicKey;
          privateKey = saved.privateKey;
        }
      } catch {
        // Regenerate if corrupt
      }
    }
  }

  if (!publicKey || !privateKey) {
    const generated = webpush.generateVAPIDKeys();
    publicKey = generated.publicKey;
    privateKey = generated.privateKey;
    try {
      fs.writeFileSync(
        VAPID_STORE_PATH,
        JSON.stringify({ publicKey, privateKey, createdAt: new Date().toISOString() }, null, 2),
        'utf8'
      );
    } catch {
      // Non-fatal in read-only environments
    }
  }

  webpush.setVapidDetails(subject, publicKey, privateKey);
  vapidConfig = { publicKey, privateKey, subject };
  return vapidConfig;
}

function getVapidPublicKey() {
  const cfg = initVapid();
  return cfg.publicKey;
}

module.exports = { initVapid, getVapidPublicKey, webpush };
