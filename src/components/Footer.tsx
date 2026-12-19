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
    <footer className="border-t border-border/40 bg-muted/30">
      <div className="container mx-auto px-4 sm:px-6 py-5 sm:py-10 lg:py-12">
        <div className="grid gap-5 sm:gap-10 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
          {/* Logo & Tagline */}
          <div className="space-y-2 sm:space-y-4 text-center sm:text-left">
            <div className="flex items-center space-x-2 justify-center sm:justify-start">
              <img
                src={Logo}
                alt="BeeYield logo"
                className="h-7 w-7 sm:h-8 sm:w-8 object-contain"
              />
              <span className="text-lg sm:text-xl font-bold text-foreground">BeeYield</span>
            </div>
            <p className="text-xs sm:text-sm text-muted-foreground max-w-xs mx-auto sm:mx-0">
              Your partner in pollination.
            </p>
            <div className="flex items-center gap-1.5 justify-center sm:justify-start pt-1 sm:pt-3">
              <a
                href="https://www.facebook.com/share/1LghmZd2Jb/"
                target="_blank"
                rel="noopener noreferrer"
                title="Facebook"
                aria-label="Visit BeeYield on Facebook"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground hover:text-primary hover:bg-primary/10 transition-colors"
              >
                <FacebookIcon className="h-4 w-4 sm:h-5 sm:w-5" />
              </a>
              <a
                href="https://www.instagram.com/beeyield_?igsi=MWF3azdqNWxoOGswOQ%3D%3D"
                target="_blank"
                rel="noopener noreferrer"
                title="Instagram (@beeyield_)"
                aria-label="Visit BeeYield on Instagram"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground hover:text-primary hover:bg-primary/10 transition-colors"
              >
                <InstagramIcon className="h-4 w-4 sm:h-5 sm:w-5" />
              </a>
              <a
                href="https://www.threads.com/@beeyield_"
                target="_blank"
                rel="noopener noreferrer"
                title="Threads (@beeyield_)"
                aria-label="Visit BeeYield on Threads"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground hover:text-primary hover:bg-primary/10 transition-colors"
              >
                <ThreadsIcon className="h-4 w-4 sm:h-5 sm:w-5" />
              </a>
              <a
                href="https://www.linkedin.com/company/beeyield/"
                title="LinkedIn"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Visit BeeYield on LinkedIn"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground hover:text-primary hover:bg-primary/10 transition-colors"
              >
                <LinkedinIcon className="h-4 w-4 sm:h-5 sm:w-5" />
              </a>
            </div>
          </div>

          {/* Quick Links */}
          <nav aria-label="Footer solutions" className="text-center sm:text-left">
            <h3 className="mb-2 sm:mb-4 text-xs sm:text-sm font-semibold text-foreground uppercase tracking-wider">Solutions</h3>
            <ul className="grid grid-cols-3 sm:grid-cols-1 gap-x-2 gap-y-1.5 sm:gap-y-2 text-xs sm:text-sm">
              <li>
                <Link to="/honey" className="text-muted-foreground hover:text-primary transition-colors">
                  Honey
                </Link>
              </li>
              <li>
                <Link to="/technology" className="text-muted-foreground hover:text-primary transition-colors">
                  Technology
                </Link>
              </li>
              <li>
                <Link to="/traceability" className="text-muted-foreground hover:text-primary transition-colors">
                  Traceability
                </Link>
              </li>
              <li>
                <Link to="/shop" className="text-muted-foreground hover:text-primary transition-colors">
                  Shop
                </Link>
              </li>
              <li>
                <Link to="/about" className="text-muted-foreground hover:text-primary transition-colors">
                  About Us
                </Link>
              </li>
              <li>
                <Link to="/contact" className="text-muted-foreground hover:text-primary transition-colors">
                  Contact
                </Link>
              </li>
            </ul>
          </nav>

          {/* Contact & Location */}
          <div className="text-center sm:text-left">
            <h3 className="mb-2 sm:mb-4 text-xs sm:text-sm font-semibold text-foreground uppercase tracking-wider">Contact & Location</h3>
            <ul className="flex flex-wrap justify-center sm:flex-col sm:items-start gap-x-4 gap-y-1.5 sm:gap-y-3 text-xs sm:text-sm">
              <li className="flex items-center justify-center sm:justify-start gap-1.5 sm:gap-2 text-muted-foreground">
                <MessageSquare className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0 text-primary" />
                <a href="mailto:info@beeyield.com" className="hover:text-primary transition-colors">info@beeyield.com</a>
              </li>
              <li className="flex items-center justify-center sm:justify-start gap-1.5 sm:gap-2 text-muted-foreground">
                <Phone className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0 text-primary" />
                <a href="tel:+254742004187" className="hover:text-primary transition-colors">+254 742 004 187</a>
              </li>
              <li className="flex items-center justify-center sm:justify-start gap-1.5 sm:gap-2 text-muted-foreground">
                <MapPin className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0 text-primary" />
                <span>Kibwezi, Makueni County, Kenya</span>
              </li>
            </ul>
          </div>

          {/* Stay Connected / Newsletter */}
          <div className="text-center sm:text-left">
            <h3 className="mb-2 sm:mb-4 text-xs sm:text-sm font-semibold text-foreground uppercase tracking-wider">Stay Updated</h3>
            <Newsletter />
          </div>
        </div>


        <div className="mt-5 sm:mt-6 border-t border-border/40 pt-4 sm:pt-6 flex flex-col sm:flex-row justify-between items-center gap-2 sm:gap-4 text-xs sm:text-sm text-muted-foreground">
          <p>&copy; {new Date().getFullYear()} BeeYield. All rights reserved.</p>
          <nav aria-label="Legal" className="flex gap-6">
            <Link to="/privacy" className="hover:text-primary transition-colors">Privacy Policy</Link>
            <Link to="/terms" className="hover:text-primary transition-colors">Terms of Service</Link>
          </nav>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
