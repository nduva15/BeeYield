import React, { useEffect, useState } from "react";
import { MessageCircle, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  resolveOrganicFunnel,
  type OrganicFunnelContext,
} from "@/lib/organicFunnelResolver";
import { TopicConversionRail } from "@/components/conversion/TopicConversionRail";
import { trackCtaClick, trackWhatsAppClick } from "@/lib/analytics";

export interface MobileOrganicStickyBarProps {
  context: OrganicFunnelContext;
}

export const MobileOrganicStickyBar: React.FC<MobileOrganicStickyBarProps> = ({
  context,
}) => {
  const resolved = resolveOrganicFunnel(context);
  const [visible, setVisible] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);

  useEffect(() => {
    // Signal FloatingWhatsAppCebaWidget to suppress duplicate mobile FAB on organic pages
    document.documentElement.setAttribute("data-mobile-sticky-bar", "1");
    const onScroll = () => {
      setVisible(window.scrollY > 220);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      document.documentElement.removeAttribute("data-mobile-sticky-bar");
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  const waHref = `https://wa.me/254742004187?text=${encodeURIComponent(resolved.whatsappPrefill)}`;

  if (!visible && !sheetOpen) return null;

  return (
    <>
      {/* Fixed Compact Mobile Bottom Bar (<1024px) */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 z-[55] border-t border-neutral-200 bg-white/95 backdrop-blur-md px-3 py-2 shadow-[0_-8px_24px_rgba(0,0,0,0.08)]">
        <div className="flex items-center justify-between gap-2 max-w-lg mx-auto">
          <button
            type="button"
            onClick={() => {
              trackCtaClick("mobile_sticky_open_tool", "#organic-conversion-tool", "sticky_bar_mobile", {
                funnel_track: resolved.track,
              });
              setSheetOpen(true);
            }}
            className="flex-1 min-h-[44px] rounded-xl bg-beeyield-green hover:bg-beeyield-green-dark text-white px-3.5 text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{resolved.mobilePillText}</span>
          </button>

          <a
            href={waHref}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() =>
              trackWhatsAppClick(`mobile_sticky_bar_${resolved.track}`, {
                funnel_track: resolved.track,
              })
            }
            aria-label="Chat on WhatsApp"
            className="h-11 px-3.5 rounded-xl bg-[#25D366] hover:bg-[#1FB858] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0 shadow-sm"
          >
            <MessageCircle className="w-4 h-4 shrink-0" />
            <span>WhatsApp</span>
          </a>
        </div>
      </div>

      {/* Slide-Up Mobile Drawer Housing Full Interactive Tool */}
      {sheetOpen && (
        <div
          className="lg:hidden fixed inset-0 z-[70] bg-black/55 backdrop-blur-xs flex items-end"
          onClick={() => setSheetOpen(false)}
        >
          <div
            className="w-full max-h-[88vh] overflow-y-auto rounded-t-3xl bg-[#F9F7F2] p-4 pb-8 space-y-3 shadow-2xl animate-in slide-in-from-bottom duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-bold uppercase tracking-wider text-beeyield-green">
                {resolved.badgeLabel}
              </span>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                onClick={() => setSheetOpen(false)}
                aria-label="Close panel"
                className="h-8 w-8 rounded-full"
              >
                <X className="w-4 h-4" />
              </Button>
            </div>
            <TopicConversionRail context={context} placement="inline_mobile" variant="compact" />
          </div>
        </div>
      )}
    </>
  );
};

export default MobileOrganicStickyBar;
