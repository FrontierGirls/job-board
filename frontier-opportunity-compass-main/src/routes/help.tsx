import { createFileRoute, Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { ContactCard, InfoPage, InfoSection } from "@/components/app/info-page";

export const Route = createFileRoute("/help")({
  head: () => ({ meta: [{ title: "Help and support — Frontier Jobs" }] }),
  component: HelpPage,
});

function Question({ q, children }: { q: string; children: ReactNode }) {
  return (
    <details className="group rounded-2xl border bg-card px-5 py-4 shadow-card open:border-ink/30">
      <summary className="cursor-pointer list-none rounded font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink">
        <span className="flex items-center justify-between gap-3">
          {q}
          <span
            aria-hidden
            className="text-xl leading-none text-muted-foreground transition-transform duration-300 group-open:rotate-45"
          >
            +
          </span>
        </span>
      </summary>
      <div className="mt-3 space-y-2 text-[0.95rem] leading-[1.7] text-ink/85">{children}</div>
    </details>
  );
}

const inline =
  "rounded font-medium underline underline-offset-4 hover:text-ink/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink";

function HelpPage() {
  return (
    <InfoPage
      title="Help and support"
      intro="Quick answers about using Frontier Jobs. If you cannot find what you need, contact the Frontier team."
    >
      <InfoSection id="using" title="Using the board">
        <div className="space-y-3">
          <Question q="Where do the roles come from?">
            <p>
              Roles are found every day on employers' career sites and trusted job boards, then
              checked by a person on the Frontier team before they appear here. Nothing is published
              automatically.
            </p>
          </Question>
          <Question q="What does “Most relevant” mean?">
            <p>
              Roles are ordered by how closely they fit the fellowship: the type of role, its level,
              the experience it asks for, the skills from your training, the location and whether it
              is open to people in the UK. You can also choose Newest or Closing soonest.
            </p>
          </Question>
          <Question q="How do I track an application?">
            <p>
              <strong>Apply</strong> opens the employer's own page in a new tab. Applying there does
              not tell us anything. When you have actually submitted an application, open the role
              and press <strong>I've applied</strong>. It then appears in{" "}
              <Link to="/jobs" search={{ tab: "applied" }} className={inline}>
                My applications
              </Link>
              , where you can update it to Interviewing, Offer or Unsuccessful. The Frontier team
              can see roles you are interviewing for so they can help you prepare.
            </p>
          </Question>
          <Question q="How do I save a role for later?">
            <p>
              Press the bookmark on any role. Saved roles are listed under{" "}
              <Link to="/jobs" search={{ tab: "saved" }} className={inline}>
                Saved
              </Link>
              , even after a role closes.
            </p>
          </Question>
          <Question q="Can I see only the kinds of roles I want?">
            <p>
              Yes. Choose your categories, locations and work arrangements under{" "}
              <Link to="/account" hash="preferences" className={inline}>
                Job preferences
              </Link>
              . Matching roles are shown first, and <strong>My preferences</strong> on the board
              shows only those.
            </p>
          </Question>
          <Question q="A link is broken or a role has closed">
            <p>
              Open the role and choose <strong>Report a problem with this role</strong>. The
              Frontier team checks every report.
            </p>
          </Question>
          <Question q="What do the pay and location details mean?">
            <p>
              Pay is shown as the advert states it, including its period: a contract paying £600 a
              day shows “£600 per day”. When an advert lists many places, the card shows the main
              one and “+ more”; open the role to see them all. Always check the employer's advert
              before applying.
            </p>
          </Question>
        </div>
      </InfoSection>

      <InfoSection id="account" title="Your account">
        <div className="space-y-3">
          <Question q="I forgot my password">
            <p>
              Use{" "}
              <Link to="/forgot-password" className={inline}>
                Forgot password
              </Link>{" "}
              on the sign-in page. If the email does not arrive, check your spam folder, then
              contact us and we can send you a reset link.
            </p>
          </Question>
          <Question q="I cannot sign in">
            <p>
              Frontier Jobs is for invited Fellows only. If your invitation has expired or your
              access has been turned off, contact the Frontier team.
            </p>
          </Question>
          <Question q="How do I change my name or password?">
            <p>
              On your{" "}
              <Link to="/account" className={inline}>
                Account
              </Link>{" "}
              page.
            </p>
          </Question>
        </div>
      </InfoSection>

      <InfoSection id="accessibility" title="Accessibility">
        <p>
          The site can be used with a keyboard and a screen reader, works on phones and supports
          browser zoom. If anything is hard to use, tell us what happened and on which page, and we
          will fix it or send you the information another way.
        </p>
      </InfoSection>

      <InfoSection id="contact" title="Contact us">
        <ContactCard purpose="Questions about roles, your account, accessibility or your data." />
        <p className="text-sm text-muted-foreground">
          How we handle your information is explained on the{" "}
          <Link to="/privacy" className={inline}>
            Privacy
          </Link>{" "}
          page.
        </p>
      </InfoSection>
    </InfoPage>
  );
}
