import { useState, useEffect } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { ArrowRight, BookOpen, Calculator, Calendar, CheckCircle2, ClipboardCheck, Cpu, Loader2, MapPin, MessageCircle, Phone, Send, ShieldCheck, Sprout, TrendingUp, Truck } from "lucide-react";

import { submitPollinationRequest, PollinationRequest as IPollinationRequest } from "@/services/contactService";
import { trackLead, trackWhatsAppClick } from "@/lib/analytics";
import { COUNTY_PSEO_PAGES, getCountyPseoBySlug } from "@/data/pseo/countiesPseo";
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

const DEPLOYMENT_STEPS = [
  {
    step: "01",
    icon: ClipboardCheck,
    title: "Orchard Audit & Bloom Window Mapping",
    description:
      "Within 24 hours of your request, our Kibwezi agronomy team reviews your crop variety, acreage, local weather outlook, and neighboring wild forage so colonies arrive right at 10–15% open bloom instead of drifting to competing flowers.",
  },
  {
    step: "02",
    icon: Sprout,
    title: "Frames-Per-Acre Colony Grading",
    description:
      "Rather than renting unverified boxes, every hive is physically inspected and graded for active frames of bees, sealed brood, and laying queen strength. A strong 16-frame Langstroth colony supplies roughly 30% more foraging force than two weak 8-frame hives.",
  },
  {
    step: "03",
    icon: Truck,
    title: "Evening Delivery & 24/7 IoT Monitoring",
    description:
      "Colonies are transported and positioned after dusk on shaded, ant-protected stands facing morning sun. Connected deployments include Apisense VitalSensors and BeeYield PLIP telemetry tracking brood temperature (34–36 °C), humidity, weight, acoustics, and GPS.",
  },
  {
    step: "04",
    icon: Cpu,
    title: "Mid-Bloom Verification & Yield Report",
    description:
      "If telemetry flags heat stress, swarming risk, or foraging slowdown during bloom, field technicians swap or reinforce hives promptly. After petal fall, you receive a clear pollination summary covering active frames delivered, flight windows, and next-season planning.",
  },
];

const CROP_GUIDE_TABLE = [
  { crop: "Mango (Apple & Ngowe)", to: "/crops/mangoes", rate: "1–2 strong hives / acre", entry: "10–15% open panicles", benefit: "Higher hermaphrodite flower visitation and 9–18% observed yield lift on Makueni orchards." },
  { crop: "Avocado (Hass & Fuerte)", to: "/crops/avocados", rate: "2–4 strong hives / acre", entry: "Early Type A/B overlap", benefit: "Bridges male-female dichogamous bloom windows for stronger export-grade fruit set." },
  { crop: "Macadamia", to: "/crops-we-pollinate", rate: "2–3 strong hives / acre", entry: "10% raceme opening", benefit: "Boosts nut retention across concentrated highland flowering windows." },
  { crop: "Citrus & Oranges", to: "/crops/citrus", rate: "2–3 strong hives / acre", entry: "Early blossom flush", benefit: "Supports even fruit sizing, higher juice Brix, and reduced early fruitlet drop." },
  { crop: "Sunflower", to: "/crops/sunflower", rate: "1.5–3 strong hives / acre", entry: "10–20% head opening", benefit: "Improves center-head seed fill and oil content across commercial blocks." },
  { crop: "Watermelon", to: "/crops-we-pollinate", rate: "1.5–3 strong hives / acre", entry: "First female flowers", benefit: "Delivers repeated morning pollen visits needed for symmetric, sweet melons." },
  { crop: "Beans & Field Crops", to: "/crops/beans", rate: "1–2 strong hives / acre", entry: "5–10% initial bloom", benefit: "Strengthens pod fill and synchronizes harvest maturity on smallholder and estate plots." },
];

const ORCHARD_CHECKLIST = [
  "Pause insecticidal and bee-toxic sprays at least 7 days before hive arrival and coordinate any urgent fungicide applications with our field lead.",
  "Prepare flat, dry, lightly shaded stand pads with clear vehicle access for safe evening offloading and morning sun exposure.",
  "Provide a clean, shallow water source (with floating twigs or stones) within 50–100 meters so foragers spend energy on blossoms instead of water flights.",
  "Share orchard block maps, staggered cultivar bloom dates, and gate contact numbers so placement matches peak floral receptivity.",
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

      trackLead({
        source: "pollination_request_form",
        label: formData.cropType,
        cropType: formData.cropType,
        acres: parsedAcres,
        value: Math.max(1, Math.round(parsedAcres)),
      });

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
        keywords="book pollination services Kenya, precision pollination services Kenya, request beehives for farm, frames per acre calculator, mango avocado sunflower pollination quote, BeeYield"
        url="/pollination-request"
        breadcrumbs={[
          { name: "Home", path: "/" },
          { name: "Request Pollination", path: "/pollination-request" },
        ]}
        faqs={PAGE_FAQS}
        schema={{
          "@context": "https://schema.org",
          "@type": "Service",
          name: "BeeYield Precision Pollination Booking & Frames-Per-Acre Deployment",
          serviceType: "Precision Pollination Services Kenya",
          provider: {
            "@type": "Organization",
            name: "BeeYield",
            url: "https://www.beeyield.com/",
          },
          areaServed: {
            "@type": "Country",
            name: "Kenya",
          },
          description:
            "Sensor-verified precision pollination hive rentals in Kenya graded by active frames per acre, monitored 24/7 with Apisense VitalSensors and BeeYield PLIP telemetry.",
        }}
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
                        onClick={() => {
                          trackWhatsAppClick("pollination_request_fast_quote", {
                            crop_type: formData.cropType || undefined,
                            acres: parsedEstimateAcres > 0 ? parsedEstimateAcres : undefined,
                          });
                          trackLead({
                            source: "pollination_whatsapp_quote",
                            label: formData.cropType || "general_pollination",
                            cropType: formData.cropType || undefined,
                            acres: parsedEstimateAcres > 0 ? parsedEstimateAcres : undefined,
                          });
                        }}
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

      {/* How BeeYield Precision Pollination Works */}
      <section className="mt-16 border-t border-neutral-200/80 bg-[#F9F7F2] py-14 sm:py-16">
        <div className="container mx-auto px-4 sm:px-6 max-w-6xl space-y-12">
          <div className="max-w-3xl mx-auto text-center space-y-3">
            <p className="text-xs font-bold uppercase tracking-wider text-beeyield-green">
              Precision Pollination Process · Kenya
            </p>
            <h2 className="text-2xl sm:text-4xl font-bold tracking-tight text-neutral-900">
              How BeeYield Precision Pollination Works From Booking to Harvest
            </h2>
            <p className="text-sm sm:text-base text-neutral-600 leading-relaxed">
              Every commercial orchard and smallholder block has its own flowering curve, microclimate, and spray calendar. As your partner in pollination, BeeYield replaces guesswork hive-box rentals with a four-step frames-per-acre workflow verified by 24/7 in-hive IoT telemetry.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
            {DEPLOYMENT_STEPS.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.step}
                  className="rounded-2xl border border-neutral-200/80 bg-white p-6 shadow-xs flex flex-col gap-3"
                >
                  <div className="flex items-center justify-between">
                    <div className="h-10 w-10 rounded-xl bg-beeyield-green/10 text-beeyield-green flex items-center justify-center">
                      <Icon className="h-5 w-5" />
                    </div>
                    <span className="text-xs font-bold uppercase tracking-wider text-neutral-400">
                      Step {item.step}
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-neutral-900 leading-snug">
                    {item.title}
                  </h3>
                  <p className="text-xs sm:text-sm text-neutral-600 leading-relaxed">
                    {item.description}
                  </p>
                </div>
              );
            })}
          </div>

          {/* Crop Stocking & Bloom Timing Guide */}
          <div className="rounded-3xl border border-neutral-200/80 bg-white p-6 sm:p-8 shadow-xs space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div className="space-y-1.5">
                <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-neutral-900">
                  Recommended Hive Stocking Rates &amp; Bloom Entry Timing
                </h2>
                <p className="text-sm text-neutral-600 max-w-2xl">
                  Use these field benchmarks to estimate colony strength before submitting your booking. Final frames-per-acre allocation accounts for tree canopy density, competing wild flora, and local wind speed.
                </p>
              </div>
              <Link
                to="/crops-we-pollinate"
                className="inline-flex items-center gap-1.5 text-sm font-bold text-beeyield-green hover:underline shrink-0"
              >
                <span>Kenyan Crop Pollination Guides</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-neutral-200 text-xs uppercase tracking-wider text-neutral-500">
                    <th className="py-3 pr-4 font-bold">Crop</th>
                    <th className="py-3 px-4 font-bold">Typical Stocking</th>
                    <th className="py-3 px-4 font-bold">Ideal Delivery Timing</th>
                    <th className="py-3 pl-4 font-bold">Key Yield Benefit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {CROP_GUIDE_TABLE.map((row) => (
                    <tr key={row.crop} className="hover:bg-[#FAFAF8] transition-colors">
                      <td className="py-3.5 pr-4 font-bold text-neutral-900 whitespace-nowrap">
                        <Link to={row.to} className="text-beeyield-green hover:underline">
                          {row.crop}
                        </Link>
                      </td>
                      <td className="py-3.5 px-4 font-semibold text-neutral-800 whitespace-nowrap">
                        {row.rate}
                      </td>
                      <td className="py-3.5 px-4 text-neutral-600 whitespace-nowrap">
                        {row.entry}
                      </td>
                      <td className="py-3.5 pl-4 text-neutral-600">
                        {row.benefit}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Pre-Arrival Checklist & County Dispatch Corridors */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-6 rounded-3xl border border-neutral-200/80 bg-white p-6 sm:p-8 shadow-xs space-y-4">
              <div className="flex items-center gap-2 text-beeyield-green font-bold text-xs uppercase tracking-wider">
                <ShieldCheck className="h-4 w-4" />
                <span>Orchard Readiness &amp; Bee Safety</span>
              </div>
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-neutral-900">
                Pre-Delivery Orchard Checklist
              </h2>
              <p className="text-sm text-neutral-600 leading-relaxed">
                A few simple steps before evening delivery keep colonies calm, maximize flower visitation in the first 48 hours, and protect honey bees from pesticide exposure.
              </p>
              <ul className="space-y-3 pt-1">
                {ORCHARD_CHECKLIST.map((point, idx) => (
                  <li key={idx} className="flex items-start gap-2.5 text-sm text-neutral-700 leading-relaxed">
                    <CheckCircle2 className="h-4 w-4 text-beeyield-green shrink-0 mt-1" />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="lg:col-span-6 rounded-3xl border border-neutral-200/80 bg-white p-6 sm:p-8 shadow-xs space-y-4 flex flex-col justify-between">
              <div className="space-y-4">
                <div className="flex items-center gap-2 text-beeyield-green font-bold text-xs uppercase tracking-wider">
                  <MapPin className="h-4 w-4" />
                  <span>Kibwezi Hub &amp; Regional Dispatch</span>
                </div>
                <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-neutral-900">
                  Kenyan Counties Served by BeeYield
                </h2>
                <p className="text-sm text-neutral-600 leading-relaxed">
                  Our 140+ managed Langstroth hives operate out of Kibwezi, Makueni County, with seasonal pollination planning and partner dispatches across Kenya&apos;s primary orchard and horticultural belts. Select your county to view local bloom calendars and hive estimates:
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  {COUNTY_PSEO_PAGES.map((county) => (
                    <Link
                      key={county.slug}
                      to={`/pollination/${county.slug}`}
                      className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50/70 px-3 py-1.5 text-xs font-bold text-emerald-900 hover:bg-beeyield-green hover:text-white hover:border-beeyield-green transition-colors"
                    >
                      <span>{county.countyName}</span>
                    </Link>
                  ))}
                </div>
              </div>

              <div className="pt-4 mt-4 border-t border-neutral-200/80 flex flex-wrap items-center gap-x-4 gap-y-2.5 text-xs font-bold text-beeyield-green">
                <Link to="/blogs/pairing-drip-irrigation-bloom-phenology-precision-pollination" className="inline-flex items-center gap-1 hover:underline">
                  <BookOpen className="h-3.5 w-3.5" />
                  <span>Pairing Drip Irrigation &amp; Bloom Phenology</span>
                </Link>
                <Link to="/blogs/farm-yield-improvement-strategies-kenya-precision-pollination" className="inline-flex items-center gap-1 hover:underline">
                  <BookOpen className="h-3.5 w-3.5" />
                  <span>Kenya Farm Yield Improvement Strategies</span>
                </Link>
                <Link to="/blogs/how-precision-pollination-boosts-farm-yields" className="inline-flex items-center gap-1 hover:underline">
                  <BookOpen className="h-3.5 w-3.5" />
                  <span>How Precision Pollination Boosts Farm Yields</span>
                </Link>
                <Link to="/precision-pollination" className="inline-flex items-center gap-1 hover:underline">
                  <span>Frames-Per-Acre Model</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      <PageFaqSection faqs={PAGE_FAQS} />
    </BeeYieldPageShell>
  );
};

export default PollinationRequest;
