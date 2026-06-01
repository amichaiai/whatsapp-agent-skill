export const metadata = {
  title: 'WhatsApp Agent · AI Master',
  description: 'WhatsApp scheduling bot powered by Gemini + Maton'
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="he" dir="rtl">
      <body>{children}</body>
    </html>
  );
}
