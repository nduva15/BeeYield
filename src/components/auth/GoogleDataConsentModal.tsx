import React from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  ExternalLink,
  Image as ImageIcon,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  User as UserIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';

export interface GoogleDataConsentModalProps {
  open: boolean;
  name: string;
  email: string;
  avatarUrl?: string | null;
  busy?: boolean;
  onAllow: () => void;
  onCancel: () => void;
}

/**
 * Post-Google-Sign-Up Data Access Consent Pop-Up
 * Transparently discloses the exact Google Account fields shared with BeeYield
 * (name, email address, and profile picture), confirms Google never shares the
 * user's password, links to BeeYield's Privacy Policy & Terms, and lets users
 * approve or cancel before entering the platform.
 */
export const GoogleDataConsentModal: React.FC<GoogleDataConsentModalProps> = ({
  open,
  name,
  email,
  avatarUrl,
  busy = false,
  onAllow,
  onCancel,
}) => {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="google-consent-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4"
    >
      <div className="w-full max-w-md rounded-3xl border border-neutral-200 bg-white shadow-2xl overflow-hidden">
        {/* Top Brand Header */}
        <div className="px-6 pt-6 pb-4 border-b border-neutral-100 bg-[#FFF9F0]/70">
          <div className="flex items-center gap-3 mb-3">
            <div className="w-11 h-11 rounded-2xl bg-beeyield-green/10 border border-beeyield-green/20 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-6 h-6 text-beeyield-green" />
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-beeyield-green">
                Google Account Data Access
              </p>
              <h2
                id="google-consent-title"
                className="text-lg font-bold text-neutral-900 leading-tight"
              >
                Allow BeeYield to access your Google info?
              </h2>
            </div>
          </div>

          {/* Signed-in Google Account Preview */}
          <div className="flex items-center gap-3 rounded-2xl border border-neutral-200 bg-white px-3.5 py-2.5">
            {avatarUrl ? (
              <img
                src={avatarUrl}
                alt={name || email}
                className="w-9 h-9 rounded-full object-cover border border-neutral-200 shrink-0"
                referrerPolicy="no-referrer"
              />
            ) : (
              <div className="w-9 h-9 rounded-full bg-beeyield-green/15 text-beeyield-green font-bold text-sm flex items-center justify-center shrink-0">
                {(name || email || 'U').charAt(0).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <p className="text-sm font-bold text-neutral-900 truncate">
                {name || 'Google Account'}
              </p>
              <p className="text-xs text-neutral-500 truncate">{email}</p>
            </div>
          </div>
        </div>

        {/* Requested Data & Disclosures */}
        <div className="px-6 py-5 space-y-4 text-xs text-neutral-700">
          <p className="leading-relaxed">
            To create and personalize your BeeYield account, Google will share
            only the following basic profile information with{' '}
            <span className="font-bold text-neutral-900">BeeYield</span>:
          </p>

          <ul className="space-y-2 rounded-2xl border border-neutral-200 bg-neutral-50/70 p-3.5">
            <li className="flex items-start gap-2.5">
              <UserIcon className="w-4 h-4 text-beeyield-green shrink-0 mt-0.5" />
              <span>
                <strong className="text-neutral-900">Your name</strong> — to set up your beekeeper or buyer profile.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <Mail className="w-4 h-4 text-beeyield-green shrink-0 mt-0.5" />
              <span>
                <strong className="text-neutral-900">Your email address</strong> — for sign-in, hive alerts, and order receipts.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <ImageIcon className="w-4 h-4 text-beeyield-green shrink-0 mt-0.5" />
              <span>
                <strong className="text-neutral-900">Your profile picture</strong> — to display on your BeeYield account.
              </span>
            </li>
          </ul>

          <div className="flex items-start gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-emerald-900">
            <Lock className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              <strong>Google never shares your Google Account password</strong> with BeeYield.
              You can stop sharing your Google Account data with BeeYield at any time in your{' '}
              <a
                href="https://myaccount.google.com/connections"
                target="_blank"
                rel="noreferrer"
                className="underline font-semibold inline-flex items-center gap-0.5 hover:text-emerald-700"
              >
                Google Account settings
                <ExternalLink className="w-3 h-3" />
              </a>
              .
            </p>
          </div>

          <p className="text-[11px] text-neutral-500 leading-relaxed">
            By clicking <strong>Allow &amp; Continue</strong>, you confirm you have reviewed BeeYield&apos;s{' '}
            <Link to="/privacy" target="_blank" rel="noopener noreferrer" className="text-beeyield-green underline font-semibold">
              Privacy Policy
            </Link>{' '}
            and{' '}
            <Link to="/terms" target="_blank" rel="noopener noreferrer" className="text-beeyield-green underline font-semibold">
              Terms of Service
            </Link>{' '}
            explaining how your data is used and protected.
          </p>
        </div>

        {/* Action Buttons */}
        <div className="px-6 pb-6 pt-2 flex flex-col-reverse sm:flex-row gap-2.5">
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={onCancel}
            className="flex-1 rounded-xl border-neutral-300 text-neutral-700 hover:bg-neutral-100 font-semibold"
          >
            Cancel
          </Button>
          <Button
            type="button"
            disabled={busy}
            onClick={onAllow}
            className="flex-1 rounded-xl bg-beeyield-green hover:bg-beeyield-green-dark text-white font-bold gap-1.5"
          >
            {busy ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Saving...</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-4 h-4" />
                <span>Allow &amp; Continue</span>
              </>
            )}
          </Button>
        </div>
      </div>
    </div>
  );
};

export default GoogleDataConsentModal;
