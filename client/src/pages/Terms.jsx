import { Link } from 'react-router-dom';

export default function Terms() {
  return (
    <main className="legal-page">
      <div className="legal-wrap">
        <Link className="legal-back" to="/">← Back to Settlr Space</Link>
        <p className="legal-eyebrow">SETTLR SPACE · LEGAL</p>
        <h1>Terms of Service</h1>
        <p className="legal-updated">Effective date: 24 December 2026</p>
        <p className="legal-lead">By accessing or using Settlr Space, you agree to these terms. If you do not agree, please do not use the service.</p>
        <section><h2>1. The service</h2><p>Settlr Space provides tools to record and organize personal expenses, shared trip expenses, budgets, income, investments, goals and related calculations. Features may change, be unavailable or be discontinued as the service develops.</p></section>
        <section><h2>2. Accounts and security</h2><p>You are responsible for providing accurate account information, keeping your sign-in credentials secure and activity carried out through your account. Notify us if you believe your account has been accessed without permission.</p></section>
        <section><h2>3. Your information and shared trips</h2><p>You retain responsibility for the information you enter. You must have the right to enter and share it. Information added to a shared trip may be visible to its other members. Do not enter another person's sensitive information without an appropriate reason and permission.</p></section>
        <section><h2>4. Acceptable use</h2><p>You agree not to misuse the service, attempt to access another user's account or data, interfere with its operation, upload unlawful content, or use the service in a way that violates applicable law.</p></section>
        <section><h2>5. Calculations and no financial advice</h2><p>Settlr is an organizational and calculation tool, not a bank, payment processor, investment adviser, tax adviser or financial institution. Figures depend on the information entered by users and may contain errors. Check important calculations independently. Nothing in the app is a recommendation to buy, sell or hold a financial product.</p></section>
        <section><h2>6. Availability and data</h2><p>The service is provided on an as-available basis. We do not guarantee uninterrupted access or that data will never be lost. You are encouraged to use the data export feature in account settings to keep your own backup.</p></section>
        <section><h2>7. Suspension or termination</h2><p>We may restrict or suspend access where reasonably necessary to protect the service, users or comply with law. You may stop using the service at any time. To request account deletion, contact <a href="mailto:saiyamkumar08@gmail.com">saiyamkumar08@gmail.com</a>.</p></section>
        <section><h2>8. Changes and contact</h2><p>We may update these terms as the service changes. Continued use after updated terms are posted means you accept the updated terms. Questions can be sent to <a href="mailto:saiyamkumar08@gmail.com">saiyamkumar08@gmail.com</a>.</p></section>
        <footer className="legal-footer"><Link to="/privacy">Privacy Policy</Link><span>© 2026 Settlr Space</span></footer>
      </div>
    </main>
  );
}
