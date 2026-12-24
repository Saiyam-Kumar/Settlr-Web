import { Link } from 'react-router-dom';

export default function Privacy() {
  return (
    <main className="legal-page">
      <div className="legal-wrap">
        <Link className="legal-back" to="/">← Back to Settlr Space</Link>
        <p className="legal-eyebrow">SETTLR SPACE · LEGAL</p>
        <h1>Privacy Policy</h1>
        <p className="legal-updated">Effective date: 24 December 2026</p>
        <p className="legal-lead">This policy explains what information Settlr Space handles when you create an account and use its expense, budgeting and money-tracking features.</p>
        <section><h2>1. Information we collect</h2>
          <p><strong>Account information:</strong> your name and email address. If you sign in with Google, we receive the basic profile information Google shares for sign-in, such as your name, email address and profile photo, along with a Google account identifier. Settlr does not request access to Gmail, Google Drive or Google Calendar.</p>
          <p><strong>Information you enter:</strong> expenses, income, budgets, recurring entries, trip names, participant names, expense splits, settlements, investment records, goals, liabilities, preferences and other information you choose to save in the app.</p>
          <p><strong>Authentication information:</strong> for password-based accounts, we store a password hash rather than your readable password. When you sign in, the service uses an authentication cookie to keep you signed in.</p>
        </section>
        <section><h2>2. How we use information</h2><p>We use this information to create and secure your account, provide the app's features, associate records with your account, calculate balances and summaries, allow you to export your records, troubleshoot issues and protect the service against abuse.</p></section>
        <section><h2>3. Where information is stored and shared</h2><p>Account and app data are stored in the application's database infrastructure. The app is hosted using Vercel (frontend) and Render (backend), and is designed to use MongoDB Atlas for database storage. These providers process information as needed to host and operate the service.</p><p>Information in a shared trip, including trip activity and participant names, may be visible to other people who are members of that trip. Do not add information to a shared trip unless you are comfortable sharing it with its participants.</p><p>We do not sell your personal information. We do not use your Google account to access other Google services.</p></section>
        <section><h2>4. Cookies and security</h2><p>Settlr uses an HTTP-only authentication cookie to maintain your signed-in session. The server is configured to use a secure cookie in production. We apply measures such as password hashing, authenticated access checks and request limits, but no internet service can guarantee absolute security.</p></section>
        <section><h2>5. Data export, retention and deletion</h2><p>The account settings include a feature to download an export of your Settlr data. We retain account and app records while they are needed to provide the service and maintain the database. The current app does not provide a self-service account deletion control. To request account and associated data deletion, contact <a href="mailto:saiyamkumar08@gmail.com">saiyamkumar08@gmail.com</a> from your account email. We may ask for reasonable information to verify the request.</p></section>
        <section><h2>6. Children's privacy</h2><p>Settlr Space is not intended for children under 13, and we do not knowingly seek to collect personal information from children under 13.</p></section>
        <section><h2>7. Changes to this policy</h2><p>We may update this policy as the service changes. The effective date above indicates when this version was last updated. Continued use after an update means the updated policy will apply to future use.</p></section>
        <section><h2>8. Contact</h2><p>For privacy questions or data requests, contact <a href="mailto:saiyamkumar08@gmail.com">saiyamkumar08@gmail.com</a>.</p></section>
        <footer className="legal-footer"><Link to="/terms">Terms of Service</Link><span>© 2026 Settlr Space</span></footer>
      </div>
    </main>
  );
}
