import { createFileRoute, Link } from "@tanstack/react-router";

import { ContactCard, InfoPage, InfoSection } from "@/components/app/info-page";

export const Route = createFileRoute("/privacy")({
  head: () => ({ meta: [{ title: "Privacy — Frontier Jobs" }] }),
  component: PrivacyPage,
});

// Describes what the software actually stores and who can see it. The programme team should
// review it (with any legal wording they need, such as retention periods) before launch.
function PrivacyPage() {
  return (
    <InfoPage
      title="Privacy"
      intro="What Frontier Jobs stores about you, who can see it and the choices you have. Frontier Jobs is run by the Women into Frontier Tech programme team."
    >
      <InfoSection id="stored" title="What we store">
        <ul className="list-disc space-y-2 pl-5">
          <li>
            <strong>Your account:</strong> your email address, the name you give, whether you are a
            Fellow or an administrator, whether your access is on, and when you were invited and
            last signed in.
          </li>
          <li>
            <strong>What you do on the board:</strong> roles you save, roles you mark as applied and
            the stage you record (Interviewing, Offer, Unsuccessful), your job preferences, feedback
            you give on roles, and problems you report.
          </li>
        </ul>
        <p>
          We do not store CVs or applications. Applying happens on the employer's own site, under
          their privacy policy; we do not share your details with employers.
        </p>
      </InfoSection>

      <InfoSection id="who" title="Who can see it">
        <ul className="list-disc space-y-2 pl-5">
          <li>
            Your saved roles, preferences and feedback are visible only to you. Other Fellows never
            see anything you do on the board.
          </li>
          <li>
            Programme administrators see totals (for example, how many applications led to an
            interview) to report on the programme. They do not see a list of what you saved or
            applied for.
          </li>
          <li>
            When you set a role to <strong>Interviewing</strong>, administrators can see your name,
            email address and that role, so the team can support you. Change the stage or remove the
            application and it no longer appears to them.
          </li>
          <li>
            Administrators can see your name, email address and access status in order to manage
            accounts. When you report a problem with a role, they see what is wrong but not who
            reported it.
          </li>
        </ul>
      </InfoSection>

      <InfoSection id="services" title="Services we use">
        <p>
          Accounts and data are held with Supabase (database and sign-in) and the site is hosted on
          Vercel. Pages load the Inter typeface from Google Fonts, which means your browser's IP
          address is sent to Google when a page opens. There are no advertising or analytics
          trackers.
        </p>
        <p>
          Your browser keeps you signed in by storing a sign-in token on your device. Signing out
          removes it.
        </p>
      </InfoSection>

      <InfoSection id="choices" title="Your choices">
        <ul className="list-disc space-y-2 pl-5">
          <li>
            Remove saved roles and applications, and change your preferences, at any time on the
            board and your{" "}
            <Link
              to="/account"
              className="rounded font-medium underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
            >
              Account
            </Link>{" "}
            page.
          </li>
          <li>
            Ask us for a copy of your information, to correct it, or to delete your account. When an
            account is deleted, your email address, saved roles, applications, preferences and
            feedback are removed. Problem reports you made are kept without your name.
          </li>
        </ul>
      </InfoSection>

      <InfoSection id="contact" title="Questions about your data">
        <ContactCard purpose="Ask about your information, or ask for a copy or deletion." />
      </InfoSection>
    </InfoPage>
  );
}
