import { useState, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { Calculator, Calendar, CheckCircle2, Loader2, MapPin, MessageCircle, Phone, Send, Sprout, TrendingUp } from "lucide-react";

import { submitPollinationRequest, PollinationRequest as IPollinationRequest } from "@/services/contactService";
import { getCountyPseoBySlug } from "@/data/pseo/countiesPseo";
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

const CROP_HIVE_RATES: Record<string, { label: string; min: number; max: number; note: string }> = {
  mango: { label: "Mango (Apple & Ngowe)", min: 1, max: 2, note: "1–2 strong hives/acre standard (up to 2–4 in dense commercial blocks) at 10–15% open panicles." },
  avocado: { label: "Avocado (Hass & Fuerte)", min: 2, max: 4, note: "2–4 strong hives/acre timed to Type A/B daily flower openings." },
  macadamia: { label: "Macadamia", min: 2, max: 3, note: "2–3 strong hives/acre across concentrated flowering racemes." },
  citrus: { label: "Citrus", min: 2, max: 3, note: "2–3 strong hives/acre on pollinator-responsive cultivars." },
  oranges: { label: "Oranges", min: 2, max: 3, note: "2–3 strong hives/acre for uniform fruit set and juice Brix on responsive varieties." },
  sunflower: { label: "Sunflower", min: 1.5, max: 3, note: "1.5–3 strong hives/acre placed at 10–20% head opening." },
  watermelon: { label: "Watermelon", min: 1.5, max: 3, note: "1.5–3 strong hives/acre for complete morning cucurbit pollination." },
  beans: { label: "Beans", min: 1, max: 2, note: "1–2 strong hives/acre at 5–10% initial bloom for stronger pod fill." },
  vegetables: { label: "Vegetables", min: 1.5, max: 2.5, note: "1.5–2.5 strong hives/acre (up to 2–4 for dense cucurbit blocks)." },
  maize: { label: "Maize (Intercrop Forage)", min: 1, max: 2, note: "Maize is wind-pollinated; 1–2 hives/acre supports companion beans/vegetables and tassel pollen foraging." },
};

const PAGE_FAQS = [
  {
    question: "How far in advance should I book BeeYield pollination hives?",
    answer: "Submit your crop, acreage, and expected bloom window 3 to 6 weeks before flowering so our team can inspect, grade, and stage strong colonies ready for 10 to 15% bloom delivery."
  },
  {
    question: "What information do growers need to submit a pollination request?",
    answer: "Provide your contact details, farm name and location, crop type (such as mango, avocado, macadamia, citrus, oranges, watermelon, beans, sunflower, maize intercrop, or vegetables), total acreage to pollinate, and your preferred pollination start date."
  },
  {
    question: "Why does BeeYield use frames-per-acre instead of a flat hive box count?",
    answer: "Box counts do not reflect true colony strength. A strong 16-frame Langstroth hive delivers roughly 30% more foraging force than two weak 8-frame hives (Farrar, 1937; Delaplane & Mayer, 2000), so grading active frames ensures you pay for real pollination power."
  },
  {
    question: "What happens after I submit my pollination booking request?",
    answer: "Our Kibwezi field team reviews your crop plan and contacts you within 24 hours to confirm colony availability from our 140+ active managed hives across 105+ pollinated acres, deployment timing, and sensor-verified monitoring options."
  },
  {
    question: "Which counties and regions does BeeYield currently serve?",
    answer: "Our primary hub operates in Kibwezi, Makueni County, Kenya, with active deployments across Kibarani, Kiunduani, Mbuinzau, and Kavita. Growers in other Kenyan counties or neighboring East African regions can submit a request to check seasonal transport availability."
  },
  {
    question: "Can I book pollination for a mixed farm with more than one crop?",
    answer: "Yes. Select your primary crop in the dropdown and list your additional crops, block sizes, and staggered bloom dates in the Additional Information field so our team can design one coordinated placement schedule."
  },
  {
    question: "Are the hives monitored after they are delivered to my farm?",
    answer: "Yes. Connected deployments use 21 live IoT units across our Makueni network (20 Apisense VitalSensors + 1 BeeYield PLIP cellular field station paired with 2 Intelligent Hives load-cell weight scales) to track brood temperature, humidity, colony weight, sound cues, and GPS security throughout bloom."
  },
  {
    question: "How should I prepare my orchard or field before hives arrive?",
    answer: "Pause insecticidal sprays before delivery, clear a flat shaded stand with morning sun exposure, provide a nearby clean water source, and share access directions for evening placement so colonies settle calmly before foraging begins."
  }
];

const PollinationRequest = () => {
  const { toast } = useToast();
  const [searchParams] = useSearchParams();
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    phone: "",
    farmName: "",
    location: "",
    cropType: "",
    acres: "",
    pollinationDate: "",
    additionalInfo: ""
  });

  useEffect(() => {
    const cropParam = (searchParams.get("crop") || "").toLowerCase().trim();
    const normalizedCounty = (searchParams.get("county") || "").toLowerCase().trim();
    const matchedCounty = getCountyPseoBySlug(normalizedCounty);
    const aliasMap: Record<string, string> = {
      mangoes: "mango",
      mango: "mango",
      avocados: "avocado",
      avocado: "avocado",
      macadamia: "macadamia",
      citrus: "citrus",
      oranges: "oranges",
      sunflower: "sunflower",
      sunflowers: "sunflower",
      watermelon: "watermelon",
      beans: "beans",
      vegetables: "vegetables",
      maize: "maize",
    };
    setFormData((prev) => ({
      ...prev,
      ...(cropParam && aliasMap[cropParam] ? { cropType: aliasMap[cropParam] } : {}),
      ...(matchedCounty && !prev.location
        ? {
            location: `${matchedCounty.countyName} County, Kenya`,
          }
        : {}),
    }));
  }, [searchParams]);

  const parsedEstimateAcres = Number(formData.acres);
  const selectedCropRate = formData.cropType ? CROP_HIVE_RATES[formData.cropType] : undefined;
  const hasValidEstimate = Boolean(selectedCropRate && Number.isFinite(parsedEstimateAcres) && parsedEstimateAcres > 0);
  const estimatedMinHives = hasValidEstimate && selectedCropRate ? Math.max(1, Math.ceil(selectedCropRate.min * parsedEstimateAcres)) : 0;
  const estimatedMaxHives = hasValidEstimate && selectedCropRate ? Math.max(estimatedMinHives, Math.ceil(selectedCropRate.max * parsedEstimateAcres)) : 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!formData.cropType) {
      toast({
        title: "Crop Type Required",
        description: "Please select the crop type you would like pollinated.",
        variant: "destructive",
      });
      return;
    }

    const parsedAcres = Number(formData.acres);
    if (!Number.isFinite(parsedAcres) || parsedAcres <= 0) {
      toast({
        title: "Valid Acreage Required",
        description: "Please enter a positive number of acres to pollinate.",
        variant: "destructive",
      });
      return;
    }

    setLoading(true);

    try {
      const requestData: IPollinationRequest = {
        full_name: formData.name,
        email: formData.email,
        phone: formData.phone,
        farm_name: formData.farmName,
        farm_location: formData.location,
        crop_type: formData.cropType,
        acres: parsedAcres,
        preferred_start_date: formData.pollinationDate,
        additional_info: formData.additionalInfo
      };

      await submitPollinationRequest(requestData);

      toast({
        title: "Request Submitted!",
        description: "Our team will contact you within 24 hours to discuss your pollination needs.",
      });

      setSubmitted(true);

      // Reset form
      setFormData({
        name: "",
        email: "",
        phone: "",
        farmName: "",
        location: "",
        cropType: "",
        acres: "",
        pollinationDate: "",
        additionalInfo: ""
      });
    } catch (error) {
      console.error(error);
      toast({
        title: "Submission Failed",
        description: error instanceof Error ? error.message : "There was an error submitting your request. Please try again.",
        variant: "destructive"
      });
    } finally {
      setLoading(false);
    }
  };

  const handleChange = (field: string, value: string) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  return (
    <BeeYieldPageShell className="min-h-screen overflow-x-clip py-12 sm:py-20 p-0">
      <SEO
        title="Request Precision Pollination"
        description="Book BeeYield, your partner in pollination in Kenya. Share your crop, acreage, and bloom date for a custom frames-per-acre hive deployment plan."
        keywords="book pollination services Kenya, request beehives for farm, frames per acre calculator, mango avocado sunflower pollination quote, BeeYield"
        url="/pollination-request"
        breadcrumbs={[
          { name: "Home", path: "/" },
          { name: "Request Pollination", path: "/pollination-request" },
        ]}
        faqs={PAGE_FAQS}
      />
      <div className="container mx-auto px-4 sm:px-6">
        <div className="mx-auto max-w-3xl">
          <Breadcrumbs
            items={[
              { name: "Home", path: "/" },
              { name: "Request Pollination", path: "/pollination-request" },
            ]}
            className="mb-6"
          />
          <div className="mb-8 sm:mb-10 text-center">
            <h1 className="mb-4 text-3xl sm:text-5xl lg:text-6xl font-bold tracking-tight leading-tight text-neutral-900">
              Book Precision Pollination
            </h1>
            <p data-aeo-summary="true" className="text-base sm:text-xl text-neutral-600 leading-relaxed max-w-2xl mx-auto">
              Share your crop, farm size, and bloom dates. We will calculate the exact active frames per acre you need and send a clear pollination plan within 24 hours.
            </p>
          </div>

          {/* Verified ROI & Operational Proof Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-8">
            {[
              { value: "9–18%", label: "Observed Yield Lift", sub: "Partner farms (Makueni)" },
              { value: "~30%", label: "More Foraging Force", sub: "16-frame vs 2×8-frame" },
              { value: "105+", label: "Acres Pollinated", sub: "140+ graded hives" },
              { value: "21 IoT", label: "Live Field Sensors", sub: "20 Apisense + 1 PLIP" },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-2xl border border-emerald-200/80 bg-white px-3.5 py-3 text-center shadow-xs"
              >
                <p className="text-lg sm:text-xl font-bold text-beeyield-green leading-tight">{item.value}</p>
                <p className="text-xs font-bold text-neutral-900 mt-0.5">{item.label}</p>
                <p className="text-[11px] text-neutral-500 mt-0.5">{item.sub}</p>
              </div>
            ))}
          </div>

          <Card className={FORM_CARD_CLASS}>
            <CardHeader className="px-5 sm:px-8 pt-6 sm:pt-8 pb-2">
              <CardTitle className="text-xl sm:text-2xl font-bold text-neutral-900">Service Request Form</CardTitle>
            </CardHeader>
            <CardContent className="p-5 sm:p-8 pt-4">
              {submitted ? (
                <FormSuccessState
                  title="Pollination Request Submitted!"
                  description="Thank you for booking precision pollination with BeeYield. Our field team will review your crop plan and contact you within 24 hours."
                  actionLabel="Submit Another Request"
                  onReset={() => setSubmitted(false)}
                />
              ) : (
              <form onSubmit={handleSubmit} className="space-y-6">
                {/* Contact Information */}
                <div className="space-y-4">
                  <h2 className="flex items-center text-base font-bold text-neutral-900">
                    <MapPin className="mr-2 h-4 w-4 text-beeyield-green" />
                    Contact Information
                  </h2>

                  <div className="grid gap-4 md:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="name" className={FORM_LABEL_CLASS}>Full Name *</Label>
                      <Input
                        id="name"
                        value={formData.name}
                        onChange={(e) => handleChange("name", e.target.value)}
                        placeholder="Amina Mwangi"
                        className={FORM_INPUT_CLASS}
                        required
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="email" className={FORM_LABEL_CLASS}>Email *</Label>
                      <Input
                        id="email"
                        type="email"
                        value={formData.email}
                        onChange={(e) => handleChange("email", e.target.value)}
                        placeholder="amina@farmkenya.co.ke"
                        className={FORM_INPUT_CLASS}
                        required
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="phone" className={FORM_LABEL_CLASS}>Phone Number *</Label>
                    <Input
                      id="phone"
                      type="tel"
                      value={formData.phone}
                      onChange={(e) => handleChange("phone", e.target.value)}
                      placeholder="+254 700 000 000"
                      className={FORM_INPUT_CLASS}
                      required
                    />
                  </div>
                </div>

                <div className="h-px bg-neutral-200/70" />

                {/* Farm Information */}
                <div className="space-y-4">
                  <h2 className="flex items-center text-base font-bold text-neutral-900">
                    <Sprout className="mr-2 h-4 w-4 text-beeyield-green" />
                    Farm Information
                  </h2>

                  <div className="space-y-1.5">
                    <Label htmlFor="farmName" className={FORM_LABEL_CLASS}>Farm Name *</Label>
                    <Input
                      id="farmName"
                      value={formData.farmName}
                      onChange={(e) => handleChange("farmName", e.target.value)}
                      placeholder="Kibwezi Valley Orchard"
                      className={FORM_INPUT_CLASS}
                      required
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="location" className={FORM_LABEL_CLASS}>Farm Location *</Label>
                    <Input
                      id="location"
                      value={formData.location}
                      onChange={(e) => handleChange("location", e.target.value)}
                      placeholder="Kibwezi, Makueni County"
                      className={FORM_INPUT_CLASS}
                      required
                    />
                  </div>

                  <div className="grid gap-4 md:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="cropType" className={FORM_LABEL_CLASS}>Crop Type *</Label>
                      <Select value={formData.cropType} onValueChange={(value) => handleChange("cropType", value)}>
                        <SelectTrigger id="cropType" className={FORM_INPUT_CLASS}>
                          <SelectValue placeholder="Select crop type" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="mango">Mango (Apple &amp; Ngowe)</SelectItem>
                          <SelectItem value="avocado">Avocado (Hass &amp; Fuerte)</SelectItem>
                          <SelectItem value="macadamia">Macadamia</SelectItem>
                          <SelectItem value="citrus">Citrus</SelectItem>
                          <SelectItem value="oranges">Oranges</SelectItem>
                          <SelectItem value="sunflower">Sunflower</SelectItem>
                          <SelectItem value="watermelon">Watermelon</SelectItem>
                          <SelectItem value="beans">Beans</SelectItem>
                          <SelectItem value="vegetables">Vegetables</SelectItem>
                          <SelectItem value="maize">Maize (Intercrop Forage)</SelectItem>
                          <SelectItem value="other">Other</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="acres" className={FORM_LABEL_CLASS}>Acres to Pollinate *</Label>
                      <Input
                        id="acres"
                        type="number"
                        step="any"
                        min="0.5"
                        value={formData.acres}
                        onChange={(e) => handleChange("acres", e.target.value)}
                        placeholder="50"
                        className={FORM_INPUT_CLASS}
                        required
                      />
                    </div>
                  </div>

                  {/* Read-only Instant Frames-Per-Acre Estimator */}
                  {hasValidEstimate && selectedCropRate && (
                    <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-beeyield-green">
                          <Calculator className="h-3.5 w-3.5" />
                          Instant Frames-Per-Acre Estimate
                        </span>
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-900">
                          <TrendingUp className="h-3.5 w-3.5 text-beeyield-green" />
                          {selectedCropRate.label} · {parsedEstimateAcres} {parsedEstimateAcres === 1 ? "acre" : "acres"}
                        </span>
                      </div>
                      <p className="text-base sm:text-lg font-bold text-neutral-900">
                        Recommended range: <span className="text-beeyield-green">{estimatedMinHives} to {estimatedMaxHives} strong graded hives</span>
                      </p>
                      <p className="text-xs text-neutral-700 leading-relaxed">
                        {selectedCropRate.note} Final active frames-per-acre count is confirmed during your free orchard assessment.
                      </p>
                    </div>
                  )}
                </div>

                <div className="h-px bg-neutral-200/70" />

                {/* Service Details */}
                <div className="space-y-4">
                  <h2 className="flex items-center text-base font-bold text-neutral-900">
                    <Calendar className="mr-2 h-4 w-4 text-beeyield-green" />
                    Service Details
                  </h2>

                  <div className="space-y-1.5">
                    <Label htmlFor="pollinationDate" className={FORM_LABEL_CLASS}>Preferred Pollination Start Date *</Label>
                    <Input
                      id="pollinationDate"
                      type="date"
                      value={formData.pollinationDate}
                      onChange={(e) => handleChange("pollinationDate", e.target.value)}
                      className={FORM_INPUT_CLASS}
                      required
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="additionalInfo" className={FORM_LABEL_CLASS}>Additional Information</Label>
                    <Textarea
                      id="additionalInfo"
                      value={formData.additionalInfo}
                      onChange={(e) => handleChange("additionalInfo", e.target.value)}
                      placeholder="Tell us about any specific requirements, concerns, or questions you have..."
                      className={FORM_TEXTAREA_CLASS}
                      rows={5}
                    />
                  </div>
                </div>

                <Button type="submit" size="lg" className={`${FORM_SUBMIT_BUTTON_CLASS} h-12`} disabled={loading}>
                  {loading ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Submitting...
                    </>
                  ) : (
                    <>
                      <Send className="mr-2 h-4 w-4" />
                      Submit Pollination Request
                    </>
                  )}
                </Button>

                <div className="rounded-2xl border border-neutral-200 bg-[#FAFAF8] p-4 space-y-3 text-center">
                  <p className="text-sm text-neutral-700 font-medium flex items-center justify-center gap-1.5">
                    <CheckCircle2 className="h-4 w-4 text-beeyield-green shrink-0" />
                    <span>Our Kibwezi field team responds within 24 hours. Need an urgent bloom quote?</span>
                  </p>
                  <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5">
                    <Button asChild variant="outline" size="sm" className="w-full sm:w-auto border-neutral-300 bg-white text-neutral-900 hover:border-beeyield-green hover:text-beeyield-green">
                      <a href="tel:+254742004187">
                        <Phone className="mr-1.5 h-3.5 w-3.5 text-beeyield-green" />
                        Call +254 742 004 187
                      </a>
                    </Button>
                    <Button asChild size="sm" className="w-full sm:w-auto bg-[#25D366] hover:bg-[#1EBE5B] text-white font-semibold">
                      <a
                        href={`https://wa.me/254742004187?text=${encodeURIComponent(
                          formData.cropType && formData.acres
                            ? `Hello BeeYield, I would like a precision pollination quote for ${formData.acres} acres of ${formData.cropType}.`
                            : "Hello BeeYield, I would like a precision pollination quote for my farm."
                        )}`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <MessageCircle className="mr-1.5 h-3.5 w-3.5" />
                        WhatsApp Fast Quote
                      </a>
                    </Button>
                  </div>
                </div>
              </form>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
      <PageFaqSection faqs={PAGE_FAQS} />
    </BeeYieldPageShell>
  );
};

export default PollinationRequest;
