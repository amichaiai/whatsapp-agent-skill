export default function Page() {
  return (
    <main style={{ fontFamily: 'system-ui', padding: '2rem', maxWidth: 720, margin: '0 auto', direction: 'rtl' }}>
      <h1>סוכן WhatsApp · AI Master</h1>
      <p>השירות פעיל. ה-webhook מקבל הודעות בכתובת:</p>
      <pre style={{ background: '#f5f5f5', padding: '1rem', borderRadius: 8 }}>
        POST /api/whatsapp/webhook
      </pre>
      <p>לבדיקה — שלח הודעת WhatsApp למספר העסקי שמחובר ל-Kapso.</p>
    </main>
  );
}
