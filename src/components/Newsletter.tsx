import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/hooks/use-toast";
import { submitNewsletterSubscription } from "@/services/contactService";
import { trackLead } from "@/lib/analytics";
import { Loader2, Mail, CheckCircle2, Sparkles } from "lucide-react";

interface NewsletterProps {
    className?: string;
    source?: string;
}

export const Newsletter = ({ className = "", source = "footer" }: NewsletterProps) => {
    const [email, setEmail] = useState("");
    const [status, setStatus] = useState<"idle" | "loading" | "success">("idle");

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!email) return;

        // Basic validation
        if (!email.includes("@") || !email.includes(".")) {
            toast({
                title: "Invalid Email",
                description: "Please enter a valid email address.",
                variant: "destructive",
            });
            return;
        }

        setStatus("loading");
        try {
            await submitNewsletterSubscription({ email, source });
            trackLead({ source: `newsletter_${source}`, label: "BeeYield Weekly" });
            setStatus("success");
            toast({
                title: "Subscribed Successfully!",
                description: "Welcome to BeeYield Weekly. You will hear from us soon.",
            });
            setEmail("");
        } catch (error: any) {
            console.error(error);
            setStatus("idle");

            // Handle duplicate subscriber
            const errMsg = error?.message || "";
            if (errMsg.toLowerCase().includes("already") || errMsg.toLowerCase().includes("duplicate")) {
                toast({
                    title: "Already Subscribed",
                    description: "This email is already on our list. Thank you!",
                });
            } else {
                toast({
                    title: "Subscription Failed",
                    description: error?.message || "Something went wrong. Please try again.",
                    variant: "destructive",
                });
            }
        }
    };

    if (status === "success") {
        return (
            <div className={`flex items-center gap-3 text-emerald-600 bg-emerald-50 p-4 rounded-xl border border-emerald-200 animate-in fade-in slide-in-from-bottom-2 duration-500 ${className}`}>
                <div className="flex-shrink-0 w-8 h-8 rounded-full bg-emerald-100 flex items-center justify-center">
                    <CheckCircle2 className="h-5 w-5" />
                </div>
                <div>
                    <p className="font-semibold text-sm">You're in! 🐝</p>
                    <p className="text-xs opacity-80">Check your inbox for a welcome message.</p>
                </div>
            </div>
        );
    }

    return (
        <form onSubmit={handleSubmit} className={`space-y-2.5 sm:space-y-3 ${className}`}>
            <div className="flex items-center justify-center sm:justify-start gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-beeyield-green" />
                <span className="text-xs font-semibold text-beeyield-green uppercase tracking-wider">BeeYield Weekly</span>
            </div>
            <div className="flex flex-col gap-2.5 sm:gap-3">
                <div className="relative group w-full min-w-0">
                    <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-neutral-400 group-focus-within:text-beeyield-green transition-colors" />
                    <Input
                        id="newsletter-email"
                        name="email"
                        type="email"
                        placeholder="your@email.com"
                        className="h-11 min-h-[44px] w-full pl-9 text-sm rounded-xl bg-white border-neutral-200 text-neutral-900 placeholder:text-neutral-400 focus:bg-white focus:border-beeyield-green focus:ring-2 focus:ring-beeyield-green/15 transition-all"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        required
                        autoComplete="email"
                    />
                </div>
                <Button
                    type="submit"
                    size="default"
                    className="w-full sm:w-auto sm:min-w-[160px] shrink-0 font-semibold bg-beeyield-green hover:bg-beeyield-green-dark text-white shadow-sm shadow-beeyield-green/20 transition-all"
                    disabled={status === "loading"}
                >
                    {status === "loading" ? (
                        <>
                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                            <span>Subscribing...</span>
                        </>
                    ) : (
                        <>
                            <Mail className="mr-2 h-4 w-4" />
                            <span>Subscribe</span>
                        </>
                    )}
                </Button>
            </div>
            <p className="text-xs text-neutral-600 text-center sm:text-left leading-relaxed">
                Harvest updates, pollination insights, and industry news. No spam. Unsubscribe anytime.
            </p>
        </form>
    );
};
