import React, { useState, useEffect } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { submitContactForm, submitContactMessage, ContactSubmission } from "@/services/contactService";
import { trackLead, trackWhatsAppClick } from "@/lib/analytics";
import {
  Mail, Phone, MapPin, MessageCircle,
  Sprout, Bug, MessageSquare, Stethoscope, Send, Loader2
} from "lucide-react";
import { adminService } from "@/services/adminService";
import { BeeYieldPageShell } from "@/components/beeyield/BeeYieldUI";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import SEO from "@/components/SEO";
import { PageFaqSection } from "@/components/PageFaqSection";
import {
  FORM_CARD_CLASS,
  FORM_INPUT_CLASS,
  FORM_LABEL_CLASS,
  FORM_SUBMIT_BUTTON_CLASS,
  FORM_TEXTAREA_CLASS,
  FormSuccessState,
} from "@/components/forms/UnifiedFormPrimitives";

const PAGE_FAQS = [
  {
    question: "How can I reach BeeYield's headquarters in Kibwezi, Kenya?",
    answer: "Contact BeeYield's Kibwezi HQ in Makueni County, Kenya by emailing info@beeyield.com, calling +254 742 004 187, or submitting an inquiry through any tab on this page."
  },
  {
    question: "How quickly does BeeYield respond to inquiries?",
    answer: "Our team responds to quick messages, pollination quotes, honey orders, and partnership inquiries at our earliest convenience, typically within 24 hours for booking requests."
  },
  {
    question: "How do I inquire about commercial pollination or pure honey orders?",
    answer: "Use the Grower Inquiries tab for commercial pollination across mango, avocado, macadamia, citrus, watermelon, and field crops (140+ active managed hives serving 105+ acres with 9 to 18% observed yield lifts), or email info@beeyield.com for traceable pure honey batches (843.0 kg across 423 batches recorded)."
  },
  {
    question: "Can beekeepers or researchers contact BeeYield about hive sensors and partnerships?",
    answer: "Yes. Select the Beekeeper Inquiries or Diseases Inquiry tab to ask about our 21 live IoT units (20 Apisense VitalSensors + 1 BeeYield PLIP cellular field station paired with 2 Intelligent Hives load-cell weight scales), Ceba AI on WhatsApp, disease monitoring, or collaboration with our Makueni County apiary network."
  },
  {
    question: "Which crops do you cover for pollination bookings in Kenya?",
    answer: "We schedule commercial and smallholder pollination across mango, avocado, macadamia, oranges, citrus, watermelon, vegetables, beans, sunflower, and maize intercrop farms in Makueni County and nearby corridors."
  },
  {
    question: "What details should growers include when requesting a pollination quote?",
    answer: "Share your farm name, primary crop, total acreage, town or county, and expected bloom window so our agronomy team can estimate colony density using our frames-per-acre model."
  },
  {
    question: "Can I report suspected honey bee pests or brood disease through this page?",
    answer: "Yes. Use the Diseases Inquiry tab to select concerns such as Varroa mite, American or European foulbrood, Nosema, chalkbrood, sacbrood, small hive beetle, wax moths, or tracheal mites."
  },
  {
    question: "Who should use the General Inquiries tab?",
    answer: "Journalists, sustainability partners, prospective team members, and organizations with press, research, or general questions can send details through the General Inquiries tab or email info@beeyield.com."
  }
];

const Contact = () => {
  const { toast } = useToast();
  const [searchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState<"quick" | "grower" | "beekeeper" | "general" | "diseases">("quick");
  const [loading, setLoading] = useState(false);
  const [formSubmitted, setFormSubmitted] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);

  // Quick Message form state (PRD Contact Messages)
  const [quickForm, setQuickForm] = useState({
    fullName: "",
    email: "",
    subject: "",
    message: ""
  });
  const [quickLoading, setQuickLoading] = useState(false);
  const [quickSent, setQuickSent] = useState(false);

  const [formData, setFormData] = useState({
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    city: "",
    state: "",
    country: "",
    // Unique fields
    farmName: "",
    cropType: "Mango",
    acres: "",
    apiaryName: "",
    hiveCount: "",
    experienceYears: "1-5 years",
    company: "",
    topic: "Pollination Services", // Default for grower
    message: ""
  });

  useEffect(() => {
    const tabParam = (searchParams.get("tab") || "").toLowerCase().trim();
    const topicParam = (searchParams.get("topic") || "").toLowerCase().trim();

    if (topicParam === "honey-partner" || topicParam === "honey") {
      setActiveTab("general");
      setFormData((prev) => ({
        ...prev,
        topic: "Honey Brand Partner Program",
      }));
      return;
    }

    if (tabParam === "quick" || tabParam === "grower" || tabParam === "beekeeper" || tabParam === "general" || tabParam === "diseases") {
      setActiveTab(tabParam);
      let defaultTopic = "Pollination Services";
      if (tabParam === "beekeeper") defaultTopic = "Technology Integration";
      if (tabParam === "diseases") defaultTopic = "Varroa Mite";
      if (tabParam === "general") defaultTopic = "General Question";
      setFormData((prev) => ({ ...prev, topic: defaultTopic }));
    }
  }, [searchParams]);

  const tabs = [
    { id: "quick" as const, label: "Quick Message", icon: Send },
    { id: "grower" as const, label: "Grower Inquiries", icon: Sprout },
    { id: "beekeeper" as const, label: "Beekeeper Inquiries", icon: Bug },
    { id: "diseases" as const, label: "Diseases Inquiry", icon: Stethoscope },
    { id: "general" as const, label: "General Inquiries", icon: MessageSquare },
  ];

  const handleTabChange = (tabId: "quick" | "grower" | "beekeeper" | "general" | "diseases") => {
    setActiveTab(tabId);
    setQuickSent(false);
    setFormSubmitted(false);
    // Reset topic based on tab
    let defaultTopic = "Pollination Services";
    if (tabId === "beekeeper") defaultTopic = "Technology Integration";
    if (tabId === "diseases") defaultTopic = "Varroa Mite";
    if (tabId === "general") defaultTopic = "General Question";
    setFormData(prev => ({ ...prev, topic: defaultTopic }));
  };

  const handleQuickChange = (field: string, value: string) => {
    setQuickForm(prev => ({ ...prev, [field]: value }));
  };

  const handleQuickSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setQuickLoading(true);

    try {
      const response = await submitContactMessage({
        full_name: quickForm.fullName,
        email: quickForm.email,
        subject: quickForm.subject || undefined,
        message: quickForm.message,
      });

      trackLead({
        source: "contact_quick_message",
        label: quickForm.subject || "Quick Message",
        inquiryType: "quick",
      });

      toast({
        title: "✅ Message Sent!",
        description: response?.message || "We'll get back to you shortly.",
      });

      setQuickSent(true);
      setQuickForm({ fullName: "", email: "", subject: "", message: "" });
    } catch (error: any) {
      console.error(error);
      toast({
        title: "Failed to Send",
        description: error.message || "Something went wrong. Please try again.",
        variant: "destructive",
      });
    } finally {
      setQuickLoading(false);
    }
  };

  const handleChange = (field: string, value: string) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!termsAccepted) {
      toast({
        title: "Terms Required",
        description: "Please accept the terms and conditions to proceed.",
        variant: "destructive"
      });
      return;
    }

    setLoading(true);

    try {
      const submissionData: ContactSubmission = {
        first_name: formData.firstName,
        last_name: formData.lastName,
        email: formData.email,
        phone: formData.phone,
        city: formData.city,
        state: formData.state,
        country: formData.country,
        inquiry_type: (activeTab === "quick" ? "general" : activeTab) as ContactSubmission["inquiry_type"],
        topic: formData.topic,
        message: (activeTab === "general" || activeTab === "diseases") ? formData.message : undefined,
        // Optional fields based on tab
        company: activeTab === "general" ? formData.company : undefined,
        farm_name: activeTab === "grower" ? formData.farmName : undefined,
        crop_type: activeTab === "grower" ? formData.cropType : undefined,
        acres: activeTab === "grower" ? Number(formData.acres) : undefined,
        apiary_name: activeTab === "beekeeper" ? formData.apiaryName : undefined,
        hive_count: activeTab === "beekeeper" ? Number(formData.hiveCount) : undefined,
        experience_years: activeTab === "beekeeper" ? formData.experienceYears : undefined,
      };

      const response = await submitContactForm(submissionData);

      trackLead({
        source: "contact_form",
        label: formData.topic || activeTab,
        inquiryType: activeTab,
        cropType: activeTab === "grower" ? formData.cropType : undefined,
        acres: activeTab === "grower" && Number(formData.acres) > 0 ? Number(formData.acres) : undefined,
      });

      // Log activity
      adminService.logActivity({
        activity_type: 'contact',
        action: 'submitted',
        entity_type: 'inquiry',
        entity_reference: formData.email,
        metadata: { inquiry_type: activeTab, topic: formData.topic }
      }).catch(() => { });

      toast({
        title: "✅ Inquiry Received!",
        description: response?.message || "We'll get back to you as soon as possible.",
      });

      setFormSubmitted(true);

      // Reset form (keep tab)
      setFormData({
        firstName: "",
        lastName: "",
        email: "",
        phone: "",
        city: "",
        state: "",
        country: "",
        farmName: "",
        cropType: "Mango",
        acres: "",
        apiaryName: "",
        hiveCount: "",
        experienceYears: "1-5 years",
        company: "",
        topic: formData.topic,
        message: ""
      });
      setTermsAccepted(false);

    } catch (error: any) {
      console.error(error);
      toast({
        title: "Submission Failed",
        description: error.message || "There was an error sending your inquiry. Please try again.",
        variant: "destructive"
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <BeeYieldPageShell className="min-h-screen py-14 sm:py-20 bg-background overflow-x-clip">
      <SEO 
        title="Contact Us: Pollination & Honey Orders"
        description="Contact BeeYield, your partner in pollination in Kibwezi, Kenya for precision pollination quotes, pure honey orders, and apiary sensor partnerships."
        keywords="precision pollination, hives per acre model, bees, apiary, protecting bees, in hive pollination, in land pollination, contact BeeYield, Kenya pollination service"
        url="/contact"
        image="/og-image.png"
        breadcrumbs={[
          { name: "Home", path: "/" },
          { name: "Contact", path: "/contact" },
        ]}
        faqs={PAGE_FAQS}
        schema={{
          "@context": "https://schema.org",
          "@type": "LocalBusiness",
          "name": "BeeYield Kibwezi HQ",
          "image": "https://www.beeyield.com/og-image.png",
          "telephone": "+254 742 004 187",
          "email": "info@beeyield.com",
          "address": {
            "@type": "PostalAddress",
            "streetAddress": "Kibwezi Farm",
            "addressLocality": "Kibwezi",
            "addressRegion": "Makueni County",
            "addressCountry": "KE"
          },
          "geo": {
            "@type": "GeoCoordinates",
            "latitude": "-2.4214",
            "longitude": "37.9545"
          },
          "url": "https://www.beeyield.com/contact"
        }}
      />
      <div className="container mx-auto px-4 sm:px-6">

        <div className="mx-auto max-w-5xl mb-6">
          <Breadcrumbs
            items={[
              { name: "Home", path: "/" },
              { name: "Contact", path: "/contact" },
            ]}
          />
        </div>

        {/* Header */}
        <div className="mx-auto max-w-3xl text-center mb-10 sm:mb-12">
          <h1 className="mb-4 sm:mb-6 text-3xl sm:text-5xl font-bold tracking-tight">Contact Us Today</h1>
          <p data-aeo-summary="true" className="mb-6 sm:mb-10 text-base sm:text-xl text-muted-foreground">
            Reach BeeYield&apos;s Kibwezi, Makueni County team for precision pollination quotes, traceable raw honey orders, beekeeper sensor partnerships, or Ceba AI WhatsApp onboarding.
          </p>
        </div>

        {/* Tabs */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3 mb-10 max-w-5xl mx-auto">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleTabChange(tab.id)}
                className={`flex items-center justify-center gap-2.5 h-12 px-3 rounded-xl border transition-all duration-200 ${isActive
                  ? "border-beeyield-green bg-beeyield-green/10 text-beeyield-green shadow-sm"
                  : "border-neutral-200 bg-white text-neutral-600 hover:border-beeyield-green/40 hover:text-neutral-900"
                  }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${isActive ? "text-beeyield-green" : "text-neutral-400"}`} />
                <span className="font-semibold text-xs sm:text-sm truncate">{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Quick Message Form (PRD Contact Messages) */}
        {activeTab === "quick" && (
          <Card className={`max-w-xl mx-auto animate-in fade-in slide-in-from-bottom-3 duration-500 ${FORM_CARD_CLASS}`}>
            <CardContent className="p-5 sm:p-8 md:p-10">
              {quickSent ? (
                <FormSuccessState
                  title="Message Sent!"
                  description="Thank you for reaching out. Our team will get back to you shortly."
                  actionLabel="Send Another Message"
                  onReset={() => setQuickSent(false)}
                />
              ) : (
                <form onSubmit={handleQuickSubmit} className="space-y-5">
                  <div className="text-center mb-2">
                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-beeyield-green/10 text-beeyield-green text-xs font-semibold mb-4">
                      <Send className="h-3 w-3" />
                      Quick Contact
                    </div>
                    <h2 className="text-2xl font-bold text-neutral-900">Send Us a Message</h2>
                    <p className="text-neutral-600 text-sm mt-1">Sales, support, or partnerships: we're here to help.</p>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="quick-fullname" className={FORM_LABEL_CLASS}>Full Name *</Label>
                    <Input
                      id="quick-fullname"
                      name="full_name"
                      type="text"
                      required
                      value={quickForm.fullName}
                      onChange={(e) => handleQuickChange("fullName", e.target.value)}
                      placeholder="Timothy Nduva"
                      autoComplete="name"
                      className={FORM_INPUT_CLASS}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="quick-email" className={FORM_LABEL_CLASS}>Email Address *</Label>
                    <Input
                      id="quick-email"
                      name="email"
                      type="email"
                      required
                      value={quickForm.email}
                      onChange={(e) => handleQuickChange("email", e.target.value)}
                      placeholder="timothy@beeyield.com"
                      autoComplete="email"
                      className={FORM_INPUT_CLASS}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="quick-subject" className={FORM_LABEL_CLASS}>Subject</Label>
                    <Input
                      id="quick-subject"
                      name="subject"
                      type="text"
                      value={quickForm.subject}
                      onChange={(e) => handleQuickChange("subject", e.target.value)}
                      placeholder="e.g. Precision Pollination Pricing"
                      className={FORM_INPUT_CLASS}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="quick-message" className={FORM_LABEL_CLASS}>Message *</Label>
                    <Textarea
                      id="quick-message"
                      name="message"
                      required
                      value={quickForm.message}
                      onChange={(e) => handleQuickChange("message", e.target.value)}
                      placeholder="How can we help you?"
                      className={FORM_TEXTAREA_CLASS}
                    />
                  </div>

                  <Button
                    type="submit"
                    size="lg"
                    className={FORM_SUBMIT_BUTTON_CLASS}
                    disabled={quickLoading}
                  >
                    {quickLoading ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Sending...
                      </>
                    ) : (
                      <>
                        <Send className="mr-2 h-4 w-4" />
                        Send Message
                      </>
                    )}
                  </Button>
                </form>
              )}
            </CardContent>
          </Card>
        )}

        {/* Detailed Inquiry Forms */}
        {activeTab !== "quick" && (
          <Card className={`max-w-4xl mx-auto ${FORM_CARD_CLASS}`}>
            <CardContent className="p-5 sm:p-8 md:p-10">
              {formSubmitted ? (
                <FormSuccessState
                  title="Inquiry Received!"
                  description="Thank you for contacting BeeYield. Our team has logged your inquiry and will follow up shortly."
                  actionLabel="Submit Another Inquiry"
                  onReset={() => setFormSubmitted(false)}
                />
              ) : (
              <form onSubmit={handleSubmit} className="space-y-6">
                {/* Common Fields */}
                <div className="grid md:grid-cols-2 gap-5">
                  <div className="space-y-1.5">
                    <Label htmlFor="firstName" className={FORM_LABEL_CLASS}>First Name *</Label>
                    <Input
                      id="firstName"
                      name="given-name"
                      autoComplete="given-name"
                      type="text"
                      required
                      value={formData.firstName}
                      onChange={(e) => handleChange("firstName", e.target.value)}
                      placeholder="Timothy"
                      className={FORM_INPUT_CLASS}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="lastName" className={FORM_LABEL_CLASS}>Last Name *</Label>
                    <Input
                      id="lastName"
                      name="family-name"
                      autoComplete="family-name"
                      type="text"
                      required
                      value={formData.lastName}
                      onChange={(e) => handleChange("lastName", e.target.value)}
                      placeholder="Nduva"
                      className={FORM_INPUT_CLASS}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="city" className={FORM_LABEL_CLASS}>City / Town *</Label>
                    <Input
                      id="city"
                      name="city"
                      autoComplete="address-level2"
                      type="text"
                      required
                      value={formData.city}
                      onChange={(e) => handleChange("city", e.target.value)}
                      placeholder="Nairobi"
                      className={FORM_INPUT_CLASS}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="state" className={FORM_LABEL_CLASS}>County / State *</Label>
                      <Input
                        id="state"
                        name="state"
                        autoComplete="address-level1"
                        type="text"
                        required
                        value={formData.state}
                        onChange={(e) => handleChange("state", e.target.value)}
                        placeholder="Makueni"
                        className={FORM_INPUT_CLASS}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="country" className={FORM_LABEL_CLASS}>Country *</Label>
                      <Input
                        id="country"
                        name="country"
                        autoComplete="country-name"
                        type="text"
                        required
                        value={formData.country}
                        onChange={(e) => handleChange("country", e.target.value)}
                        placeholder="Kenya"
                        className={FORM_INPUT_CLASS}
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="email" className={FORM_LABEL_CLASS}>Email *</Label>
                    <Input
                      id="email"
                      name="email"
                      type="email"
                      autoComplete="email"
                      required
                      value={formData.email}
                      onChange={(e) => handleChange("email", e.target.value)}
                      placeholder="you@organization.com"
                      className={FORM_INPUT_CLASS}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="phone" className={FORM_LABEL_CLASS}>Phone Number *</Label>
                    <Input
                      id="phone"
                      name="phone"
                      type="tel"
                      autoComplete="tel"
                      required
                      value={formData.phone}
                      onChange={(e) => handleChange("phone", e.target.value)}
                      placeholder="+254 700 000 000"
                      className={FORM_INPUT_CLASS}
                    />
                  </div>
                </div>

                <div className="h-px bg-neutral-200/70" />

                {/* Specific Fields based on Tab */}
                <div className="grid md:grid-cols-2 gap-5 animate-in fade-in slide-in-from-bottom-2 duration-300">

                  {activeTab === "grower" && (
                    <>
                      <div className="space-y-1.5">
                        <Label htmlFor="farmName" className={FORM_LABEL_CLASS}>Farm Name *</Label>
                        <Input
                          id="farmName"
                          name="farm_name"
                          type="text"
                          required={activeTab === "grower"}
                          value={formData.farmName}
                          onChange={(e) => handleChange("farmName", e.target.value)}
                          placeholder="Kibwezi Orchard Farm"
                          className={FORM_INPUT_CLASS}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="cropType" className={FORM_LABEL_CLASS}>Crop *</Label>
                        <Select
                          value={formData.cropType}
                          onValueChange={(value) => handleChange("cropType", value)}
                        >
                          <SelectTrigger id="cropType" aria-label="Select Crop" className={FORM_INPUT_CLASS}>
                            <SelectValue placeholder="Select Crop" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="Mango">Mango</SelectItem>
                            <SelectItem value="Avocado">Avocado</SelectItem>
                            <SelectItem value="Macadamia">Macadamia</SelectItem>
                            <SelectItem value="Oranges">Oranges</SelectItem>
                            <SelectItem value="Citrus">Citrus</SelectItem>
                            <SelectItem value="Sunflower">Sunflower</SelectItem>
                            <SelectItem value="Watermelon">Watermelon</SelectItem>
                            <SelectItem value="Beans">Beans</SelectItem>
                            <SelectItem value="Vegetables">Vegetables</SelectItem>
                            <SelectItem value="Maize">Maize (Intercrop Forage)</SelectItem>
                            <SelectItem value="Other">Other</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="acres" className={FORM_LABEL_CLASS}>Acres *</Label>
                        <Input
                          id="acres"
                          name="acres"
                          type="number"
                          step="any"
                          min="0.5"
                          required={activeTab === "grower"}
                          value={formData.acres}
                          onChange={(e) => handleChange("acres", e.target.value)}
                          placeholder="50"
                          className={FORM_INPUT_CLASS}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="growerTopic" className={FORM_LABEL_CLASS}>Topic *</Label>
                        <Select
                          value={formData.topic}
                          onValueChange={(value) => handleChange("topic", value)}
                        >
                          <SelectTrigger id="growerTopic" aria-label="Select Topic" className={FORM_INPUT_CLASS}>
                            <SelectValue placeholder="Select Topic" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="Pollination Services">Pollination Services</SelectItem>
                            <SelectItem value="Pricing">Pricing</SelectItem>
                            <SelectItem value="Partnership">Partnership</SelectItem>
                            <SelectItem value="Support">Support</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </>
                  )}

                  {activeTab === "beekeeper" && (
                    <>
                      <div className="space-y-1.5">
                        <Label htmlFor="apiaryName" className={FORM_LABEL_CLASS}>Apiary Name *</Label>
                        <Input
                          id="apiaryName"
                          name="apiary_name"
                          type="text"
                          required={activeTab === "beekeeper"}
                          value={formData.apiaryName}
                          onChange={(e) => handleChange("apiaryName", e.target.value)}
                          placeholder="Makueni Bee Apiaries"
                          className={FORM_INPUT_CLASS}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="hiveCount" className={FORM_LABEL_CLASS}>Number of Hives *</Label>
                        <Input
                          id="hiveCount"
                          name="hive_count"
                          type="number"
                          min="1"
                          required={activeTab === "beekeeper"}
                          value={formData.hiveCount}
                          onChange={(e) => handleChange("hiveCount", e.target.value)}
                          placeholder="50"
                          className={FORM_INPUT_CLASS}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="experienceYears" className={FORM_LABEL_CLASS}>Years of Experience *</Label>
                        <Select
                          value={formData.experienceYears}
                          onValueChange={(value) => handleChange("experienceYears", value)}
                        >
                          <SelectTrigger id="experienceYears" aria-label="Experience" className={FORM_INPUT_CLASS}>
                            <SelectValue placeholder="Experience" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="1-5 years">1-5 years</SelectItem>
                            <SelectItem value="5-10 years">5-10 years</SelectItem>
                            <SelectItem value="10+ years">10+ years</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="beekeeperTopic" className={FORM_LABEL_CLASS}>Topic *</Label>
                        <Select
                          value={formData.topic}
                          onValueChange={(value) => handleChange("topic", value)}
                        >
                          <SelectTrigger id="beekeeperTopic" aria-label="Topic" className={FORM_INPUT_CLASS}>
                            <SelectValue placeholder="Topic" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="Technology Integration">Technology Integration</SelectItem>
                            <SelectItem value="Hive Monitoring">Hive Monitoring</SelectItem>
                            <SelectItem value="Partnership">Partnership</SelectItem>
                            <SelectItem value="Support">Support</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </>
                  )}

                  {activeTab === "diseases" && (
                    <>
                      <div className="md:col-span-2 space-y-1.5">
                        <Label htmlFor="diseaseTopic" className={FORM_LABEL_CLASS}>Which disease are you inquiring about? *</Label>
                        <Select
                          value={formData.topic}
                          onValueChange={(value) => handleChange("topic", value)}
                        >
                          <SelectTrigger id="diseaseTopic" aria-label="Select Disease" className={FORM_INPUT_CLASS}>
                            <SelectValue placeholder="Select Disease" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="Varroa Mite">Varroa Mite</SelectItem>
                            <SelectItem value="American Foulbrood">American Foulbrood</SelectItem>
                            <SelectItem value="European Foulbrood">European Foulbrood</SelectItem>
                            <SelectItem value="Nosema">Nosema</SelectItem>
                            <SelectItem value="Chalkbrood">Chalkbrood</SelectItem>
                            <SelectItem value="Sacbrood">Sacbrood</SelectItem>
                            <SelectItem value="Small Hive Beetle">Small Hive Beetle</SelectItem>
                            <SelectItem value="Wax Moths">Wax Moths</SelectItem>
                            <SelectItem value="Tracheal Mites">Tracheal Mites</SelectItem>
                            <SelectItem value="Other">Other</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </>
                  )}

                  {activeTab === "general" && (
                    <>
                      <div className="md:col-span-2 space-y-1.5">
                        <Label htmlFor="company" className={FORM_LABEL_CLASS}>Company / Organization</Label>
                        <Input
                          id="company"
                          name="organization"
                          autoComplete="organization"
                          type="text"
                          value={formData.company}
                          onChange={(e) => handleChange("company", e.target.value)}
                          placeholder="Optional"
                          className={FORM_INPUT_CLASS}
                        />
                      </div>
                      <div className="md:col-span-2 space-y-1.5">
                        <Label htmlFor="generalTopic" className={FORM_LABEL_CLASS}>Topic *</Label>
                        <Select
                          value={formData.topic}
                          onValueChange={(value) => handleChange("topic", value)}
                        >
                          <SelectTrigger id="generalTopic" aria-label="Select Topic" className={FORM_INPUT_CLASS}>
                            <SelectValue placeholder="Select Topic" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="Honey Brand Partner Program">Honey Brand Partner Program</SelectItem>
                            <SelectItem value="Press Inquiry">Press Inquiry</SelectItem>
                            <SelectItem value="Careers">Careers</SelectItem>
                            <SelectItem value="Sustainability">Sustainability</SelectItem>
                            <SelectItem value="General Question">General Question</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </>
                  )}
                </div>

                {/* Message Area for general and diseases */}
                {(activeTab === 'general' || activeTab === 'diseases') && (
                  <div className="space-y-1.5">
                    <Label htmlFor="message" className={FORM_LABEL_CLASS}>Message</Label>
                    <Textarea
                      id="message"
                      name="message"
                      value={formData.message}
                      onChange={(e) => handleChange("message", e.target.value)}
                      placeholder="How can we help you?"
                      className={FORM_TEXTAREA_CLASS}
                    />
                  </div>
                )}

                <div className="space-y-5 pt-2">
                  <div className="flex items-center space-x-2">
                    <Checkbox
                      id="terms"
                      checked={termsAccepted}
                      onCheckedChange={(checked) => setTermsAccepted(checked as boolean)}
                    />
                    <Label htmlFor="terms" className="text-sm font-medium leading-none text-neutral-600 cursor-pointer">
                      I agree with the <Link to="/terms" className="text-beeyield-green hover:underline">Terms and Conditions</Link> and <Link to="/privacy" className="text-beeyield-green hover:underline">Privacy Policy</Link>
                    </Label>
                  </div>

                  <Button type="submit" size="lg" className={FORM_SUBMIT_BUTTON_CLASS} disabled={loading}>
                    {loading ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Submitting...
                      </>
                    ) : (
                      <>
                        <Send className="mr-2 h-4 w-4" />
                        Submit Inquiry
                      </>
                    )}
                  </Button>
                </div>

              </form>
              )}
            </CardContent>
          </Card>
        )}

        {/* Direct Contact Info */}
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6 mt-16 max-w-5xl mx-auto text-center">
          <div className="p-6 rounded-2xl bg-white border border-neutral-200/80 shadow-xs">
            <div className="w-12 h-12 bg-primary/10 rounded-full flex items-center justify-center mx-auto mb-4">
              <Mail className="h-6 w-6 text-primary" />
            </div>
            <h3 className="font-bold mb-2">Email Us</h3>
            <a
              href="mailto:info@beeyield.com"
              className="text-sm font-semibold text-beeyield-green hover:underline break-all"
            >
              info@beeyield.com
            </a>
          </div>
          <div className="p-6 rounded-2xl bg-white border border-neutral-200/80 shadow-xs">
            <div className="w-12 h-12 bg-primary/10 rounded-full flex items-center justify-center mx-auto mb-4">
              <Phone className="h-6 w-6 text-primary" />
            </div>
            <h3 className="font-bold mb-2">Call Us</h3>
            <a
              href="tel:+254742004187"
              className="text-sm font-semibold text-beeyield-green hover:underline"
            >
              +254 742 004 187
            </a>
          </div>
          <div className="p-6 rounded-2xl bg-white border border-neutral-200/80 shadow-xs">
            <div className="w-12 h-12 bg-[#25D366]/15 rounded-full flex items-center justify-center mx-auto mb-4">
              <MessageCircle className="h-6 w-6 text-[#128C7E]" />
            </div>
            <h3 className="font-bold mb-2">WhatsApp</h3>
            <div className="flex flex-col gap-1">
              <a
                href="https://wa.me/254742004187"
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => trackWhatsAppClick("contact_page_direct")}
                className="text-sm font-semibold text-[#128C7E] hover:underline"
              >
                Chat With BeeYield Team
              </a>
              <Link to="/whatsapp" className="text-xs font-medium text-neutral-600 hover:text-beeyield-green hover:underline">
                Explore Ceba AI WhatsApp →
              </Link>
            </div>
          </div>
          <div className="p-6 rounded-2xl bg-white border border-neutral-200/80 shadow-xs">
            <div className="w-12 h-12 bg-primary/10 rounded-full flex items-center justify-center mx-auto mb-4">
              <MapPin className="h-6 w-6 text-primary" />
            </div>
            <h3 className="font-bold mb-2">Visit Us</h3>
            <p className="text-sm text-muted-foreground">Kibwezi Farm, Kibwezi, Makueni County, Kenya</p>
          </div>
        </div>

        {/* Helpful Agronomy Guides & Planning Links */}
        <section aria-labelledby="contact-resources-heading" className="mt-14 max-w-5xl mx-auto">
          <div className="rounded-3xl border border-neutral-200/80 bg-[#FAFAF8] p-6 sm:p-8 shadow-xs">
            <div className="mb-5">
              <p className="text-xs font-bold uppercase tracking-wider text-beeyield-green">
                Prepare for Your Consultation
              </p>
              <h2 id="contact-resources-heading" className="text-xl sm:text-2xl font-bold text-neutral-900 mt-1">
                Field Agronomy &amp; Pollination Planning Guides
              </h2>
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <Link
                to="/blogs/pairing-drip-irrigation-bloom-phenology-precision-pollination"
                className="group rounded-2xl border border-neutral-200 bg-white p-4 hover:border-beeyield-green hover:shadow-xs transition-all flex flex-col justify-between gap-2"
              >
                <span className="text-xs font-bold uppercase tracking-wider text-beeyield-green">Bloom Phenology</span>
                <span className="text-sm font-bold text-neutral-900 group-hover:text-beeyield-green leading-snug">
                  Pairing Drip Irrigation &amp; Bloom Phenology
                </span>
              </Link>
              <Link
                to="/blogs/farm-yield-improvement-strategies-kenya-precision-pollination"
                className="group rounded-2xl border border-neutral-200 bg-white p-4 hover:border-beeyield-green hover:shadow-xs transition-all flex flex-col justify-between gap-2"
              >
                <span className="text-xs font-bold uppercase tracking-wider text-beeyield-green">Orchard Yield Guide</span>
                <span className="text-sm font-bold text-neutral-900 group-hover:text-beeyield-green leading-snug">
                  Kenya Farm Yield Improvement Strategies
                </span>
              </Link>
              <Link
                to="/pollination-request"
                className="group rounded-2xl border border-neutral-200 bg-white p-4 hover:border-beeyield-green hover:shadow-xs transition-all flex flex-col justify-between gap-2"
              >
                <span className="text-xs font-bold uppercase tracking-wider text-beeyield-green">Orchard Booking</span>
                <span className="text-sm font-bold text-neutral-900 group-hover:text-beeyield-green leading-snug">
                  Request a Precision Pollination Plan
                </span>
              </Link>
              <Link
                to="/precision-pollination"
                className="group rounded-2xl border border-neutral-200 bg-white p-4 hover:border-beeyield-green hover:shadow-xs transition-all flex flex-col justify-between gap-2"
              >
                <span className="text-xs font-bold uppercase tracking-wider text-beeyield-green">Methodology</span>
                <span className="text-sm font-bold text-neutral-900 group-hover:text-beeyield-green leading-snug">
                  Frames-Per-Acre Pollination Model
                </span>
              </Link>
            </div>
          </div>
        </section>

      </div>
      <PageFaqSection faqs={PAGE_FAQS} />
    </BeeYieldPageShell>
  );
};

export default Contact;