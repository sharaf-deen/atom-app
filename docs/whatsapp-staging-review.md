# WhatsApp review rehearsal

Staging only. Confirm the configured phone ID belongs to Meta's test sender, and use only a verified staff test recipient. Never migrate reception. Store WA_ACCESS_TOKEN in Vercel Staging only, redeploy, and check the messages subscription and callback https://atom-app-staging.vercel.app/api/webhooks/whatsapp before recording.

Use synthetic data and hide credentials, phone numbers and unrelated chats. Open /admin/prospects/whatsapp as authorised staff. From the test recipient send “Can I try a beginner class?” to the test sender. Refresh the inbox, open that conversation, type “Yes. Which day works for you?” and confirm once. Show receipt on WhatsApp and refresh the thread to check the delivery event. API acceptance alone is insufficient. Stop if delivery is uncertain. Do not retry blindly.

Record only if the real round trip succeeds. This walkthrough covers messaging only, not account management.