/**
 * Triggers dual signup emails via /api/auth/signup-notify:
 *  1. Confirmation / welcome email to the new user
 *  2. Admin notification email to BeeYield (info@beeyield.com + configured admin)
 *
 * Fire-and-forget (uses keepalive so it completes even across redirects) and
 * never throws or blocks the signup flow.
 */

export interface SignupEmailNotificationPayload {
  email: string;
  fullName?: string;
  phone?: string;
  country?: string;
  source?: 'beeyield' | 'shop' | 'ceba' | 'google_oauth' | string;
  emailConfirmed?: boolean;
}

export async function notifySignupEmails(
  payload: SignupEmailNotificationPayload
): Promise<void> {
  const email = (payload.email || '').trim().toLowerCase();
  if (!email) return;

  try {
    await fetch('/api/auth/signup-notify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({
        email,
        full_name: payload.fullName?.trim() || '',
        phone: payload.phone?.trim() || '',
        country: payload.country?.trim() || '',
        source: payload.source || 'beeyield',
        email_confirmed: Boolean(payload.emailConfirmed),
      }),
    });
  } catch (err) {
    console.warn('[SignupNotify] Failed to dispatch signup emails:', err);
  }
}
