import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { Calendar, Loader2, MapPin, Send, Sprout } from "lucide-react";

import { submitPollinationRequest, PollinationRequest as IPollinationRequest } from "@/services/contactService";
import { BeeYieldPageShell } from "@/components/beeyield/BeeYieldUI";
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
    question: "How far in advance should I book BeeYield pollination hives?",
    answer: "Submit your crop, acreage, and expected bloom window 3 to 6 weeks before flowering so our team can inspect, grade, and stage strong colonies ready for 10 to 15% bloom delivery."
  },
  {
    question: "What information do growers need to submit a pollination request?",
    answer: "Provide your contact details, farm name and location, crop type (such as mango, citrus, oranges, beans, sunflower, maize, or vegetables), total acreage to pollinate, and your preferred pollination start date."
  },
  {
    question: "Why does BeeYield use frames-per-acre instead of a flat hive box count?",
    answer: "Box counts do not reflect true colony strength. Grading active frames of bees lets BeeYield match exact pollination power to your crop and acreage so you pay for real foraging strength rather than empty supers."
  },
  {
    question: "What happens after I submit my pollination booking request?",
    answer: "Our Kibwezi field team reviews your crop plan and contacts you within 24 hours to confirm colony availability from our 140+ hive network across 105+ acres, deployment timing, and sensor-verified monitoring options."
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
    answer: "Yes. Connected hives include Apisense VitalSensor in-hive monitoring (20 live units across our field network) and PLIP scale telemetry (1 station, 2 scales) to track temperature, humidity, colony weight, sound cues, and GPS security throughout bloom."
  },
  {
    question: "How should I prepare my orchard or field before hives arrive?",
    answer: "Pause insecticidal sprays before delivery, clear a flat shaded stand with morning sun exposure, provide a nearby clean water source, and share access directions for evening placement so colonies settle calmly before foraging begins."
  }
];

const PollinationRequest = () => {
  const { toast } = useToast();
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
        description="Book sensor-verified precision pollination for your Kenyan farm. Tell us your crop, acreage, and bloom date to get a custom frames-per-acre hive plan."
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
          <div className="mb-8 sm:mb-12 text-center">
            <h1 className="mb-4 text-3xl sm:text-5xl lg:text-6xl font-bold tracking-tight leading-tight text-neutral-900">
              Book Precision Pollination
            </h1>
            <p data-aeo-summary="true" className="text-base sm:text-xl text-neutral-600 leading-relaxed max-w-2xl mx-auto">
              Share your crop, farm size, and bloom dates. We will calculate the exact frames per acre you need and send a clear pollination plan.
            </p>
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
                          <SelectItem value="mango">Mango</SelectItem>
                          <SelectItem value="oranges">Oranges</SelectItem>
                          <SelectItem value="citrus">Citrus</SelectItem>
                          <SelectItem value="maize">Maize</SelectItem>
                          <SelectItem value="vegetables">Vegetables</SelectItem>
                          <SelectItem value="beans">Beans</SelectItem>
                          <SelectItem value="sunflower">Sunflower</SelectItem>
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

                <p className="text-center text-sm text-neutral-600">
                  Our team typically responds within 24 hours. For urgent requests, please call us directly.
                </p>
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
