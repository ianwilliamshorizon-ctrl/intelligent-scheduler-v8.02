const { onRequest, onCall, HttpsError } = require("firebase-functions/v2/https");
const { onSchedule } = require("firebase-functions/v2/scheduler");
const admin = require("firebase-admin");
admin.initializeApp();
// FORCE DEPLOY TIMESTAMP: 2026-05-05-09-57
const axios = require("axios");
const logger = require("firebase-functions/logger");

let ttsClient = null;

/**
 * Helper to strip quoted email history from incoming replies.
 */
function extractLatestReply(text) {
  if (!text) return "";
  
  const delimiters = [
    /On\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec|Mon|Tue|Wed|Thu|Fri|Sat|Sun).*?wrote:/i,
    /On\s+\d{1,4}[-/]\d{1,2}[-/]\d{1,4}.*?wrote:/i,
    /^-{3,}\s*Original Message\s*-{3,}/im,
    /^_{5,}/m,
    /^From:\s*.*?\n(?:Sent|To|Date):\s*.*/m
  ];

  let latestText = text;
  for (const delimiter of delimiters) {
    const match = latestText.match(delimiter);
    if (match && match.index > 0) {
      latestText = latestText.substring(0, match.index);
    }
  }

  // Remove lines that start with >
  return latestText.split('\n').filter(line => !line.trim().startsWith('>')).join('\n').trim();
}

/**
 * Robustly matches an incoming email subject/body to an existing inquiry card.
 * Handles formats like INQ26-04499, INQ26-4499, INQ-04499, INQ 26-04499, INQ2604499, doc ID, etc.
 */
async function findInquiryBySubjectOrRef(db, subject, textBody) {
  if (!subject && !textBody) return null;

  const fullText = `${subject || ''}\n${textBody || ''}`;
  
  // 1. Regex to catch all variations of INQ / Inquiry references
  const regex = /(?:INQ|INQUIRY)[\s#:]*(\d{2})?[\s-]*(\d+)/gi;
  const candidateNums = new Set();

  let match;
  while ((match = regex.exec(fullText)) !== null) {
    const year = match[1]; // e.g. "26" or undefined
    const numStr = match[2]; // e.g. "04499" or "4499"
    const numInt = parseInt(numStr, 10);
    
    if (!isNaN(numInt)) {
      const padded5 = String(numInt).padStart(5, '0');
      const unpadded = String(numInt);
      const currentYear = new Date().getFullYear().toString().slice(-2);

      if (year) {
        candidateNums.add(`INQ${year}-${padded5}`);
        candidateNums.add(`INQ${year}-${unpadded}`);
        candidateNums.add(`INQ${year}${padded5}`);
        candidateNums.add(`INQ${year}${unpadded}`);
      } else {
        candidateNums.add(`INQ${currentYear}-${padded5}`);
        candidateNums.add(`INQ${currentYear}-${unpadded}`);
      }
      candidateNums.add(`INQ-${padded5}`);
      candidateNums.add(`INQ-${unpadded}`);
      candidateNums.add(`INQ${padded5}`);
    }
  }

  // Also check if raw INQ pattern is present e.g. INQ26-04499
  const rawMatches = fullText.match(/\bINQ[0-9A-Z_-]+\b/gi);
  if (rawMatches) {
    rawMatches.forEach(rm => candidateNums.add(rm.toUpperCase().replace(/[\[\]]/g, '')));
  }

  logger.info(`Checking inquiry candidate numbers: ${Array.from(candidateNums).join(', ')}`);

  for (const cand of candidateNums) {
    // Check inquiryNumber field
    const inqSnap = await db.collection("brooks_inquiries")
      .where("inquiryNumber", "==", cand)
      .limit(1)
      .get();
    if (!inqSnap.empty) {
      logger.info(`Successfully matched existing inquiry by inquiryNumber '${cand}' (ID: ${inqSnap.docs[0].id})`);
      return { id: inqSnap.docs[0].id, data: inqSnap.docs[0].data() };
    }

    // Check document ID directly
    const docSnap = await db.collection("brooks_inquiries").doc(cand).get();
    if (docSnap.exists) {
      logger.info(`Successfully matched existing inquiry by doc ID '${cand}'`);
      return { id: docSnap.id, data: docSnap.data() };
    }
  }

  return null;
}

/**
 * Routes tagged supplier RFQ replies ([RFQ-<PO_ID>]) directly to the Purchase Order's rfqQuotes
 * so supplier quotes are kept separate from customer enquiries.
 */
async function routeInboundRfqReply(db, { subject, textBody, fromEmail, fromName, messageId, receivedAt }) {
  const fullText = `${subject || ''}\n${textBody || ''}`;
  const rfqMatch = fullText.match(/\[?RFQ[-:\s#]+([A-Za-z0-9_-]+)\]?/i);
  if (!rfqMatch) return { handled: false };

  const poId = rfqMatch[1].trim();
  const poRef = db.collection("brooks_purchaseOrders").doc(poId);
  const poSnap = await poRef.get();
  if (!poSnap.exists) return { handled: false };

  const poData = poSnap.data() || {};
  const existingQuotes = Array.isArray(poData.rfqQuotes) ? [...poData.rfqQuotes] : [];
  const cleanFrom = (fromEmail || '').toLowerCase().trim();

  // Deduplicate by messageId
  if (messageId && existingQuotes.some(q => q.replyMessageId === messageId)) {
    return { handled: true, poId, duplicate: true };
  }

  let quoteIdx = existingQuotes.findIndex(q =>
    cleanFrom && (
      (q.supplierEmail || '').toLowerCase().trim() === cleanFrom ||
      (q.replyFromEmail || '').toLowerCase().trim() === cleanFrom
    )
  );

  const nowIso = receivedAt || new Date().toISOString();
  const snippet = String(textBody || '').trim().slice(0, 4000);

  if (quoteIdx >= 0) {
    existingQuotes[quoteIdx] = {
      ...existingQuotes[quoteIdx],
      status: existingQuotes[quoteIdx].status === 'Awarded' ? 'Awarded' : 'Quoted',
      respondedAt: nowIso,
      replyFromEmail: fromEmail || existingQuotes[quoteIdx].replyFromEmail,
      replyMessage: snippet,
      replyMessageId: messageId || existingQuotes[quoteIdx].replyMessageId,
    };
  } else {
    existingQuotes.push({
      id: crypto.randomUUID(),
      supplierId: '',
      supplierName: fromName || fromEmail || 'Supplier Reply',
      supplierEmail: fromEmail || '',
      rfqRef: `RFQ-${poId}`,
      status: 'Quoted',
      sentAt: nowIso,
      respondedAt: nowIso,
      replyFromEmail: fromEmail || '',
      replyMessage: snippet,
      replyMessageId: messageId || undefined,
    });
  }

  await poRef.update({ rfqQuotes: existingQuotes });
  logger.info(`Routed inbound RFQ reply from ${fromEmail || fromName} to PO #${poId} (separate from inquiries).`);
  return { handled: true, poId };
}

/**
 * Universal Proxy Function
 * Handles: Vehicle Details, MOT History, and Postcode Lookups
 */
exports.generatecontent = onRequest({ 
  region: "europe-west1", 
  cors: true, 
  timeoutSeconds: 60 
}, async (req, res) => {
  try {
    // 1. Get all query parameters from your frontend services
    // This includes vrm, postcode, apikey, and packagename
    const queryParams = req.query;

    if (!queryParams.packagename) {
      return res.status(400).json({ error: "Missing packagename" });
    }

    // 2. The Provider's Base URL
    const baseUrl = `https://uk.api.vehicledataglobal.com/r2/lookup`;

    logger.info(`Proxying ${queryParams.packagename} for: ${queryParams.vrm || queryParams.postcode}`);

    // 3. Forward the request to Vehicle Data Global
    const response = await axios.get(baseUrl, {
      params: queryParams,
      // Ensure we pass through headers if the provider requires them
      headers: { 'Accept': 'application/json' }
    });

    // 4. Return the REAL JSON payload back to your frontend services
    // This fixes the "Unexpected token H" because it's now sending {...}
    res.json(response.data);

  } catch (error) {
    logger.error("Proxy Error:", error.message);
    
    // Send a structured JSON error so your frontend catch blocks work
    const status = error.response?.status || 500;
    const errorData = error.response?.data || { error: "Provider unreachable", message: error.message };
    
    res.status(status).json(errorData);
  }
});

// Pinned version 001 for guaranteed resolution in europe-west1
async function runGeminiAction(request) {
  const geminiApiKey = process.env.GEMINI_API_KEY;

  if (!geminiApiKey) {
    logger.error("GEMINI_API_KEY environment variable is not set.");
    throw new HttpsError("internal", "AI service is not configured.");
  }

  let prompt = request.data?.prompt;
  if (!prompt) {
    throw new HttpsError("invalid-argument", 'The function must be called with a "prompt" argument.');
  }

  // If the prompt is an object (e.g. a list of items), stringify it so Gemini can read it
  if (typeof prompt !== 'string') {
    prompt = JSON.stringify(prompt, null, 2);
  }

  try {
    const { GoogleGenerativeAI } = require("@google/generative-ai");
    const genAI = new GoogleGenerativeAI(geminiApiKey);
    const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });
    const result = await model.generateContent(prompt);
    const text = result.response.text();
    return { text };
  } catch (error) {
    logger.error("Gemini API Error Detail:", {
      message: error.message,
      status: error.status,
      stack: error.stack
    });
    throw new HttpsError("internal", `Error generating content from AI: ${error.message}`);
  }
}

// Clear call names to ensure no conflicts on Cloud Run
exports.geminiGenerateContent = onCall({ region: "europe-west1", secrets: ["GEMINI_API_KEY"] }, runGeminiAction);

// Google Cloud Text-to-Speech function
exports.synthesizeSpeech = onCall({ region: "europe-west1" }, async (request) => {
    const text = request.data?.text;
    const voiceName = request.data?.voiceName || 'en-GB-Neural2-A';
    const languageCode = request.data?.languageCode || 'en-GB';

    if (!text) {
        throw new HttpsError("invalid-argument", 'The function must be called with a "text" argument.');
    }

    try {
        if (!ttsClient) {
            const textToSpeech = require('@google-cloud/text-to-speech');
            ttsClient = new textToSpeech.TextToSpeechClient();
        }

        const req = {
            input: { text: text },
            voice: { languageCode: languageCode, name: voiceName },
            audioConfig: { audioEncoding: 'MP3' },
        };

        const [response] = await ttsClient.synthesizeSpeech(req);
        
        if (!response.audioContent) {
             throw new HttpsError('internal', 'Failed to generate audio content');
        }

        return { 
            audioContent: Buffer.from(response.audioContent).toString('base64') 
        };
    } catch (error) {
        logger.error("Cloud TTS Error:", error.message);
        throw new HttpsError('internal', `Error generating speech: ${error.message}`);
    }
});

let speechClient = null;

// Google Cloud Speech-to-Text function
exports.transcribeSpeech = onCall({ region: "europe-west1" }, async (request) => {
    const audioContent = request.data?.audioContent;

    if (!audioContent) {
        throw new HttpsError("invalid-argument", 'The function must be called with an "audioContent" argument.');
    }

    try {
        if (!speechClient) {
            const speech = require('@google-cloud/speech');
            speechClient = new speech.SpeechClient();
        }

        const audio = {
            content: audioContent,
        };

        const config = {
            encoding: 'WEBM_OPUS',
            sampleRateHertz: 48000, // Typically 48000 for modern browsers
            languageCode: 'en-GB',
            alternativeLanguageCodes: ['en-US'],
            enableAutomaticPunctuation: true,
        };

        const [response] = await speechClient.recognize({ config, audio });
        
        const transcription = response.results
            .map(result => result.alternatives[0].transcript)
            .join('\n');

        return { text: transcription };
    } catch (error) {
        logger.error("Cloud STT Error:", error.message);
        throw new HttpsError('internal', `Error transcribing speech: ${error.message}`);
    }
});

/**
 * AUTOMATED SYSTEM BACKUP (SERVER-SIDE)
 * Runs at 02:00 and 14:00 daily
 */
exports.performScheduledBackup = onSchedule({
    schedule: "0 2,14 * * *",
    timeZone: "Europe/London",
    region: "europe-west1",
    memory: "1GiB",
    timeoutSeconds: 300
}, async (event) => {
    logger.info("Starting Scheduled System Backup...");
    
    const collections = [
        'brooks_jobs', 'brooks_vehicles', 'brooks_customers', 'brooks_estimates', 
        'brooks_invoices', 'brooks_purchaseOrders', 'brooks_purchases', 'brooks_parts', 
        'brooks_servicePackages', 'brooks_suppliers', 'brooks_engineers', 'brooks_lifts', 
        'brooks_rentalVehicles', 'brooks_rentalBookings', 'brooks_saleVehicles', 
        'brooks_saleOverheadPackages', 'brooks_prospects', 'brooks_storageBookings', 
        'brooks_storageLocations', 'brooks_batteryChargers', 'brooks_nominalCodes', 
        'brooks_nominalCodeRules', 'brooks_absenceRequests', 'brooks_inquiries', 
        'brooks_reminders', 'brooks_businessEntities', 'brooks_taxRates', 'brooks_roles', 
        'brooks_inspectionDiagrams', 'brooks_inspectionTemplates', 'brooks_discountCodes', 
        'brooks_users', 'brooks_settings'
    ];

    try {
        const backupData = {
            backupSchemaVersion: '1.1',
            backupDate: new Date().toISOString(),
            source: 'Cloud Functions (Automated)',
            data: {}
        };

        // 1. Fetch all data from all collections
        for (const colName of collections) {
            const snapshot = await admin.firestore().collection(colName).get();
            backupData.data[colName] = snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id }));
            logger.info(`Backed up ${snapshot.docs.length} records from ${colName}`);
        }

        // 2. Format filename
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
        const filename = `backups/backup_auto_server_${timestamp}.json`;
        
        // 3. Upload to Storage
        const bucket = admin.storage().bucket();
        const file = bucket.file(filename);
        
        await file.save(JSON.stringify(backupData), {
            contentType: 'application/json',
            metadata: {
                metadata: {
                    source: 'AutomatedServerBackup'
                }
            }
        });

        logger.info(`Successfully completed backup: ${filename}`);
        
        // 4. Cleanup old backups based on retention policy:
        // - Keep all backups for 7 days
        // - Keep Sunday backups for 3 months (90 days)
        // - Delete everything else
        logger.info("Starting backup retention cleanup...");
        const [files] = await bucket.getFiles({ prefix: 'backups/backup_auto_' });
        const now = new Date();
        const sevenDaysAgo = new Date(now.getTime() - (7 * 24 * 60 * 60 * 1000));
        const threeMonthsAgo = new Date(now.getTime() - (90 * 24 * 60 * 60 * 1000));

        let deletedCount = 0;
        for (const f of files) {
            // Skip the file we just created
            if (f.name === filename) continue;

            // Extract date from filename: backup_auto_[server_]YYYY-MM-DD...
            // Format: backup_auto_server_2026-05-11T09-34-31-000Z.json
            const datePart = f.name.match(/\d{4}-\d{2}-\d{2}/);
            if (!datePart) continue;

            const fileDate = new Date(datePart[0]);
            const isSunday = fileDate.getDay() === 0;

            let shouldKeep = false;

            if (fileDate > sevenDaysAgo) {
                // Within 7 days - Keep all
                shouldKeep = true;
            } else if (isSunday && fileDate > threeMonthsAgo) {
                // Sunday backup within 3 months - Keep
                shouldKeep = true;
            }

            if (!shouldKeep) {
                await f.delete();
                deletedCount++;
                logger.info(`Deleted old backup: ${f.name}`);
            }
        }
        logger.info(`Cleanup complete. Deleted ${deletedCount} old backups.`);

    } catch (error) {
        logger.error("Scheduled Backup Failed:", error);
    }
});

/**
/**
 * Outbound Email sending helper
 */
async function sendEmailInternal({ to, fromName, fromEmail, subject, body, attachment, attachments }) {
  let allAttachments = [];
  if (attachment) allAttachments.push(attachment);
  if (attachments && Array.isArray(attachments)) allAttachments.push(...attachments);
  const microsoftClientId = process.env.MICROSOFT_CLIENT_ID?.trim();
  const microsoftClientSecret = process.env.MICROSOFT_CLIENT_SECRET?.trim();
  const microsoftTenantId = process.env.MICROSOFT_TENANT_ID?.trim();
  const microsoftEmailSender = process.env.MICROSOFT_EMAIL_SENDER?.trim();

  // If MS Graph API secrets are configured, use Microsoft Graph
  if (microsoftClientId && microsoftClientSecret && microsoftTenantId && microsoftEmailSender) {
    try {
      logger.info(`MS Graph API secrets found. Attempting to send email via MS Graph...`);
      
      // 1. Get access token from Entra ID
      const tokenUrl = `https://login.microsoftonline.com/${microsoftTenantId}/oauth2/v2.0/token`;
      const tokenParams = new URLSearchParams();
      tokenParams.append("client_id", microsoftClientId);
      tokenParams.append("scope", "https://graph.microsoft.com/.default");
      tokenParams.append("client_secret", microsoftClientSecret);
      tokenParams.append("grant_type", "client_credentials");

      const tokenResponse = await axios.post(tokenUrl, tokenParams.toString(), {
        headers: {
          "Content-Type": "application/x-www-form-urlencoded"
        }
      });

      const accessToken = tokenResponse.data.access_token;
      if (!accessToken) {
        throw new Error("No access token returned from Microsoft Entra ID.");
      }

      // 2. Prepare MS Graph sendMail JSON payload
      const resolvedFromEmail = fromEmail || microsoftEmailSender;
      const resolvedFromName = fromName || "Brookspeed";

      const toRecipients = to.split(/[,;]/).map(email => ({
        emailAddress: { address: email.trim() }
      })).filter(r => r.emailAddress.address);

      const mailBody = {
        message: {
          subject: subject,
          body: {
            contentType: "HTML",
            content: /<\/?[a-z][\s\S]*>/i.test(body) ? body : body.replace(/\n/g, "<br>")
          },
          toRecipients: toRecipients,
          replyTo: [
            {
              emailAddress: { address: resolvedFromEmail }
            }
          ]
        },
        saveToSentItems: "true"
      };

      if (allAttachments.length > 0) {
        mailBody.message.attachments = allAttachments.map(att => ({
          "@odata.type": "#microsoft.graph.fileAttachment",
          name: att.filename,
          contentType: att.type || "application/pdf",
          contentBytes: att.content // base64 string
        }));
      }

      const sendMailUrl = `https://graph.microsoft.com/v1.0/users/${microsoftEmailSender}/sendMail`;
      logger.info(`Sending email to ${to} using MS Graph API via ${microsoftEmailSender}`);

      await axios.post(sendMailUrl, mailBody, {
        headers: {
          "Authorization": `Bearer ${accessToken}`,
          "Content-Type": "application/json"
        }
      });

      return { success: true };
    } catch (msError) {
      logger.error("MS Graph API Mail Error:", msError.response?.data || msError.message);
      // Fallback to SMTP if configured
      const smtpUser = process.env.SMTP_USER;
      const smtpPass = process.env.SMTP_PASS;
      if (smtpUser && smtpPass) {
        logger.warn("MS Graph API failed. Attempting fallback to SMTP...");
      } else {
        throw new HttpsError("internal", `MS Graph API email failed: ${msError.message}`);
      }
    }
  }

  // Fallback / Default: SMTP implementation
  const smtpUser = process.env.SMTP_USER;
  const smtpPass = process.env.SMTP_PASS;
  if (!smtpUser || !smtpPass) {
    logger.error("SMTP_USER or SMTP_PASS secrets are not set.");
    throw new HttpsError("internal", "Mail service is not configured.");
  }

  const nodemailer = require("nodemailer");
  const transporter = nodemailer.createTransport({
    host: "smtp.office365.com",
    port: 587,
    secure: false, // true for 465, false for other ports
    auth: {
      user: smtpUser,
      pass: smtpPass
    },
    tls: {
      ciphers: "SSLv3",
      rejectUnauthorized: false
    }
  });

  const resolvedFromEmail = fromEmail || smtpUser;
  const resolvedFromName = fromName || "Brookspeed";

  const mailOptions = {
    from: `"${resolvedFromName}" <${smtpUser}>`,
    to: to,
    replyTo: resolvedFromEmail,
    subject: subject,
    text: /<\/?[a-z][\s\S]*>/i.test(body) ? body.replace(/<[^>]*>/g, "") : body,
    html: /<\/?[a-z][\s\S]*>/i.test(body) ? body : body.replace(/\n/g, "<br>")
  };

  if (allAttachments.length > 0) {
    mailOptions.attachments = allAttachments.map(att => ({
      content: att.content,
      filename: att.filename,
      encoding: "base64",
      contentType: att.type || "application/pdf"
    }));
  }

  try {
    logger.info(`Sending email to ${to} using SMTP user ${smtpUser}`);
    await transporter.sendMail(mailOptions);
    return { success: true };
  } catch (error) {
    logger.error("SMTP Mail Error:", error.message);
    throw new HttpsError("internal", `Failed to send email: ${error.message}`);
  }
}

/**
 * Outbound Email sending via Office 365 SMTP / MS Graph
 */
exports.sendEmail = onCall({ 
  region: "europe-west1", 
  secrets: ["SMTP_USER", "SMTP_PASS", "MICROSOFT_CLIENT_ID", "MICROSOFT_CLIENT_SECRET", "MICROSOFT_TENANT_ID", "MICROSOFT_EMAIL_SENDER"] 
}, async (request) => {
  const { to, fromName, fromEmail, subject, body, attachment, attachments } = request.data || {};

  if (!to || !subject || !body) {
    throw new HttpsError("invalid-argument", "Missing required email fields (to, subject, body).");
  }

  return sendEmailInternal({ to, fromName, fromEmail, subject, body, attachment, attachments });
});

/**
 * Generate a password reset link for user's auth email and send it to their backup email
 */
exports.sendBackupPasswordResetEmail = onCall({ 
  region: "europe-west1", 
  secrets: ["SMTP_USER", "SMTP_PASS", "MICROSOFT_CLIENT_ID", "MICROSOFT_CLIENT_SECRET", "MICROSOFT_TENANT_ID", "MICROSOFT_EMAIL_SENDER"] 
}, async (request) => {
  const { email, backupEmail, continueUrl } = request.data || {};

  if (!email || !backupEmail) {
    throw new HttpsError("invalid-argument", "Missing required fields (email, backupEmail).");
  }

  try {
    let userExists = true;
    try {
      await admin.auth().getUserByEmail(email);
    } catch (getErr) {
      if (getErr.code === 'auth/user-not-found') {
        userExists = false;
      } else {
        throw getErr;
      }
    }

    if (!userExists) {
      logger.info(`User ${email} does not exist in Firebase Auth. Creating account programmatically...`);
      await admin.auth().createUser({
        email: email,
        emailVerified: true
      });
      logger.info(`User ${email} created successfully in Firebase Auth.`);
    }

    logger.info(`Generating password reset link for auth account: ${email}`);
    const actionCodeSettings = {
      url: continueUrl || "https://intelligent-scheduling.web.app",
      handleCodeInApp: false
    };
    const resetLink = await admin.auth().generatePasswordResetLink(email, actionCodeSettings);

    logger.info(`Password reset link generated. Sending to backup email: ${backupEmail}`);

    const subject = "Reset your Brookspeed Password";
    const body = `Hello,

A password reset has been requested for your Brookspeed user account (${email}).

Please use the link below to set a new password:

${resetLink}

If you did not request this reset, you can safely ignore this email. Your password will remain unchanged.

Best regards,
Brookspeed Team`;

    await sendEmailInternal({
      to: backupEmail,
      fromName: "Brookspeed Admin",
      subject: subject,
      body: body
    });

    return { success: true };
  } catch (error) {
    logger.error("Error generating/sending backup password reset link:", error);
    throw new HttpsError("internal", `Failed to send backup password reset link: ${error.message}`);
  }
});

/**
 * Inbound Email Webhook (triggered by SendGrid Inbound Parse)
 * Parses incoming email, searches for matching customer/documents,
 * and creates an Inquiry Card.
 */
exports.inboundEmailWebhook = onRequest({
  region: "europe-west1",
  cors: true,
  secrets: ["GEMINI_API_KEY"]
}, async (req, res) => {
  if (req.method !== "POST") {
    return res.status(405).send("Method Not Allowed");
  }

  try {
    let fields = {};
    if (req.headers["content-type"] && req.headers["content-type"].includes("application/json")) {
      fields = req.body || {};
    } else {
      // Parse multipart form data
      const Busboy = require("busboy");
      fields = await new Promise((resolve, reject) => {
        const busboy = Busboy({ headers: req.headers });
        const parsedFields = {};
        busboy.on("field", (fieldname, val) => {
          parsedFields[fieldname] = val;
        });
        busboy.on("finish", () => resolve(parsedFields));
        busboy.on("error", (err) => reject(err));
        req.pipe(busboy);
      });
    }

    const fromField = fields.from || ""; // e.g. "John Doe <john@example.com>"
    const toField = fields.to || ""; // e.g. "trimming@brookspeed.com"
    const subject = fields.subject || "";
    const textBody = fields.text || fields.body || fields.html || "";
    const isForward = /^(fwd|fw):\s*/i.test(subject);
    const cleanTextBody = isForward ? textBody.trim() : extractLatestReply(textBody);

    logger.info(`Received inbound email from ${fromField} to ${toField}. Subject: "${subject}"`);

    // Parse email and name from "from" header
    let fromEmail = "";
    let fromName = "";
    const emailMatch = fromField.match(/<([^>]+)>/);
    if (emailMatch) {
      fromEmail = emailMatch[1].trim();
      fromName = fromField.replace(emailMatch[0], "").replace(/"/g, "").trim();
    } else {
      fromEmail = fromField.trim();
      fromName = fromField.trim();
    }

    // Parse clean recipient email
    let recipientEmail = toField;
    const recipientMatch = toField.match(/<([^>]+)>/);
    if (recipientMatch) {
      recipientEmail = recipientMatch[1].trim();
    }

    let matchedCustomerId = null;
    let matchedVehicleId = null;
    let matchedEstimateId = null;
    let entityId = null;

    const db = admin.firestore();

    // 1. Look up customer by email (case-insensitive)
    if (fromEmail) {
      const cleanFromEmail = fromEmail.toLowerCase().trim();
      let customerSnap = await db.collection("brooks_customers")
        .where("email", "==", fromEmail.trim())
        .limit(1)
        .get();
      
      if (customerSnap.empty && cleanFromEmail !== fromEmail.trim()) {
        customerSnap = await db.collection("brooks_customers")
          .where("email", "==", cleanFromEmail)
          .limit(1)
          .get();
      }

      if (!customerSnap.empty) {
        matchedCustomerId = customerSnap.docs[0].id;
        logger.info(`Matched customer ID: ${matchedCustomerId}`);
      }
    }

    // 2. Look up estimate/document reference in subject line and body
    // Matches patterns like "Estimate #1024", "Estimate 1024", "Estimate: 1024", "Quote #1024", "Est #1024"
    const refMatch = subject.match(/(?:Estimate|Invoice|Purchase\s*Order|Job|Quote|Quotation|Est\.?)\s*[:#-]?\s*([a-zA-Z0-9_-]+)/i)
      || textBody.match(/(?:Estimate|Invoice|Purchase\s*Order|Job|Quote|Quotation|Est\.?)\s*[:#-]?\s*([a-zA-Z0-9_-]+)/i);
    if (refMatch) {
      const refId = refMatch[1].trim();
      logger.info(`Found reference ID in subject or body: ${refId}`);

      // Try searching for estimate number or ID
      const estimateSnap = await db.collection("brooks_estimates")
        .where("estimateNumber", "==", refId)
        .limit(1)
        .get();

      if (!estimateSnap.empty) {
        const estDoc = estimateSnap.docs[0];
        matchedEstimateId = estDoc.id;
        matchedCustomerId = matchedCustomerId || estDoc.data().customerId;
        matchedVehicleId = estDoc.data().vehicleId;
        entityId = entityId || estDoc.data().entityId;
        logger.info(`Matched explicit estimate ID: ${matchedEstimateId}`);
      } else {
        // Try exact document ID match for estimate
        const estDocById = await db.collection("brooks_estimates").doc(refId).get();
        if (estDocById.exists) {
          matchedEstimateId = estDocById.id;
          matchedCustomerId = matchedCustomerId || estDocById.data().customerId;
          matchedVehicleId = estDocById.data().vehicleId;
          entityId = entityId || estDocById.data().entityId;
          logger.info(`Matched explicit estimate ID by document ID: ${matchedEstimateId}`);
        }
      }
    }

    let matchedInquiryId = null;
    let existingInquiryData = null;

    // 2.4 Route tagged [RFQ-<PO_ID>] supplier replies directly to the PO (split out from enquiries)
    const rfqRouteResult = await routeInboundRfqReply(db, {
      subject,
      textBody,
      fromEmail,
      fromName,
      messageId: fields.MessageID || fields.messageId || null,
      receivedAt: new Date().toISOString(),
    });
    if (rfqRouteResult.handled) {
      return res.status(200).json({ success: true, poId: rfqRouteResult.poId, rfqHandled: true });
    }

    // 2.5 Look up inquiry number in subject line or body (INQ-XXXX or INQYY-XXXXX, unpadded, doc ID)
    const inqMatchResult = await findInquiryBySubjectOrRef(db, subject, textBody);
    if (inqMatchResult) {
      matchedInquiryId = inqMatchResult.id;
      existingInquiryData = inqMatchResult.data;
      logger.info(`Matched existing inquiry ID: ${matchedInquiryId}`);
    }

    if (matchedInquiryId) {
      // Inbound emails/inquiries received via webhook/sync are customer replies/inquiries, not staff outbound replies
      const isOutbound = false;

      // Update existing inquiry
      const newLog = {
        id: crypto.randomUUID(),
        timestamp: new Date().toISOString(),
        userId: 'system',
        actionType: isOutbound ? 'Email Sent' : 'Customer Reply',
        notes: isOutbound
          ? `[Webhook] Outbound email sent to customer.\nSubject: "${subject}"\nBody snippet: ${cleanTextBody.substring(0, 200)}...`
          : `[Webhook] Received reply from ${fromName || fromEmail}.\nSubject: "${subject}"\nBody snippet: ${cleanTextBody.substring(0, 200)}...`
      };

      const existingLogs = existingInquiryData.logs || [];
      existingLogs.push(newLog);

      const updateData = {
        logs: existingLogs,
        hasNewReply: !isOutbound,
        status: isOutbound ? 'Quoted or Responded' : 'Our Action',
        actionStatus: isOutbound ? 'Email Sent' : 'Email Responded',
        followUpDate: null
      };
      if (entityId) {
        updateData.entityId = entityId;
      }

      await db.collection("brooks_inquiries").doc(matchedInquiryId).update(updateData);
      
      logger.info(`Updated existing Inquiry Card: ${matchedInquiryId} with new reply (isOutbound: ${isOutbound})`);
      return res.status(200).json({ success: true, inquiryId: matchedInquiryId, threaded: true });
    }

    let classificationReason = "";
    let isQuoteRequest = false;
    let isEscalated = false;

    let cPhone = "";
    let cReg = "";

    const geminiApiKey = process.env.GEMINI_API_KEY;
    if (geminiApiKey) {
      try {
        const { GoogleGenerativeAI } = require("@google/generative-ai");
        const genAI = new GoogleGenerativeAI(geminiApiKey);
        const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });

        const prompt = `
Analyze the following email subject and body received by a vehicle service center.
Determine:
1. Is this email a new request, inquiry, or question regarding an estimate, quotation, pricing, or booking/scheduling a service? (true/false)
2. Does this email contain a complaint, billing dispute, or urgent escalation/update? (true/false)
3. Which business entity does this email best match? Use one of the following exact entity IDs:
   - 'ent_porsche' (for Porsche vehicles, Porsche performance tuning, or Porsche servicing)
   - 'ent_audi' (for Audi, VW, Volkswagen, Seat, Skoda, or general German cars servicing/repair)
   - 'ent_trimming' (for car upholstery, leather repair, hood/soft top replacement, interior re-trim, coachbuilding)
   - 'ent_sales' (for buying or selling cars, vehicle sales inquiries, car showroom)
   - 'ent_storage' (for secure vehicle storage, car storage)
   - 'ent_rentals' (for renting cars, hire cars, courtesy cars)
   If it's none of the above or ambiguous, return null.

Format your response as a valid JSON object with the following fields:
{
  "isEstimateOrQuoteRequest": boolean,
  "isEscalated": boolean,
  "matchedEntityId": string | null,
  "customerName": string | null,
  "customerPhone": string | null,
  "vehicleRegistration": string | null,
  "summary": "Concise 1-2 sentence summary of the customer's request",
  "reasoning": "brief description of why this classification was made"
}

Email Subject: "${subject.replace(/"/g, '\\"')}"
Email Body:
${textBody}
`;

        const result = await model.generateContent(prompt);
        const responseText = result.response.text();
        
        // Strip markdown code block wrappers if any
        const cleanJsonText = responseText.replace(/```json/g, "").replace(/```/g, "").trim();
        const classification = JSON.parse(cleanJsonText);

        if (classification.matchedEntityId) {
          entityId = classification.matchedEntityId;
        }
        classificationReason = classification.reasoning || "";
        isQuoteRequest = !!classification.isEstimateOrQuoteRequest;
        isEscalated = !!classification.isEscalated;
        
        // Extract new fields if present
        if (classification.customerName) fromName = classification.customerName;
        const newSummary = classification.summary || "";
        cPhone = classification.customerPhone || "";
        cReg = classification.vehicleRegistration || "";
        
        if (newSummary) {
          classificationReason = `Summary: ${newSummary}\nPhone: ${cPhone || 'N/A'}, Vehicle Reg: ${cReg || 'N/A'}\nReasoning: ${classificationReason}`;
        }
        
        logger.info(`Gemini classified email: Entity=${entityId}, QuoteRequest=${isQuoteRequest}, Escalated=${isEscalated}`);
      } catch (geminiError) {
        logger.error("Error using Gemini for email classification:", geminiError.message);
      }
    }

    // Fallback to estimate's entity if matched
    if (!entityId && matchedEstimateId) {
      try {
        const estDoc = await db.collection("brooks_estimates").doc(matchedEstimateId).get();
        if (estDoc.exists) {
          entityId = estDoc.data().entityId;
          logger.info(`Fallback: Matched entity ID from estimate: ${entityId}`);
        }
      } catch (err) {
        logger.error("Error fetching fallback estimate entity:", err.message);
      }
    }

    // Default to Porsche if completely unmatched
    entityId = entityId || "ent_porsche";

    let status = "New Requests";
    if (isEscalated) {
      status = "Escalated/Urgent";
    } else if (matchedEstimateId) {
      status = "Our Action";
    } else if (isQuoteRequest) {
      status = "Immediate Quote";
    }

    // Generate inquiryNumber
    const yearSuffix = new Date().getFullYear().toString().slice(-2);
    const prefix = `INQ${yearSuffix}-`;
    let nextNum = 1;
    try {
      const highestInqSnap = await db.collection("brooks_inquiries")
        .where("inquiryNumber", ">=", prefix)
        .where("inquiryNumber", "<", prefix + "\uf8ff")
        .orderBy("inquiryNumber", "desc")
        .limit(1)
        .get();

      if (!highestInqSnap.empty) {
        const highestId = highestInqSnap.docs[0].data().inquiryNumber;
        const parts = highestId.split('-');
        if (parts.length === 2) {
           const numPart = parseInt(parts[1], 10);
           if (!isNaN(numPart)) nextNum = numPart + 1;
        }
      }
    } catch (err) {
      logger.error("Error generating inquiry number", err);
    }
    const generatedInquiryNumber = `${prefix}${String(nextNum).padStart(5, '0')}`;

    // 3. Create Inquiry Card
    const newInquiry = {
      createdAt: new Date().toISOString(),
      inquiryNumber: generatedInquiryNumber,
      subject: subject || null,
      fromName: fromName || fromEmail || "Unknown Sender",
      fromContact: fromEmail || "No Email",
      fromEmail: fromEmail || null,
      vehicleRegistration: cReg || null,
      message: textBody.trim() || "Received email with empty text body.",
      takenByUserId: "system",
      status: status,
      actionStatus: matchedEstimateId ? "Email Responded" : "New Mail",
      hasNewReply: matchedEstimateId ? true : false,
      linkedCustomerId: matchedCustomerId,
      linkedVehicleId: matchedVehicleId,
      linkedEstimateId: matchedEstimateId,
      entityId: entityId,
      actionNotes: `[System]: Created automatically from email reply sent to ${recipientEmail}.\nSubject: "${subject}"${classificationReason ? `\nAI Classification: ${classificationReason}` : ''}`
    };

    const docRef = await db.collection("brooks_inquiries").add(newInquiry);
    logger.info(`Successfully created Inquiry Card: ${docRef.id}`);

    res.status(200).json({ success: true, inquiryId: docRef.id });
  } catch (error) {
    logger.error("Inbound Webhook Parsing Error:", error);
    res.status(500).send(`Internal Webhook Error: ${error.message}`);
  }
});

/**
 * Scheduled function to sync inbound emails from Microsoft 365 Graph API
 * Runs every 5 minutes.
 */
async function performEmailSync(microsoftClientId, microsoftClientSecret, microsoftTenantId, microsoftEmailSender, geminiApiKey) {
  logger.info("Starting syncInboundEmails core processing...");
  
  // 1. Get access token from Entra ID
  const tokenUrl = `https://login.microsoftonline.com/${microsoftTenantId}/oauth2/v2.0/token`;
  const tokenParams = new URLSearchParams();
  tokenParams.append("client_id", microsoftClientId);
  tokenParams.append("scope", "https://graph.microsoft.com/.default");
  tokenParams.append("client_secret", microsoftClientSecret);
  tokenParams.append("grant_type", "client_credentials");

  const tokenResponse = await axios.post(tokenUrl, tokenParams.toString(), {
    headers: {
      "Content-Type": "application/x-www-form-urlencoded"
    }
  });

  const accessToken = tokenResponse.data.access_token;
  if (!accessToken) {
    throw new Error("No access token returned from Microsoft Entra ID.");
  }

  // 2. Fetch recent messages from the INBOX to prevent syncing sent items
  const messagesUrl = `https://graph.microsoft.com/v1.0/users/${microsoftEmailSender}/mailFolders/inbox/messages?$orderby=receivedDateTime desc&$select=id,internetMessageId,from,toRecipients,subject,body,uniqueBody,receivedDateTime,hasAttachments&$top=200`;
  const response = await axios.get(messagesUrl, {
    headers: {
      "Authorization": `Bearer ${accessToken}`,
      "Accept": "application/json"
    }
  });

  const messages = response.data.value || [];
  logger.info(`Found ${messages.length} unread messages in mailbox ${microsoftEmailSender}`);

  const db = admin.firestore();
  let processedCount = 0;
  
  let syncNextNum = null;
  const yearSuffix = new Date().getFullYear().toString().slice(-2);
  const prefix = `INQ${yearSuffix}-`;

  if (messages.length > 0) {
    for (const message of messages) {
      try {
        const messageId = message.id;
      const internetMessageId = message.internetMessageId || messageId;
      
      // Check if duplicate inquiry exists for this internetMessageId
      const existingInquirySnap = await db.collection("brooks_inquiries")
        .where("internetMessageId", "==", internetMessageId)
        .limit(1)
        .get();

      if (!existingInquirySnap.empty) {
        logger.info(`Inquiry for internetMessageId ${internetMessageId} already exists. Skipping without altering mailbox read state.`);
        continue;
      }

      // Legacy fallback for old emails that might not have internetMessageId saved
      const legacyInquirySnap = await db.collection("brooks_inquiries")
        .where("microsoftMessageId", "==", messageId)
        .limit(1)
        .get();

      if (!legacyInquirySnap.empty) {
        logger.info(`Inquiry for message ID ${messageId} already exists. Skipping without altering mailbox read state.`);
        continue;
      }

      // Process message
      const fromField = message.from?.emailAddress || {};
      const fromEmail = fromField.address || "";
      const fromName = fromField.name || "";
      const subject = message.subject || "";
      
      // Prefer full body (message.body) to ensure that the entire thread and any forwarded email details
      // are preserved and visible in the message panel and can be scanned by the AI model.
      const rawBody = message.body?.content || message.uniqueBody?.content || "";
      const bodyType = message.body?.contentType || message.uniqueBody?.contentType || "html";
      
      // Strip HTML if necessary, or pass to AI as-is. Clean text is better for UI and AI.
      let textBody = rawBody || message.uniqueBody?.content;
      let mediaItems = [];

      // Extract inline base64 images from HTML body before stripping HTML tags
      if (bodyType === "html") {
        const crypto = require("crypto");
        const imgRegex = /<img[^>]+src=["']data:(image\/([a-zA-Z0-9]+));base64,([^"']+)["'][^>]*>/gi;
        let match;
        let imgIndex = 1;
        
        while ((match = imgRegex.exec(rawBody)) !== null) {
          const contentType = match[1]; // e.g. "image/png"
          const extension = match[2]; // e.g. "png"
          const base64Data = match[3]; // the base64 string
          
          const mediaItemId = crypto.randomUUID();
          const fileName = `embedded_image_${imgIndex}.${extension}`;
          
          try {
            logger.info(`Extracting inline base64 image and saving to storage as ${fileName}...`);
            const bucket = admin.storage().bucket();
            const fileRef = bucket.file(`vehicle-media/${mediaItemId}`);
            const buffer = Buffer.from(base64Data, "base64");
            await fileRef.save(buffer, {
              contentType: contentType || "application/octet-stream",
              metadata: {
                metadata: {
                  name: fileName,
                  uploadedFrom: "inbound-email-inline"
                }
              }
            });

            mediaItems.push({
              id: mediaItemId,
              type: "Photo",
              name: fileName,
              uploadedAt: new Date().toISOString()
            });

            // Replace the image tag in textBody with a text placeholder
            const placeholder = `\n[Embedded Image: ${fileName}]\n`;
            textBody = textBody.replace(match[0], placeholder);
            imgIndex++;
          } catch (uploadErr) {
            logger.error(`Failed to save inline base64 image ${fileName}:`, uploadErr.message);
          }
        }
      }

      const hasInlineImages = bodyType === "html" && /<img[^>]+src=["']cid:/i.test(rawBody);
      // Fetch and process attachments if they exist or if there are inline images
      if (message.hasAttachments || hasInlineImages) {
        try {
          logger.info(`Message ${messageId} has attachments. Fetching attachments from MS Graph...`);
          // Expand itemAttachment/item to get the body of nested/forwarded emails
          const attachmentsUrl = `https://graph.microsoft.com/v1.0/users/${microsoftEmailSender}/messages/${messageId}/attachments?$expand=microsoft.graph.itemattachment/item`;
          const attachmentsResponse = await axios.get(attachmentsUrl, {
            headers: {
              "Authorization": `Bearer ${accessToken}`,
              "Accept": "application/json"
            }
          });
          const attachmentsList = attachmentsResponse.data.value || [];
          
          const crypto = require("crypto");

          // Replace CID image references with filenames in textBody
          if (bodyType === "html") {
            const cidRegex = /<img[^>]+src=["']cid:([^"']+)["'][^>]*>/gi;
            let cidMatch;
            while ((cidMatch = cidRegex.exec(rawBody)) !== null) {
              const cid = cidMatch[1];
              const matchingAtt = attachmentsList.find(a => a.contentId === cid || a.name?.includes(cid));
              const fileName = matchingAtt ? matchingAtt.name : `inline_image_${cid}`;
              textBody = textBody.replace(cidMatch[0], `\n[Embedded Image: ${fileName}]\n`);
            }
          }

          for (const att of attachmentsList) {
            if (att["@odata.type"] === "#microsoft.graph.fileAttachment") {
              let contentBytes = att.contentBytes;
              
              // MS Graph omits contentBytes in list views for files > 3MB. Fetch directly.
              if (!contentBytes && att.size > 0 && att.id) {
                try {
                  logger.info(`Attachment ${att.name} is large (${att.size} bytes). Fetching content directly...`);
                  const singleAttUrl = `https://graph.microsoft.com/v1.0/users/${microsoftEmailSender}/messages/${messageId}/attachments/${att.id}`;
                  const singleAttRes = await axios.get(singleAttUrl, {
                    headers: { "Authorization": `Bearer ${accessToken}`, "Accept": "application/json" }
                  });
                  contentBytes = singleAttRes.data.contentBytes;
                } catch (fetchAttErr) {
                  logger.error(`Failed to fetch large attachment ${att.name}:`, fetchAttErr.message);
                }
              }

              if (contentBytes) {
                const isImage = att.contentType?.startsWith("image/") || false;
                const mediaItemId = crypto.randomUUID();
                
                logger.info(`Saving email attachment ${att.name} to storage...`);
                const bucket = admin.storage().bucket();
                const fileRef = bucket.file(`vehicle-media/${mediaItemId}`);
                const buffer = Buffer.from(contentBytes, "base64");
                await fileRef.save(buffer, {
                  contentType: att.contentType || "application/octet-stream",
                  metadata: {
                    metadata: {
                      name: att.name,
                      uploadedFrom: "inbound-email"
                    }
                  }
                });

                if (!mediaItems.some(item => item.name === att.name)) {
                  mediaItems.push({
                    id: mediaItemId,
                    type: isImage ? "Photo" : "Document",
                    name: att.name,
                    uploadedAt: new Date().toISOString()
                  });
                }
              }
            } else if (att["@odata.type"] === "#microsoft.graph.itemAttachment" && att.item) {
              const item = att.item;
              if (item.body) {
                logger.info(`Found attached email message in attachment: ${att.name || item.subject}`);
                const attachedBody = item.body.content || "";
                const attachedBodyType = item.body.contentType || "html";
                let cleanAttachedBody = attachedBody;
                
                if (attachedBodyType === "html") {
                  cleanAttachedBody = attachedBody
                    .replace(/<style([\s\S]*?)<\/style>/gi, '')
                    .replace(/<script([\s\S]*?)<\/script>/gi, '')
                    .replace(/<\/div>/ig, '\n')
                    .replace(/<\/li>/ig, '\n')
                    .replace(/<p[^>]*>/gi, '\n')
                    .replace(/<br\s*\/?>/gi, '\n')
                    .replace(/<[^>]+>/g, '')
                    .replace(/&nbsp;/g, ' ')
                    .replace(/&amp;/g, '&')
                    .replace(/&lt;/g, '<')
                    .replace(/&gt;/g, '>')
                    .trim();
                }
                
                if (cleanAttachedBody) {
                  textBody = textBody + "\n\n--- Attached Email Details (" + (att.name || item.subject || "No Subject") + ") ---\n" + cleanAttachedBody;
                  logger.info("Successfully appended attached email content to textBody.");
                }
              }
            }
          }
        } catch (attachmentsError) {
          logger.error(`Error fetching attachments for message ${messageId}:`, attachmentsError.message);
        }
      }

      // Convert the rest of HTML body to plain text
      if (bodyType === "html") {
        textBody = textBody
          .replace(/<style([\s\S]*?)<\/style>/gi, '')
          .replace(/<script([\s\S]*?)<\/script>/gi, '')
          .replace(/<\/div>/ig, '\n')
          .replace(/<\/li>/ig, '\n')
          .replace(/<p[^>]*>/gi, '\n')
          .replace(/<br\s*\/?>/gi, '\n')
          .replace(/<[^>]+>/g, '')
          .replace(/&nbsp;/g, ' ')
          .replace(/&amp;/g, '&')
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
          .trim();
      }

      // Match recipients
      let recipientEmail = microsoftEmailSender;
      if (message.toRecipients && message.toRecipients.length > 0) {
        recipientEmail = message.toRecipients[0].emailAddress?.address || microsoftEmailSender;
      }

      const isForward = /^(fwd|fw):\s*/i.test(subject);
      const cleanTextBody = isForward ? textBody.trim() : extractLatestReply(textBody);

      logger.info(`Syncing email: From=${fromEmail}, Subject="${subject}"`);

      let matchedCustomerId = null;
      let matchedVehicleId = null;
      let matchedEstimateId = null;
      let entityId = null;

      // Do NOT match internal/company email addresses as customer profiles so forwarded emails are never bundled
      const isInternalCompanyEmail = fromEmail.toLowerCase().includes("brookspeed.com");

      // 1. Look up customer by email (case-insensitive, excluding company addresses)
      if (fromEmail && !isInternalCompanyEmail) {
        const cleanFromEmail = fromEmail.toLowerCase().trim();
        let customerSnap = await db.collection("brooks_customers")
          .where("email", "==", fromEmail.trim())
          .limit(1)
          .get();
        
        if (customerSnap.empty && cleanFromEmail !== fromEmail.trim()) {
          customerSnap = await db.collection("brooks_customers")
            .where("email", "==", cleanFromEmail)
            .limit(1)
            .get();
        }

        if (!customerSnap.empty) {
          matchedCustomerId = customerSnap.docs[0].id;
          logger.info(`Matched customer ID: ${matchedCustomerId}`);
        }
      }

      // 2. Look up estimate/document reference in subject line and body
      const refMatch = subject.match(/(?:Estimate|Invoice|Purchase\s*Order|Job|Quote|Quotation|Est\.?)\s*[:#-]?\s*([a-zA-Z0-9_-]+)/i)
        || textBody.match(/(?:Estimate|Invoice|Purchase\s*Order|Job|Quote|Quotation|Est\.?)\s*[:#-]?\s*([a-zA-Z0-9_-]+)/i);
      if (refMatch) {
        const refId = refMatch[1].trim();
        logger.info(`Found reference ID in subject or body: ${refId}`);

        // Try searching for estimate number or ID
        const estimateSnap = await db.collection("brooks_estimates")
          .where("estimateNumber", "==", refId)
          .limit(1)
          .get();

        if (!estimateSnap.empty) {
          const estDoc = estimateSnap.docs[0];
          matchedEstimateId = estDoc.id;
          matchedCustomerId = matchedCustomerId || estDoc.data().customerId;
          matchedVehicleId = estDoc.data().vehicleId;
          entityId = entityId || estDoc.data().entityId;
          logger.info(`Matched estimate ID: ${matchedEstimateId}`);
        } else {
          // Try exact document ID match for estimate
          const estDocById = await db.collection("brooks_estimates").doc(refId).get();
          if (estDocById.exists) {
            matchedEstimateId = estDocById.id;
            matchedCustomerId = matchedCustomerId || estDocById.data().customerId;
            matchedVehicleId = estDocById.data().vehicleId;
            entityId = entityId || estDocById.data().entityId;
            logger.info(`Matched estimate ID by document ID: ${matchedEstimateId}`);
          }
        }
      }

      let matchedInquiryId = null;
      let existingInquiryData = null;

      // 2.4 Route tagged [RFQ-<PO_ID>] supplier replies directly to the PO (skip internal outbound copies)
      if (!isInternalCompanyEmail) {
        const rfqRouteResult = await routeInboundRfqReply(db, {
          subject,
          textBody,
          fromEmail,
          fromName,
          messageId,
          receivedAt: message.receivedDateTime || new Date().toISOString(),
        });
        if (rfqRouteResult.handled) {
          continue;
        }
      }

      // 2.5 Look up inquiry number in subject line or body (INQ-XXXX or INQYY-XXXXX, unpadded, doc ID)
      const inqMatchResult = await findInquiryBySubjectOrRef(db, subject, textBody);
      if (inqMatchResult) {
        matchedInquiryId = inqMatchResult.id;
        existingInquiryData = inqMatchResult.data;
        logger.info(`Matched existing inquiry ID: ${matchedInquiryId}`);
      }

      if (matchedInquiryId) {
        const existingLogs = existingInquiryData.logs || [];
        
        // Prevent duplicate logs for the same messageId
        const isDuplicate = existingLogs.some(log => log.id === messageId);
        if (isDuplicate) {
          logger.info(`Reply for message ID ${messageId} is already logged in Inquiry ${matchedInquiryId}. Skipping.`);
          processedCount++;
          continue;
        }

        // Inbound emails/inquiries received via webhook/sync are customer replies/inquiries, not staff outbound replies
        const isOutbound = false;

        // Update existing inquiry
        const newLog = {
          id: messageId || crypto.randomUUID(),
          timestamp: message.receivedDateTime || new Date().toISOString(),
          userId: 'system',
          actionType: isOutbound ? 'Email Sent' : 'Customer Reply',
          notes: isOutbound
            ? `[Email Sync] Outbound email sent to customer.\nSubject: "${subject}"\nBody:\n${cleanTextBody}`
            : `[Email Sync] Received reply from ${fromName || fromEmail}.\nSubject: "${subject}"\nBody:\n${cleanTextBody}`
        };

        existingLogs.push(newLog);

        const updatedMedia = [...(existingInquiryData.media || []), ...mediaItems];

        const updatePayload = {
          logs: existingLogs,
          media: updatedMedia,
          hasNewReply: !isOutbound,
          status: isOutbound ? 'Quoted or Responded' : 'Our Action',
          actionStatus: isOutbound ? 'Email Sent' : 'Email Responded',
          followUpDate: null
        };
        if (entityId) {
          updatePayload.entityId = entityId;
        }

        await db.collection("brooks_inquiries").doc(matchedInquiryId).update(updatePayload);
        
        logger.info(`Updated existing Inquiry Card: ${matchedInquiryId} with new reply (isOutbound: ${isOutbound})`);
        processedCount++;
        continue;
      }

      let classificationReason = "";
      let isQuoteRequest = false;
      let isEscalated = false;

      let cEmail = "";
      let cPhone = "";
      let cReg = "";

      if (geminiApiKey) {
        try {
          const { GoogleGenerativeAI } = require("@google/generative-ai");
          const genAI = new GoogleGenerativeAI(geminiApiKey);
          const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });

          const prompt = `
Analyze the following email subject and body received by a vehicle service center.

Note on Forwarded Emails:
If this email is a forwarded message (e.g. from an internal staff member forwarding a client's email, or has 'Fwd:' in the subject, or has sections like 'From:', 'To:', 'Sent:', 'Subject:' indicating a forwarded thread), you MUST scan past the forwarder's introductory text and analyze all preceding emails (the original client's email history/predecessors) to find the original customer's actual contact information.

Determine:
1. Is this email a new request, inquiry, or question regarding an estimate, quotation, pricing, or booking/scheduling a service? (true/false)
2. Does this email contain a complaint, billing dispute, or urgent escalation/update? (true/false)
3. Which business entity does this email best match? Use one of the following exact entity IDs:
   - 'ent_porsche' (for Porsche vehicles, Porsche performance tuning, or Porsche servicing)
   - 'ent_audi' (for Audi, VW, Volkswagen, Seat, Skoda, or general German cars servicing/repair)
   - 'ent_trimming' (for car upholstery, leather repair, hood/soft top replacement, interior re-trim, coachbuilding)
   - 'ent_sales' (for buying or selling cars, vehicle sales inquiries, car showroom)
   - 'ent_storage' (for secure vehicle storage, car storage)
   - 'ent_rentals' (for renting cars, hire courtesy cars, courtesy cars)
   If it's none of the above or ambiguous, return null.

Format your response as a valid JSON object with the following fields:
{
  "isEstimateOrQuoteRequest": boolean,
  "isEscalated": boolean,
  "matchedEntityId": string | null,
  "customerName": string | null,
  "customerEmail": string | null,
  "customerPhone": string | null,
  "vehicleRegistration": string | null,
  "summary": "Concise 1-2 sentence summary of the customer's request",
  "reasoning": "brief description of why this classification was made"
}

Email Subject: "${subject.replace(/"/g, '\\"')}"
Email Body:
${textBody}
`;

          const result = await model.generateContent(prompt);
          const responseText = result.response.text();
          
          // Strip markdown code block wrappers if any
          const cleanJsonText = responseText.replace(/```json/g, "").replace(/```/g, "").trim();
          const classification = JSON.parse(cleanJsonText);

          if (classification.matchedEntityId) {
            entityId = classification.matchedEntityId;
          }
          classificationReason = classification.reasoning || "";
          isQuoteRequest = !!classification.isEstimateOrQuoteRequest;
          isEscalated = !!classification.isEscalated;
          
          // Extract new fields if present
          if (classification.customerName) fromName = classification.customerName;
          cEmail = classification.customerEmail || "";
          cPhone = classification.customerPhone || "";
          cReg = classification.vehicleRegistration || "";
          const newSummary = classification.summary || "";
          
          if (newSummary) {
            classificationReason = `Summary: ${newSummary}\nPhone: ${cPhone || 'N/A'}, Vehicle Reg: ${cReg || 'N/A'}\nReasoning: ${classificationReason}`;
          }
          
          logger.info(`Gemini classified email: Entity=${entityId}, QuoteRequest=${isQuoteRequest}, Escalated=${isEscalated}`);

          // Re-lookup customer using the extracted client email if we didn't find one with the sender email
          if (!matchedCustomerId && cEmail) {
            logger.info(`Attempting customer lookup with AI-extracted email: ${cEmail}`);
            const customerSnap = await db.collection("brooks_customers")
              .where("email", "==", cEmail.trim())
              .limit(1)
              .get();
            if (!customerSnap.empty) {
              matchedCustomerId = customerSnap.docs[0].id;
              logger.info(`Matched customer ID via AI-extracted email: ${matchedCustomerId}`);
            }
          }

          // Re-lookup vehicle using the extracted registration if matched
          if (!matchedVehicleId && cReg) {
            let cleanReg = cReg.replace(/\s/g, "").toUpperCase();
            logger.info(`Attempting vehicle lookup with AI-extracted registration: ${cleanReg}`);
            let vehicleSnap = await db.collection("brooks_vehicles")
              .where("registration", "==", cleanReg)
              .limit(1)
              .get();
            
            if (vehicleSnap.empty && cleanReg.length === 7) {
              // Try standard UK format with space (e.g. "AB12 CDE")
              const spacedReg = cleanReg.substring(0, 4) + " " + cleanReg.substring(4);
              vehicleSnap = await db.collection("brooks_vehicles")
                .where("registration", "==", spacedReg)
                .limit(1)
                .get();
            }
            
            if (!vehicleSnap.empty) {
              matchedVehicleId = vehicleSnap.docs[0].id;
              matchedCustomerId = matchedCustomerId || vehicleSnap.docs[0].data().customerId;
              logger.info(`Matched vehicle ID via AI-extracted registration: ${matchedVehicleId}`);
            }
          }
        } catch (geminiError) {
          logger.error("Error using Gemini for email classification:", geminiError.message);
        }
      }

      // Fallback to estimate's entity if matched
      if (!entityId && matchedEstimateId) {
        try {
          const estDoc = await db.collection("brooks_estimates").doc(matchedEstimateId).get();
          if (estDoc.exists) {
            entityId = estDoc.data().entityId;
            logger.info(`Fallback: Matched entity ID from estimate: ${entityId}`);
          }
        } catch (err) {
          logger.error("Error fetching fallback estimate entity:", err.message);
        }
      }

      // Entity Resolution (Trimming, Audi, Porsche)
      const textToClassify = `${subject} ${cleanTextBody}`.toLowerCase();
      if (
        (microsoftEmailSender && microsoftEmailSender.toLowerCase() === "trimming@brookspeed.com") ||
        (recipientEmail && recipientEmail.toLowerCase().includes("trimming")) ||
        textToClassify.includes("trimming") ||
        textToClassify.includes("retrim") ||
        textToClassify.includes("leather") ||
        textToClassify.includes("upholstery") ||
        textToClassify.includes("seat repair") ||
        textToClassify.includes("hood")
      ) {
        entityId = "ent_trimming";
      } else if (
        textToClassify.includes("audi") ||
        textToClassify.includes("vw") ||
        textToClassify.includes("volkswagen")
      ) {
        entityId = "ent_audi";
      } else if (
        textToClassify.includes("porsche") ||
        textToClassify.includes("taycan") ||
        textToClassify.includes("911") ||
        textToClassify.includes("boxster") ||
        textToClassify.includes("cayman")
      ) {
        entityId = entityId || "ent_porsche";
      } else {
        entityId = entityId || "ent_porsche";
      }

      let status = "New Requests";
      if (isEscalated) {
        status = "Escalated/Urgent";
      } else if (matchedEstimateId) {
        status = "Our Action";
      } else if (isQuoteRequest) {
        status = "Immediate Quote";
      }

      const finalEmail = cEmail || fromEmail;
      const finalPhone = cPhone || "";

      // Generate inquiryNumber safely for email sync loop
      if (syncNextNum === null) {
        syncNextNum = 1;
        try {
          const highestInqSnap = await db.collection("brooks_inquiries")
            .where("inquiryNumber", ">=", prefix)
            .where("inquiryNumber", "<", prefix + "\uf8ff")
            .orderBy("inquiryNumber", "desc")
            .limit(1)
            .get();

          if (!highestInqSnap.empty) {
            const highestId = highestInqSnap.docs[0].data().inquiryNumber;
            const parts = highestId.split('-');
            if (parts.length === 2) {
               const numPart = parseInt(parts[1], 10);
               if (!isNaN(numPart)) syncNextNum = numPart + 1;
            }
          }
        } catch (err) {
          logger.error("Error generating inquiry number in sync", err);
        }
      }
      const generatedInquiryNumber = `${prefix}${String(syncNextNum).padStart(5, '0')}`;
      syncNextNum++;

      // Clean subject line for forwarded emails/WhatsApp
      const cleanSubject = (subject || "").replace(/^(fwd|fw|re):\s*/i, '').trim();

      // Derive display name for forwarded messages
      let derivedFromName = fromName || finalEmail || "Unknown Sender";
      if (isInternalCompanyEmail || derivedFromName.toLowerCase().includes("brookspeed")) {
        if (cleanSubject && !cleanSubject.toLowerCase().includes("brookspeed")) {
          derivedFromName = cleanSubject;
        }
      }

      // 3. Create Inquiry Card
      const newInquiry = {
        createdAt: message.receivedDateTime || new Date().toISOString(),
        inquiryNumber: generatedInquiryNumber,
        subject: cleanSubject || subject || null,
        internetMessageId: internetMessageId,
        fromName: derivedFromName,
        fromContact: finalEmail || "No Email",
        fromEmail: finalEmail || null,
        fromPhone: finalPhone || null,
        vehicleRegistration: cReg || null,
        message: textBody.trim() || "Received email with empty text body.",
        takenByUserId: "system",
        status: status,
        actionStatus: matchedEstimateId ? "Email Responded" : "New Mail",
        hasNewReply: matchedEstimateId ? true : false,
        linkedCustomerId: matchedCustomerId,
        linkedVehicleId: matchedVehicleId,
        linkedEstimateId: matchedEstimateId,
        entityId: entityId,
        microsoftMessageId: messageId,
        media: mediaItems,
        logs: [
          {
            id: messageId || crypto.randomUUID(),
            timestamp: new Date().toISOString(),
            userId: 'system',
            actionType: 'Created',
            notes: `[Email Sync] Inbound email received.\nSubject: "${subject}"\nBody snippet: ${cleanTextBody.substring(0, 200)}...${classificationReason ? `\nAI Classification: ${classificationReason}` : ''}`
          }
        ]
      };

      const docRef = await db.collection("brooks_inquiries").add(newInquiry);
      logger.info(`Successfully created Inquiry Card: ${docRef.id} for message ID ${messageId}`);

      processedCount++;
    } catch (msgErr) {
      logger.error(`[Email Sync] Error processing message ${message.id} from ${message.from?.emailAddress?.address || 'unknown'}: ${msgErr.message}`, msgErr);
    }
  }
}

  // 5. Escalate old Immediate Quotes (older than 24 hours)
  const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  try {
    logger.info("Checking for Immediate Quotes older than 24 hours to escalate...");
    const oldQuotesSnap = await db.collection("brooks_inquiries")
      .where("status", "==", "Immediate Quote")
      .where("createdAt", "<=", twentyFourHoursAgo)
      .get();

    if (!oldQuotesSnap.empty) {
      const batch = db.batch();
      oldQuotesSnap.docs.forEach(doc => {
        const data = doc.data();
        const updatedNotes = `[System Escalation]: Automatically escalated because this quote request has been unanswered for more than 24 hours.\n${data.actionNotes || ''}`;
        batch.update(doc.ref, {
          status: "Escalated/Urgent",
          actionNotes: updatedNotes
        });
        logger.info(`Escalated Inquiry ID: ${doc.id}`);
      });
      await batch.commit();
      logger.info(`Successfully escalated ${oldQuotesSnap.size} inquiries.`);
    }
  } catch (escalateError) {
    logger.error("Error running auto-escalation check:", escalateError.message);
  }

  try {
    await db.collection("brooks_settings").doc("email_sync_status").set({
      lastRunTime: new Date().toISOString(),
      status: "success",
      processedCount: processedCount,
      errorMsg: null
    }, { merge: true });
  } catch (statusErr) {
    logger.error("Failed to update email_sync_status:", statusErr.message);
  }

  return { success: true, processedCount };
}

exports.syncInboundEmails = onSchedule({
  schedule: "*/5 * * * *",
  timeZone: "Europe/London",
  region: "europe-west1",
  secrets: ["GEMINI_API_KEY", "MICROSOFT_CLIENT_ID", "MICROSOFT_CLIENT_SECRET", "MICROSOFT_TENANT_ID", "MICROSOFT_EMAIL_SENDER"],
  timeoutSeconds: 300,
  memory: "512MiB"
}, async (event) => {
  const microsoftClientId = process.env.MICROSOFT_CLIENT_ID?.trim();
  const microsoftClientSecret = process.env.MICROSOFT_CLIENT_SECRET?.trim();
  const microsoftTenantId = process.env.MICROSOFT_TENANT_ID?.trim();
  const microsoftEmailSender = process.env.MICROSOFT_EMAIL_SENDER?.trim();
  const geminiApiKey = process.env.GEMINI_API_KEY?.trim();

  if (!microsoftClientId || !microsoftClientSecret || !microsoftTenantId || !microsoftEmailSender) {
    logger.error("Microsoft Graph secrets are not fully configured. Skipping inbound email sync.");
    return;
  }

  try {
    logger.info("Starting syncInboundEmails...");
    const mailboxes = [microsoftEmailSender, 'trimming@brookspeed.com'];
    for (const mailbox of mailboxes) {
      if (!mailbox) continue;
      try {
        await performEmailSync(microsoftClientId, microsoftClientSecret, microsoftTenantId, mailbox, geminiApiKey);
      } catch (err) {
        logger.error(`Error syncing mailbox ${mailbox}:`, err);
      }
    }
  } catch (error) {
    logger.error("Error running syncInboundEmails task:", error);
    try {
      await admin.firestore().collection("brooks_settings").doc("email_sync_status").set({
        lastRunTime: new Date().toISOString(),
        status: "error",
        errorMsg: error.message || "Unknown error"
      }, { merge: true });
    } catch (e) {
      logger.error("Failed to update error status:", e);
    }
  }
});

exports.triggerEmailSync = onCall({
  region: "europe-west1",
  secrets: ["GEMINI_API_KEY", "MICROSOFT_CLIENT_ID", "MICROSOFT_CLIENT_SECRET", "MICROSOFT_TENANT_ID", "MICROSOFT_EMAIL_SENDER"],
  timeoutSeconds: 300,
  memory: "512MiB"
}, async (request) => {
  const microsoftClientId = process.env.MICROSOFT_CLIENT_ID?.trim();
  const microsoftClientSecret = process.env.MICROSOFT_CLIENT_SECRET?.trim();
  const microsoftTenantId = process.env.MICROSOFT_TENANT_ID?.trim();
  const microsoftEmailSender = process.env.MICROSOFT_EMAIL_SENDER?.trim();
  const geminiApiKey = process.env.GEMINI_API_KEY?.trim();

  if (!microsoftClientId || !microsoftClientSecret || !microsoftTenantId || !microsoftEmailSender) {
    logger.error("Microsoft Graph secrets are not fully configured for triggerEmailSync.");
    throw new HttpsError("failed-precondition", "Microsoft Graph API is not configured on the server.");
  }

  try {
    logger.info("Starting triggerEmailSync (onCall)...");
    const mailboxes = [microsoftEmailSender, 'trimming@brookspeed.com'];
    let totalProcessed = 0;
    
    for (const mailbox of mailboxes) {
      if (!mailbox) continue;
      try {
        const result = await performEmailSync(microsoftClientId, microsoftClientSecret, microsoftTenantId, mailbox, geminiApiKey);
        totalProcessed += result.processedCount || 0;
      } catch (err) {
        logger.error(`Error syncing mailbox ${mailbox}:`, err);
      }
    }
    return { success: true, processedCount: totalProcessed };
  } catch (error) {
    logger.error("Error running triggerEmailSync callable:", error);
    try {
      await admin.firestore().collection("brooks_settings").doc("email_sync_status").set({
        lastRunTime: new Date().toISOString(),
        status: "error",
        errorMsg: error.message || "Unknown error"
      }, { merge: true });
    } catch (e) {}
    throw new HttpsError("internal", error.message);
  }
});

async function markEmailAsRead(accessToken, microsoftEmailSender, messageId) {
  const patchUrl = `https://graph.microsoft.com/v1.0/users/${microsoftEmailSender}/messages/${messageId}`;
  logger.info(`Marking email ${messageId} as read...`);
  try {
    await axios.patch(patchUrl, { isRead: true }, {
      headers: {
        "Authorization": `Bearer ${accessToken}`,
        "Content-Type": "application/json"
      }
    });
    logger.info(`Successfully marked email ${messageId} as read.`);
  } catch (error) {
    logger.error(`Failed to mark email ${messageId} as read:`, error.response?.data || error.message);
    throw error;
  }
}

exports.getUsersList = onRequest({
  region: "europe-west1",
  cors: true
}, async (req, res) => {
  try {
    const db = admin.firestore();
    const usersSnap = await db.collection("brooks_users").get();
    const userEmails = [];
    usersSnap.forEach(doc => {
      userEmails.push({
        id: doc.id,
        email: doc.data().email,
        name: doc.data().name
      });
    });
    res.status(200).json(userEmails);
  } catch (error) {
    res.status(500).send(`Error: ${error.message}`);
  }
});

exports.debugInquiry = onRequest({
  region: "europe-west1",
  cors: true,
  secrets: ["MICROSOFT_CLIENT_ID", "MICROSOFT_CLIENT_SECRET", "MICROSOFT_TENANT_ID", "MICROSOFT_EMAIL_SENDER"]
}, async (req, res) => {
  try {
    const microsoftClientId = process.env.MICROSOFT_CLIENT_ID?.trim();
    const microsoftClientSecret = process.env.MICROSOFT_CLIENT_SECRET?.trim();
    const microsoftTenantId = process.env.MICROSOFT_TENANT_ID?.trim();
    const microsoftEmailSender = process.env.MICROSOFT_EMAIL_SENDER?.trim();

    const db = admin.firestore();
    const snap = await db.collection("brooks_inquiries")
      .where("fromName", "==", "Malcolm Webb")
      .limit(1)
      .get();
      
    if (snap.empty) {
      return res.status(200).json({ error: "No Malcolm Webb inquiries found" });
    }

    const doc = snap.docs[0];
    const data = doc.data();
    const oldMessageId = data.microsoftMessageId;
    
    if (!oldMessageId) {
      return res.status(200).json({ error: "Malcolm Webb inquiry has no microsoftMessageId", data });
    }

    const tokenUrl = `https://login.microsoftonline.com/${microsoftTenantId}/oauth2/v2.0/token`;
    const tokenParams = new URLSearchParams();
    tokenParams.append("client_id", microsoftClientId);
    tokenParams.append("scope", "https://graph.microsoft.com/.default");
    tokenParams.append("client_secret", microsoftClientSecret);
    tokenParams.append("grant_type", "client_credentials");

    const axios = require("axios");
    const tokenResponse = await axios.post(tokenUrl, tokenParams.toString(), {
      headers: { "Content-Type": "application/x-www-form-urlencoded" }
    });
    const accessToken = tokenResponse.data.access_token;

    const searchUrl = `https://graph.microsoft.com/v1.0/users/${microsoftEmailSender}/mailFolders/inbox/messages?$search="Malcolm Webb"`;
    const searchResponse = await axios.get(searchUrl, {
      headers: { "Authorization": `Bearer ${accessToken}`, "Accept": "application/json", "Prefer": 'outlook.body-content-type="html"' }
    });
    
    if (!searchResponse.data.value || searchResponse.data.value.length === 0) {
      return res.status(200).json({ error: "Malcolm Webb email not found in Inbox", data });
    }
    
    const newMsg = searchResponse.data.value[0];
    const messageId = newMsg.id;

    // Save the new message ID to Firestore so forceSyncAttachments can use it
    await doc.ref.update({ microsoftMessageId: messageId });

    const messageUrl = `https://graph.microsoft.com/v1.0/users/${microsoftEmailSender}/messages/${messageId}?$select=body,uniqueBody,hasAttachments`;
    const messageResponse = await axios.get(messageUrl, {
      headers: { "Authorization": `Bearer ${accessToken}`, "Accept": "application/json" }
    });
    
    const attachmentsUrl = `https://graph.microsoft.com/v1.0/users/${microsoftEmailSender}/messages/${messageId}/attachments?$expand=microsoft.graph.itemattachment/item`;
    let attachmentsResponse = null;
    try {
        const attResp = await axios.get(attachmentsUrl, {
          headers: { "Authorization": `Bearer ${accessToken}`, "Accept": "application/json" }
        });
        attachmentsResponse = attResp.data;
    } catch(e) {}

    return res.status(200).json({
      inquiry: data,
      messageDetails: messageResponse.data,
      attachments: attachmentsResponse
    });
  } catch (error) {
    return res.status(500).json({ error: error.message, stack: error.stack });
  }
});

exports.forceSyncAttachments = onRequest({
  region: "europe-west1",
  cors: true,
  secrets: ["GEMINI_API_KEY", "MICROSOFT_CLIENT_ID", "MICROSOFT_CLIENT_SECRET", "MICROSOFT_TENANT_ID", "MICROSOFT_EMAIL_SENDER"],
  timeoutSeconds: 300,
  memory: "512MiB"
}, async (req, res) => {
  const microsoftClientId = process.env.MICROSOFT_CLIENT_ID?.trim();
  const microsoftClientSecret = process.env.MICROSOFT_CLIENT_SECRET?.trim();
  const microsoftTenantId = process.env.MICROSOFT_TENANT_ID?.trim();
  const microsoftEmailSender = process.env.MICROSOFT_EMAIL_SENDER?.trim();

  if (!microsoftClientId || !microsoftClientSecret || !microsoftTenantId || !microsoftEmailSender) {
    return res.status(500).send("Microsoft Graph API is not fully configured on the server.");
  }

  try {
    const db = admin.firestore();
    
    // Get inquiries from the last 14 days to ensure older legacy issues like Malcolm Webb are caught
    const fourteenDaysAgo = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString();
    const snap = await db.collection("brooks_inquiries")
      .where("createdAt", ">=", fourteenDaysAgo)
      .get();

    const inquiriesToFix = [];
    snap.forEach(doc => {
      const data = doc.data();
      // Allow syncing even if they already have media, to catch missed legacy images
      if (data.microsoftMessageId) {
        inquiriesToFix.push({ id: doc.id, ...data });
      }
    });

    if (inquiriesToFix.length === 0) {
      return res.status(200).json({ message: "No inquiries from the last 14 days need attachment syncing.", count: 0 });
    }

    // Get Microsoft access token
    const tokenUrl = `https://login.microsoftonline.com/${microsoftTenantId}/oauth2/v2.0/token`;
    const tokenParams = new URLSearchParams();
    tokenParams.append("client_id", microsoftClientId);
    tokenParams.append("scope", "https://graph.microsoft.com/.default");
    tokenParams.append("client_secret", microsoftClientSecret);
    tokenParams.append("grant_type", "client_credentials");

    const tokenResponse = await axios.post(tokenUrl, tokenParams.toString(), {
      headers: { "Content-Type": "application/x-www-form-urlencoded" }
    });

    const accessToken = tokenResponse.data.access_token;
    if (!accessToken) {
      throw new Error("No access token returned from Microsoft Entra ID.");
    }

    const updatedList = [];
    const crypto = require("crypto");

    for (const inq of inquiriesToFix) {
      const messageId = inq.microsoftMessageId;
      logger.info(`Checking attachments for Inquiry ${inq.id} (Message: ${messageId})...`);
      
      try {
        // Fetch original message details to get the raw HTML body
        const messageUrl = `https://graph.microsoft.com/v1.0/users/${microsoftEmailSender}/messages/${messageId}?$select=body,uniqueBody,hasAttachments`;
        const messageResponse = await axios.get(messageUrl, {
          headers: {
            "Authorization": `Bearer ${accessToken}`,
            "Accept": "application/json"
          }
        });
        const msgDetails = messageResponse.data;
        const rawBody = msgDetails.body?.content || msgDetails.uniqueBody?.content || "";
        const bodyType = msgDetails.body?.contentType || msgDetails.uniqueBody?.contentType || "html";
        let textBody = rawBody || msgDetails.uniqueBody?.content;
        const mediaItems = inq.media ? [...inq.media] : [];

        // 1. Extract base64 embedded images
        if (bodyType === "html") {
          const imgRegex = /<img[^>]+src=["']data:(image\/([a-zA-Z0-9]+));base64,([^"']+)["'][^>]*>/gi;
          let match;
          let imgIndex = 1;
          
          while ((match = imgRegex.exec(rawBody)) !== null) {
            const contentType = match[1];
            const extension = match[2];
            const base64Data = match[3];
            
            const fileName = `embedded_image_${imgIndex}.${extension}`;
            
            // Skip if this embedded image was already processed
            if (mediaItems.some(item => item.name === fileName)) {
              textBody = textBody.replace(match[0], `\n[Embedded Image: ${fileName}]\n`);
              imgIndex++;
              continue;
            }

            const mediaItemId = crypto.randomUUID();
            
            try {
              logger.info(`Saving email attachment ${fileName} to storage...`);
              const bucket = admin.storage().bucket();
              const fileRef = bucket.file(`vehicle-media/${mediaItemId}`);
              const buffer = Buffer.from(base64Data, "base64");
              await fileRef.save(buffer, {
                contentType: contentType || "application/octet-stream",
                metadata: {
                  metadata: {
                    name: fileName,
                    uploadedFrom: "retroactive-email-sync"
                  }
                }
              });

              mediaItems.push({
                id: mediaItemId,
                type: "Photo",
                name: fileName,
                uploadedAt: new Date().toISOString()
              });

              textBody = textBody.replace(match[0], `\n[Embedded Image: ${fileName}]\n`);
              imgIndex++;
            } catch (uploadErr) {
              logger.error(`Failed to save inline base64 image ${fileName}:`, uploadErr.message);
            }
          }
        }

        // 2. Fetch Graph attachments
        const attachmentsUrl = `https://graph.microsoft.com/v1.0/users/${microsoftEmailSender}/messages/${messageId}/attachments?$expand=microsoft.graph.itemattachment/item`;
        const attachmentsResponse = await axios.get(attachmentsUrl, {
          headers: {
            "Authorization": `Bearer ${accessToken}`,
            "Accept": "application/json"
          }
        });
        const attachmentsList = attachmentsResponse.data.value || [];

        // 3. Replace CID inline images
        if (bodyType === "html") {
          const cidRegex = /<img[^>]+src=["']cid:([^"']+)["'][^>]*>/gi;
          let cidMatch;
          while ((cidMatch = cidRegex.exec(rawBody)) !== null) {
            const cid = cidMatch[1];
            const matchingAtt = attachmentsList.find(a => a.contentId === cid || a.name?.includes(cid));
            const fileName = matchingAtt ? matchingAtt.name : `inline_image_${cid}`;
            textBody = textBody.replace(cidMatch[0], `\n[Embedded Image: ${fileName}]\n`);
          }
        }

        // 4. Save file attachments
        for (const att of attachmentsList) {
          if (att["@odata.type"] === "#microsoft.graph.fileAttachment") {
            let contentBytes = att.contentBytes;
            
            // MS Graph omits contentBytes in list views for files > 3MB. Fetch directly.
            if (!contentBytes && att.size > 0 && att.id) {
              try {
                logger.info(`Attachment ${att.name} is large (${att.size} bytes). Fetching content directly in retroactive sync...`);
                const singleAttUrl = `https://graph.microsoft.com/v1.0/users/${microsoftEmailSender}/messages/${messageId}/attachments/${att.id}`;
                const singleAttRes = await axios.get(singleAttUrl, {
                  headers: { "Authorization": `Bearer ${accessToken}`, "Accept": "application/json" }
                });
                contentBytes = singleAttRes.data.contentBytes;
              } catch (fetchAttErr) {
                logger.error(`Failed to fetch large attachment ${att.name}:`, fetchAttErr.message);
              }
            }

            if (contentBytes) {
              const isImage = att.contentType?.startsWith("image/") || false;
              const mediaItemId = crypto.randomUUID();
              
              logger.info(`Saving email attachment ${att.name} to storage...`);
              const bucket = admin.storage().bucket();
              const fileRef = bucket.file(`vehicle-media/${mediaItemId}`);
              const buffer = Buffer.from(contentBytes, "base64");
              await fileRef.save(buffer, {
                contentType: att.contentType || "application/octet-stream",
                metadata: {
                  metadata: {
                    name: att.name,
                    uploadedFrom: "retroactive-email-sync"
                  }
                }
              });

              if (!mediaItems.some(item => item.name === att.name)) {
                mediaItems.push({
                  id: mediaItemId,
                  type: isImage ? "Photo" : "Document",
                  name: att.name,
                  uploadedAt: new Date().toISOString()
                });
              }
            }
          }
        }

        // Convert the rest of HTML body to plain text
        if (bodyType === "html") {
          textBody = textBody
            .replace(/<style([\s\S]*?)<\/style>/gi, '')
            .replace(/<script([\s\S]*?)<\/script>/gi, '')
            .replace(/<\/div>/ig, '\n')
            .replace(/<\/li>/ig, '\n')
            .replace(/<p[^>]*>/gi, '\n')
            .replace(/<br\s*\/?>/gi, '\n')
            .replace(/<[^>]+>/g, '')
            .replace(/&nbsp;/g, ' ')
            .replace(/&amp;/g, '&')
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>')
            .trim();
        }

        // Update inquiry in Firestore
        const updates = {};
        if (mediaItems.length > 0) {
          updates.media = mediaItems;
        }
        if (textBody && textBody !== inq.message) {
          updates.message = textBody;
        }

        if (Object.keys(updates).length > 0) {
          await db.collection("brooks_inquiries").doc(inq.id).update(updates);
          updatedList.push({ id: inq.id, fromName: inq.fromName, attachmentsCount: mediaItems.length, messageUpdated: !!updates.message });
        }
      } catch (inqError) {
        logger.error(`Failed to retrieve attachments for inquiry ${inq.id}:`, inqError.message);
      }
    }

    return res.status(200).json({ message: "Retroactive attachment sync completed.", updated: updatedList });
  } catch (error) {
    logger.error("Retroactive sync error:", error);
    return res.status(500).send(`Error: ${error.message}`);
  }
});

exports.unbundleInfoInquiries = onRequest({
  region: "europe-west1",
  cors: true,
  timeoutSeconds: 300,
  memory: "512MiB",
  secrets: ["GEMINI_API_KEY", "MICROSOFT_CLIENT_ID", "MICROSOFT_CLIENT_SECRET", "MICROSOFT_TENANT_ID", "MICROSOFT_EMAIL_SENDER"]
}, async (req, res) => {
  try {
    const db = admin.firestore();
    const snap = await db.collection("brooks_inquiries").orderBy("createdAt", "desc").limit(100).get();
    
    let unbundledCount = 0;
    const createdCards = [];

    const yearSuffix = new Date().getFullYear().toString().slice(-2);
    const prefix = `INQ${yearSuffix}-`;

    let syncNextNum = 1;
    try {
      const highestInqSnap = await db.collection("brooks_inquiries")
        .where("inquiryNumber", ">=", prefix)
        .where("inquiryNumber", "<", prefix + "\uf8ff")
        .orderBy("inquiryNumber", "desc")
        .limit(1)
        .get();

      if (!highestInqSnap.empty) {
        const highestId = highestInqSnap.docs[0].data().inquiryNumber;
        const parts = highestId.split('-');
        if (parts.length === 2) {
           const numPart = parseInt(parts[1], 10);
           if (!isNaN(numPart)) syncNextNum = numPart + 1;
        }
      }
    } catch (err) {}

    for (const doc of snap.docs) {
      const data = doc.data();
      const logs = data.logs || [];
      if (logs.length <= 1) continue;

      const remainingLogs = [logs[0]];
      let isDocModified = false;

      for (let i = 1; i < logs.length; i++) {
        const log = logs[i];
        const notes = log.notes || "";
        
        // Check if log contains an inbound email or reply
        const isReceivedEmail = notes.includes("[Email Sync]") || notes.includes("[Webhook]") || notes.includes("Received reply");
        
        // Extract Subject if present
        const subjectMatch = notes.match(/Subject:\s*"([^"]+)"/i) || notes.match(/Subject:\s*([^\n]+)/i);
        const logSubject = subjectMatch ? subjectMatch[1].trim() : null;

        // If it's a distinct forwarded email log or mentions Taycan/Grover/different subject, unbundle it into a new Inquiry Card!
        if (isReceivedEmail && (logSubject || notes.toLowerCase().includes("taycan") || notes.toLowerCase().includes("grover"))) {
          const cleanSubj = (logSubject || data.subject || "Forwarded Inquiry").replace(/^(fwd|fw|re):\s*/i, '').trim();

          const textToClassify = `${cleanSubj} ${notes}`.toLowerCase();
          let targetEntity = "ent_porsche";
          if (textToClassify.includes("trimming") || textToClassify.includes("retrim") || textToClassify.includes("leather") || textToClassify.includes("upholstery")) {
            targetEntity = "ent_trimming";
          } else if (textToClassify.includes("audi") || textToClassify.includes("vw") || textToClassify.includes("volkswagen")) {
            targetEntity = "ent_audi";
          } else if (textToClassify.includes("porsche") || textToClassify.includes("taycan") || textToClassify.includes("911")) {
            targetEntity = textToClassify.includes("trimming") ? "ent_trimming" : "ent_porsche";
          }

          let derivedName = data.fromName || "Unknown Sender";
          if (cleanSubj && !cleanSubj.toLowerCase().includes("brookspeed")) {
            derivedName = cleanSubj;
          }

          const generatedInquiryNumber = `${prefix}${String(syncNextNum).padStart(5, '0')}`;
          syncNextNum++;

          const newInquiryDoc = {
            createdAt: log.timestamp || new Date().toISOString(),
            inquiryNumber: generatedInquiryNumber,
            subject: cleanSubj,
            fromName: derivedName,
            fromContact: data.fromContact || data.fromEmail || "No Email",
            fromEmail: data.fromEmail || null,
            fromPhone: data.fromPhone || null,
            message: notes,
            takenByUserId: "system",
            status: "New Requests",
            actionStatus: "New Mail",
            hasNewReply: true,
            entityId: targetEntity,
            media: data.media || [],
            logs: [
              {
                id: crypto.randomUUID(),
                timestamp: log.timestamp || new Date().toISOString(),
                userId: "system",
                actionType: "Unbundled",
                notes: `[Unbundled] Separated from Inquiry ${data.inquiryNumber || doc.id}.\n${notes}`
              }
            ]
          };

          const newDocRef = await db.collection("brooks_inquiries").add(newInquiryDoc);
          createdCards.push({ id: newDocRef.id, inquiryNumber: generatedInquiryNumber, subject: cleanSubj, entityId: targetEntity });
          unbundledCount++;
          isDocModified = true;
        } else {
          remainingLogs.push(log);
        }
      }

      if (isDocModified) {
        await doc.ref.update({ logs: remainingLogs });
      }
    }

    return res.status(200).json({
      success: true,
      message: `Successfully unbundled ${unbundledCount} inquiries into separate Inquiry Cards.`,
      createdCards
    });
  } catch (error) {
    logger.error("Unbundle inquiries error:", error);
    return res.status(500).send(`Error: ${error.message}`);
  }
});

exports.rethreadMisroutedInquiries = onRequest({
  region: "europe-west1",
  cors: true,
  timeoutSeconds: 300,
  memory: "512MiB",
}, async (req, res) => {
  try {
    const db = admin.firestore();
    const snap = await db.collection("brooks_inquiries").orderBy("createdAt", "desc").limit(300).get();
    
    let rethreadedCount = 0;
    const details = [];

    for (const doc of snap.docs) {
      const data = doc.data();
      const docId = doc.id;
      const ownInqNum = (data.inquiryNumber || docId).toUpperCase();
      const subject = data.subject || "";
      const message = data.message || "";

      // Check if this inquiry card references a DIFFERENT inquiry number in its subject or message
      const targetMatch = await findInquiryBySubjectOrRef(db, subject, message);
      if (targetMatch && targetMatch.id !== docId && (targetMatch.data.inquiryNumber || targetMatch.id).toUpperCase() !== ownInqNum) {
        const targetId = targetMatch.id;
        const targetData = targetMatch.data;
        const targetInqNum = targetData.inquiryNumber || targetId;

        logger.info(`Found misrouted inquiry card ${ownInqNum} (${docId}) referencing target ${targetInqNum} (${targetId})`);

        // Create log entry to move into target parent inquiry
        const newLog = {
          id: crypto.randomUUID(),
          timestamp: data.createdAt || new Date().toISOString(),
          userId: 'system',
          actionType: 'Customer Reply',
          notes: `[Re-threaded from ${ownInqNum}]\nFrom: ${data.fromName || data.fromEmail || 'Customer'}\nSubject: "${subject}"\n${message}`
        };

        const targetLogs = targetData.logs || [];
        // Avoid duplicate log if already attached
        if (!targetLogs.some(l => l.notes && l.notes.includes(docId))) {
          targetLogs.push(newLog);

          await db.collection("brooks_inquiries").doc(targetId).update({
            logs: targetLogs,
            hasNewReply: true,
            status: "Our Action",
            actionStatus: "Email Responded"
          });
        }

        // Delete the duplicate misrouted inquiry doc
        await db.collection("brooks_inquiries").doc(docId).delete();

        rethreadedCount++;
        details.push({
          removedInquiry: ownInqNum,
          mergedInto: targetInqNum,
          subject: subject
        });
      }
    }

    return res.status(200).json({
      success: true,
      message: `Successfully re-threaded and cleaned up ${rethreadedCount} duplicate inquiry cards.`,
      rethreadedCount,
      details
    });
  } catch (error) {
    logger.error("Error in rethreadMisroutedInquiries:", error);
    return res.status(500).json({ success: false, error: error.message });
  }
});
