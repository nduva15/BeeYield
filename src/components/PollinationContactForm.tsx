import React, { useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { submitContactForm } from "@/services/contactService";
import { trackLead, trackWhatsAppClick } from "@/lib/analytics";
import { ArrowRight, Loader2, MessageCircle, Send } from "lucide-react";
import {
    FORM_CARD_CLASS,
    FORM_INPUT_CLASS,
    FORM_LABEL_CLASS,
    FORM_SUBMIT_BUTTON_CLASS,
    FORM_TEXTAREA_CLASS,
    FormSuccessState,
} from "@/components/forms/UnifiedFormPrimitives";

interface PollinationContactFormProps {
    type: "in_land" | "in_hive";
    title?: string;
    description?: string;
}

export const PollinationContactForm = ({ type, title, description }: PollinationContactFormProps) => {
    const [loading, setLoading] = useState(false);
    const [submitted, setSubmitted] = useState(false);
    const formCardId = type === "in_land" ? "in-land-form-card" : "in-hive-form-card";
    const [formData, setFormData] = useState({
        firstName: "",
        lastName: "",
        email: "",
        phone: "",
        company: "",
        message: "",
        hive_code: ""
    });

    const handleChange = (field: string, value: string) => {
        setFormData(prev => ({ ...prev, [field]: value }));
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);

        try {
            const response = await submitContactForm({
                inquiry_type: type === "in_land" ? "In-Land Technology" : "In-Hive Technology",
                first_name: formData.firstName,
                last_name: formData.lastName,
                email: formData.email,
                phone: formData.phone,
                city: "N/A",
                state: "N/A",
                country: "N/A",
                company: formData.company,
                topic: type === "in_land" ? "In-Land Pollination Interest" : "In-Hive Pollination Interest",
                message: (formData.hive_code ? `[Hive Code: ${formData.hive_code}]\n` : '') + formData.message,
            });

            trackLead({
                source: type === "in_land" ? "pollination_in_land" : "pollination_in_hive",
                inquiryType: type,
                label: formData.company || "pollination_tech_inquiry",
                currency: "KES",
                value: 1,
            });

            toast({
                title: "✅ Request Sent!",
                description: response?.message || "We've received your interest and will be in touch shortly.",
            });

            setSubmitted(true);
            setFormData({
                firstName: "",
                lastName: "",
                email: "",
                phone: "",
                company: "",
                message: "",
                hive_code: ""
            });
        } catch (error) {
            console.error(error);
            toast({
                title: "Submission Failed",
                description: error instanceof Error ? error.message : "There was an error sending your request. Please try again.",
                variant: "destructive"
            });
        } finally {
            setLoading(false);
        }
    };

    return (
        <div id={formCardId} className={`${FORM_CARD_CLASS} p-8 sm:p-10 scroll-mt-24`}>
            {submitted ? (
                <FormSuccessState
                    title="Request Sent!"
                    description="Thank you for your interest in BeeYield precision pollination technology. Our Kibwezi team will reach out within 24 hours."
                    actionLabel="Send Another Request"
                    onReset={() => setSubmitted(false)}
                >
                    <div className="flex flex-wrap justify-center gap-2.5 pt-1">
                        <Button
                            asChild
                            size="sm"
                            className="rounded-xl bg-[#25D366] hover:bg-[#1FB858] text-white font-bold"
                        >
                            <a
                                href="https://wa.me/254742004187?text=Hi%20BeeYield%20Agronomy%2C%20I%20just%20submitted%20an%20inquiry%20for%20precision%20pollination."
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={() => trackWhatsAppClick(`post_submit_${type}`)}
                            >
                                <MessageCircle className="w-4 h-4" />
                                Fast-Track on WhatsApp
                            </a>
                        </Button>
                        <Button asChild size="sm" variant="outline" className="rounded-xl">
                            <Link to="/pollination-request">
                                Full Orchard FPA Estimator <ArrowRight className="w-3.5 h-3.5" />
                            </Link>
                        </Button>
                    </div>
                </FormSuccessState>
            ) : (
                <>
                    <div className="text-center mb-6 space-y-1.5">
                        <h3 className="text-2xl font-bold text-neutral-900">{title || "Join the Program"}</h3>
                        <p className="text-sm text-neutral-600">{description || "Fill in your details below and our team will reach out to you."}</p>
                        <Link
                            to="/pollination-request"
                            className="inline-flex items-center gap-1 text-xs font-bold text-beeyield-green hover:underline pt-1"
                        >
                            Need an instant Frames-Per-Acre hive count? Open Full Orchard Quote Calculator <ArrowRight className="w-3.5 h-3.5" />
                        </Link>
                    </div>

                    <form
                        onSubmit={handleSubmit}
                        className="space-y-4"
                        {...({
                            toolname: type === "in_land" ? "request_in_land_pollination" : "request_in_hive_pollination",
                            tooldescription:
                                type === "in_land"
                                    ? "Submit a commercial grower inquiry for BeeYield In-Land Precision Pollination services."
                                    : "Submit a commercial grower or beekeeper inquiry for BeeYield In-Hive Telemetry and Precision Pollination.",
                        } as React.FormHTMLAttributes<HTMLFormElement>)}
                    >
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div className="space-y-1.5">
                                <Label htmlFor="pollination-first-name" className={FORM_LABEL_CLASS}>First Name *</Label>
                                <Input
                                    id="pollination-first-name"
                                    name="firstName"
                                    required
                                    value={formData.firstName}
                                    onChange={(e) => handleChange("firstName", e.target.value)}
                                    placeholder="Timothy"
                                    className={FORM_INPUT_CLASS}
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="pollination-last-name" className={FORM_LABEL_CLASS}>Last Name *</Label>
                                <Input
                                    id="pollination-last-name"
                                    name="lastName"
                                    required
                                    value={formData.lastName}
                                    onChange={(e) => handleChange("lastName", e.target.value)}
                                    placeholder="Nduva"
                                    className={FORM_INPUT_CLASS}
                                />
                            </div>
                        </div>

                        {type === "in_hive" && (
                            <div className="space-y-1.5">
                                <Label htmlFor="hive_code" className={FORM_LABEL_CLASS}>Hive Code (Optional)</Label>
                                <Input
                                    id="hive_code"
                                    name="hive_code"
                                    value={formData.hive_code}
                                    onChange={(e) => handleChange("hive_code", e.target.value)}
                                    placeholder="e.g. KIB-001"
                                    className={FORM_INPUT_CLASS}
                                />
                            </div>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div className="space-y-1.5">
                                <Label htmlFor="pollination-email" className={FORM_LABEL_CLASS}>Email *</Label>
                                <Input
                                    id="pollination-email"
                                    name="email"
                                    type="email"
                                    required
                                    value={formData.email}
                                    onChange={(e) => handleChange("email", e.target.value)}
                                    placeholder="timothy@beeyield.com"
                                    className={FORM_INPUT_CLASS}
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="pollination-phone" className={FORM_LABEL_CLASS}>Phone Number *</Label>
                                <Input
                                    id="pollination-phone"
                                    name="phone"
                                    type="tel"
                                    required
                                    value={formData.phone}
                                    onChange={(e) => handleChange("phone", e.target.value)}
                                    placeholder="+254 700 000 000"
                                    className={FORM_INPUT_CLASS}
                                />
                            </div>
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="pollination-company" className={FORM_LABEL_CLASS}>Company / Farm Name</Label>
                            <Input
                                id="pollination-company"
                                name="company"
                                value={formData.company}
                                onChange={(e) => handleChange("company", e.target.value)}
                                placeholder="Your Company or Farm Name"
                                className={FORM_INPUT_CLASS}
                            />
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="pollination-message" className={FORM_LABEL_CLASS}>Message (Optional)</Label>
                            <Textarea
                                id="pollination-message"
                                name="message"
                                value={formData.message}
                                onChange={(e) => handleChange("message", e.target.value)}
                                placeholder="Tell us about your needs..."
                                className={FORM_TEXTAREA_CLASS}
                                rows={3}
                            />
                        </div>

                        <Button type="submit" className={FORM_SUBMIT_BUTTON_CLASS} disabled={loading}>
                            {loading ? (
                                <>
                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                    Sending...
                                </>
                            ) : (
                                <>
                                    <Send className="mr-2 h-4 w-4" />
                                    Send Request
                                </>
                            )}
                        </Button>
                    </form>
                </>
            )}
        </div>
    );
};
