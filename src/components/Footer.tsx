import { QuickLink as Link } from "./QuickLink";
import { MessageSquare, Phone, MapPin } from "lucide-react";
import Logo from "@/assets/Logo.png";
import { Newsletter } from "@/components/Newsletter";

const FacebookIcon = ({ className }: { className?: string }) => (
  <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}><path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z"/></svg>
);
const InstagramIcon = ({ className }: { className?: string }) => (
  <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}><rect width="20" height="20" x="2" y="2" rx="5" ry="5"/><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"/><line x1="17.5" x2="17.51" y1="6.5" y2="6.5"/></svg>
);
const ThreadsIcon = ({ className }: { className?: string }) => (
  <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true"><path d="M19 12c0-4.97-3.13-9-7-9s-7 4.03-7 9 3.13 9 7 9c2.5 0 4.65-1.1 5.95-2.8"/><path d="M15.5 11.5c0-2-1.4-3.5-3.5-3.5-1.6 0-2.9.8-3.4 2"/><path d="M15.5 11.5c0 2.2-1.3 4-3.5 4-1.4 0-2.5-.8-2.5-2s1.1-2 2.7-2c1.9 0 3.3.9 3.3 2.5 0 1.4-.6 2.5-1.5 3.1"/></svg>
);
const LinkedinIcon = ({ className }: { className?: string }) => (
  <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}><path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z"/><rect width="4" height="12" x="2" y="9"/><circle cx="4" cy="4" r="2"/></svg>
);

const Footer = () => {
  return (
    <footer className="border-t border-neutral-200 bg-[#FAFAF8] overflow-x-clip">
      <div className="container mx-auto px-4 sm:px-6 py-8 sm:py-10 lg:py-12">
        <div className="grid gap-8 sm:gap-10 grid-cols-1 sm:grid-cols-2 lg:grid-cols-12">
          {/* Logo & Tagline */}
          <div className="space-y-3 sm:space-y-4 text-center sm:text-left lg:col-span-3">
            <div className="flex items-center space-x-2 justify-center sm:justify-start">
              <img
                src={Logo}
                alt="BeeYield logo: precision pollination and traceable raw honey"
                width={32}
                height={32}
                loading="lazy"
                decoding="async"
                className="h-8 w-8 object-contain"
              />
              <span className="text-lg sm:text-xl font-bold text-neutral-900">BeeYield</span>
            </div>
            <p className="text-sm text-neutral-600 max-w-xs mx-auto sm:mx-0">
              Your partner in pollination.
            </p>
            <div className="flex items-center gap-2 justify-center sm:justify-start pt-1 sm:pt-2">
              <a
                href="https://www.facebook.com/share/1LghmZd2Jb/"
                target="_blank"
                rel="noopener noreferrer"
                title="Facebook"
                aria-label="Visit BeeYield on Facebook"
                className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-neutral-200 bg-white text-neutral-600 hover:text-beeyield-green hover:border-beeyield-green/40 hover:bg-beeyield-green/5 transition-colors"
              >
                <FacebookIcon className="h-4 w-4 sm:h-5 sm:w-5" />
              </a>
              <a
                href="https://www.instagram.com/beeyield_/"
                target="_blank"
                rel="noopener noreferrer"
                title="Instagram (@beeyield_)"
                aria-label="Visit BeeYield on Instagram"
                className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-neutral-200 bg-white text-neutral-600 hover:text-beeyield-green hover:border-beeyield-green/40 hover:bg-beeyield-green/5 transition-colors"
              >
                <InstagramIcon className="h-4 w-4 sm:h-5 sm:w-5" />
              </a>
              <a
                href="https://www.threads.com/@beeyield_"
                target="_blank"
                rel="noopener noreferrer"
                title="Threads (@beeyield_)"
                aria-label="Visit BeeYield on Threads"
                className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-neutral-200 bg-white text-neutral-600 hover:text-beeyield-green hover:border-beeyield-green/40 hover:bg-beeyield-green/5 transition-colors"
              >
                <ThreadsIcon className="h-4 w-4 sm:h-5 sm:w-5" />
              </a>
              <a
                href="https://www.linkedin.com/company/beeyield/"
                title="LinkedIn"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Visit BeeYield on LinkedIn"
                className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-neutral-200 bg-white text-neutral-600 hover:text-beeyield-green hover:border-beeyield-green/40 hover:bg-beeyield-green/5 transition-colors"
              >
                <LinkedinIcon className="h-4 w-4 sm:h-5 sm:w-5" />
              </a>
            </div>
          </div>

          {/* Pollination & Honey */}
          <nav aria-label="Footer pollination and honey" className="text-center sm:text-left lg:col-span-2">
            <h3 className="mb-3 sm:mb-4 text-xs sm:text-sm font-semibold text-neutral-900 uppercase tracking-wider">Pollination &amp; Honey</h3>
            <ul className="grid grid-cols-2 sm:grid-cols-1 gap-x-4 gap-y-1 sm:gap-y-2 text-sm max-w-xs mx-auto sm:mx-0">
              <li>
                <Link to="/pollination-services" className="inline-flex items-center justify-center sm:justify-start min-h-[40px] sm:min-h-0 text-neutral-600 hover:text-beeyield-green transition-colors">
                  Commercial Beehive Rental
                </Link>
              </li>
              <li>
                <Link to="/precision-pollination" className="inline-flex items-center justify-center sm:justify-start min-h-[40px] sm:min-h-0 text-neutral-600 hover:text-beeyield-green transition-colors">
                  Precision Pollination
                </Link>
              </li>
              <li>
                <Link to="/crops-we-pollinate" className="inline-flex items-center justify-center sm:justify-start min-h-[40px] sm:min-h-0 text-neutral-600 hover:text-beeyield-green transition-colors">
                  Crops We Pollinate
                </Link>
              </li>
              <li>
                <Link to="/in-land-pollination" className="inline-flex items-center justify-center sm:justify-start min-h-[40px] sm:min-h-0 text-neutral-600 hover:text-beeyield-green transition-colors">
                  In-Land Platform (PLIP)
                </Link>
              </li>
              <li>
                <Link to="/pollination-request" className="inline-flex items-center justify-center sm:justify-start min-h-[40px] sm:min-h-0 text-neutral-600 hover:text-beeyield-green transition-colors">
                  Request Pollination Plan
                </Link>
              </li>
              <li>
                <Link to="/honey" className="inline-flex items-center justify-center sm:justify-start min-h-[40px] sm:min-h-0 text-neutral-600 hover:text-beeyield-green transition-colors">
                  Traceable Raw Honey
                </Link>
              </li>
              <li>
                <Link to="/shop" className="inline-flex items-center justify-center sm:justify-start min-h-[40px] sm:min-h-0 text-neutral-600 hover:text-beeyield-green transition-colors">
                  Online Honey Shop
                </Link>
              </li>
              <li>
                <Link to="/traceability" className="inline-flex items-center justify-center sm:justify-start min-h-[40px] sm:min-h-0 text-neutral-600 hover:text-beeyield-green transition-colors">
                  HoneyTrace QR Verification
                </Link>
              </li>
            </ul>
          </nav>

          {/* Company & Research */}
          <nav aria-label="Footer company and resources" className="text-center sm:text-left lg:col-span-3">
            <h3 className="mb-3 sm:mb-4 text-xs sm:text-sm font-semibold text-neutral-900 uppercase tracking-wider">Company &amp; Research</h3>
            <ul className="grid grid-cols-2 gap-x-4 gap-y-1 sm:gap-y-2 text-sm max-w-sm mx-auto sm:mx-0">
              <li>
                <Link to="/technology" className="inline-flex items-center justify-center sm:justify-start min-h-[40px] sm:min-h-0 text-neutral-600 hover:text-beeyield-green transition-colors">
                  IoT &amp; Bee Health AI
                </Link>
              </li>
              <li>
                <Link to="/diseases" className="inline-flex items-center justify-center sm:justify-start min-h-[40px] sm:min-h-0 text-neutral-600 hover:text-beeyield-green transition-colors">
                  Bee Diseases &amp; IPM
                </Link>
              </li>
              <li>
                <Link to="/whatsapp" className="inline-flex items-center justify-center sm:justify-start min-h-[40px] sm:min-h-0 text-neutral-600 hover:text-beeyield-green transition-colors">
                  Ceba AI on WhatsApp
                </Link>
              </li>
              <li>
                <Link to="/blogs" className="inline-flex items-center justify-center sm:justify-start min-h-[40px] sm:min-h-0 text-neutral-600 hover:text-beeyield-green transition-colors">
                  Field Agronomy Blog
                </Link>
              </li>
              <li>
                <Link to="/about" className="inline-flex items-center justify-center sm:justify-start min-h-[40px] sm:min-h-0 text-neutral-600 hover:text-beeyield-green transition-colors">
                  About BeeYield
                </Link>
              </li>
              <li>
                <Link to="/team" className="inline-flex items-center justify-center sm:justify-start min-h-[40px] sm:min-h-0 text-neutral-600 hover:text-beeyield-green transition-colors">
                  Leadership Team
                </Link>
              </li>
              <li>
                <Link to="/impact" className="inline-flex items-center justify-center sm:justify-start min-h-[40px] sm:min-h-0 text-neutral-600 hover:text-beeyield-green transition-colors">
                  Impact Report
                </Link>
              </li>
              <li>
                <Link to="/esg" className="inline-flex items-center justify-center sm:justify-start min-h-[40px] sm:min-h-0 text-neutral-600 hover:text-beeyield-green transition-colors">
                  ESG &amp; UN SDGs
                </Link>
              </li>
              <li>
                <Link to="/panda-miti" className="inline-flex items-center justify-center sm:justify-start min-h-[40px] sm:min-h-0 text-neutral-600 hover:text-beeyield-green transition-colors">
                  Project Panda Miti
                </Link>
              </li>
              <li>
                <Link to="/partners" className="inline-flex items-center justify-center sm:justify-start min-h-[40px] sm:min-h-0 text-neutral-600 hover:text-beeyield-green transition-colors">
                  Partners &amp; Solutions
                </Link>
              </li>
              <li>
                <Link to="/media" className="inline-flex items-center justify-center sm:justify-start min-h-[40px] sm:min-h-0 text-neutral-600 hover:text-beeyield-green transition-colors">
                  Field Dispatches
                </Link>
              </li>
              <li>
                <Link to="/careers" className="inline-flex items-center justify-center sm:justify-start min-h-[40px] sm:min-h-0 text-neutral-600 hover:text-beeyield-green transition-colors">
                  BeeYield Careers
                </Link>
              </li>
              <li>
                <Link to="/contact" className="inline-flex items-center justify-center sm:justify-start min-h-[40px] sm:min-h-0 text-neutral-600 hover:text-beeyield-green transition-colors">
                  Contact BeeYield
                </Link>
              </li>
            </ul>
          </nav>

          {/* Contact & Location */}
          <div className="text-center sm:text-left min-w-0 lg:col-span-2">
            <h3 className="mb-3 sm:mb-4 text-xs sm:text-sm font-semibold text-neutral-900 uppercase tracking-wider">Contact &amp; Location</h3>
            <ul className="flex flex-col items-center sm:items-start gap-2 sm:gap-3 text-sm">
              <li className="flex items-center justify-center sm:justify-start gap-2 text-neutral-600 min-w-0">
                <MessageSquare className="h-4 w-4 shrink-0 text-beeyield-green" />
                <a href="mailto:info@beeyield.com" className="inline-flex items-center min-h-[40px] sm:min-h-0 hover:text-beeyield-green transition-colors break-all">info@beeyield.com</a>
              </li>
              <li className="flex items-center justify-center sm:justify-start gap-2 text-neutral-600 min-w-0">
                <Phone className="h-4 w-4 shrink-0 text-beeyield-green" />
                <a href="tel:+254742004187" className="inline-flex items-center min-h-[40px] sm:min-h-0 hover:text-beeyield-green transition-colors">+254 742 004 187</a>
              </li>
              <li className="flex items-center justify-center sm:justify-start gap-2 text-neutral-600 min-w-0">
                <MapPin className="h-4 w-4 shrink-0 text-beeyield-green" />
                <span>Kibwezi, Makueni County, Kenya</span>
              </li>
            </ul>
          </div>

          {/* Stay Connected / Newsletter */}
          <div className="text-center sm:text-left min-w-0 lg:col-span-2">
            <h3 className="mb-3 sm:mb-4 text-xs sm:text-sm font-semibold text-neutral-900 uppercase tracking-wider">Stay Updated</h3>
            <Newsletter />
          </div>
        </div>

        <div className="mt-8 border-t border-neutral-200 pt-5 sm:pt-6 flex flex-col sm:flex-row justify-between items-center gap-3 sm:gap-4 text-xs sm:text-sm text-neutral-600">
          <p>&copy; {new Date().getFullYear()} BeeYield. All rights reserved.</p>
          <nav aria-label="Legal and trust" className="flex flex-wrap justify-center gap-x-5 gap-y-1">
            <Link to="/is-beeyield-legit" className="inline-flex items-center min-h-[40px] sm:min-h-0 hover:text-beeyield-green transition-colors">Is BeeYield Legit?</Link>
            <Link to="/reviews" className="inline-flex items-center min-h-[40px] sm:min-h-0 hover:text-beeyield-green transition-colors">Reviews &amp; Proof</Link>
            <Link to="/research/methodology" className="inline-flex items-center min-h-[40px] sm:min-h-0 hover:text-beeyield-green transition-colors">Research Methodology</Link>
            <Link to="/security-and-data" className="inline-flex items-center min-h-[40px] sm:min-h-0 hover:text-beeyield-green transition-colors">Security &amp; Data</Link>
            <Link to="/cancel-and-refunds" className="inline-flex items-center min-h-[40px] sm:min-h-0 hover:text-beeyield-green transition-colors">Cancellations &amp; Refunds</Link>
            <Link to="/status" className="inline-flex items-center min-h-[40px] sm:min-h-0 hover:text-beeyield-green transition-colors">Platform Status</Link>
            <Link to="/privacy" className="inline-flex items-center min-h-[40px] sm:min-h-0 hover:text-beeyield-green transition-colors">Privacy Policy</Link>
            <Link to="/terms" className="inline-flex items-center min-h-[40px] sm:min-h-0 hover:text-beeyield-green transition-colors">Terms of Service</Link>
          </nav>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
