import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/hooks/use-toast";
import { submitNewsletterSubscription } from "@/services/contactService";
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
            setStatus("success");
            toast({
                title: "✅ Subscribed Successfully!",
                description: "Welcome to BeeYield Weekly — you'll hear from us soon.",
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
        <form onSubmit={handleSubmit} className={`space-y-2 sm:space-y-3 ${className}`}>
            <div className="flex items-center justify-center sm:justify-start gap-1.5 sm:mb-1">
                <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                <span className="text-[11px] sm:text-xs font-semibold text-amber-600 uppercase tracking-wider">BeeYield Weekly</span>
            </div>
            <div className="flex flex-row sm:flex-col gap-2 sm:gap-3">
                <div className="relative group flex-1 min-w-0">
                    <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground group-focus-within:text-primary transition-colors" />
                    <Input
                        id="newsletter-email"
                        name="email"
                        type="email"
                        placeholder="your@email.com"
                        className="h-9 sm:h-10 pl-9 text-sm bg-background/60 backdrop-blur-sm border-border/60 focus-visible:ring-primary/50 focus-visible:border-primary transition-all"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        required
                        autoComplete="email"
                    />
                </div>
                <Button
                    type="submit"
                    className="h-9 sm:h-10 shrink-0 sm:w-full px-3 sm:px-4 text-xs sm:text-sm bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white shadow-lg shadow-amber-500/20 hover:shadow-amber-500/30 transition-all duration-300"
                    disabled={status === "loading"}
                >
                    {status === "loading" ? (
                        <>
                            <Loader2 className="mr-1.5 sm:mr-2 h-3.5 w-3.5 sm:h-4 sm:w-4 animate-spin" />
                            <span className="hidden sm:inline">Subscribing...</span>
                            <span className="sm:hidden">...</span>
                        </>
                    ) : (
                        <>
                            <Mail className="mr-1.5 sm:mr-2 h-3.5 w-3.5 sm:h-4 sm:w-4" />
                            Subscribe
                        </>
                    )}
                </Button>
            </div>
            <p className="text-[11px] text-muted-foreground/70 text-center leading-snug sm:leading-relaxed">
                Harvest updates, pollination insights & industry news.{" "}
                <br className="hidden sm:inline" />
                No spam — unsubscribe anytime.
            </p>
        </form>
    );
};
