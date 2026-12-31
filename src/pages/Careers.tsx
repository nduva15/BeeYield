
import { Link } from "react-router-dom";
import { MapPin, Globe, Heart, Zap, Database, Cpu, Sun, Users, Compass, Briefcase, ArrowRight, ArrowLeft, Upload, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { StoryHeroBackground } from "@/components/StoryHeroBackground";
import { Card, CardContent } from "@/components/ui/card";
import { useState, useEffect } from "react";
import { supabase } from "@/lib/supabase";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { submitCareerApplication } from "@/services/contactService";
import { BeeYieldPageShell } from "@/components/beeyield/BeeYieldUI";
import SEO, { type SEOFaqItem } from "@/components/SEO";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { PageFaqSection } from "@/components/PageFaqSection";
import { sanitizeHtml } from "@/lib/sanitizeHtml";
import {
  FORM_CARD_CLASS,
  FORM_INPUT_CLASS,
  FORM_LABEL_CLASS,
  FORM_SUBMIT_BUTTON_CLASS,
  FormSuccessState,
} from "@/components/forms/UnifiedFormPrimitives";

interface Job {
  id: string;
  title: string;
  department: string;
  location: string;
  type: string;
  description_html: string;
  salary_range: string;
  is_active: boolean;
  posted_at: string;
}

const PAGE_FAQS: SEOFaqItem[] = [
  {
    question: "Where are BeeYield roles located?",
    answer:
      "BeeYield careers are currently available only in Kenya, centered around our field operations in Makueni County (Kibwezi). Each job listing specifies whether a role is on-site, hybrid, or remote within Kenya.",
  },
  {
    question: "What kind of work do teams do at BeeYield?",
    answer:
      "BeeYield combines ag-tech engineering with hands-on apiculture. Teams work on sensor-verified precision pollination, in-hive IoT monitoring data, colony health analytics and AI, mobile beekeeping tools, and QR-traceable honey supply chains.",
  },
  {
    question: "How do I apply for an open position at BeeYield?",
    answer:
      "Select any active role on this page to view its details and requirements, then complete the application form with your full name, email, phone number, optional LinkedIn URL, and a PDF resume (maximum 5 MB).",
  },
  {
    question: "What if there are no open positions listed right now?",
    answer:
      "Active roles are loaded live from BeeYield's hiring board. If no openings are listed right now, check back regularly as we grow in Makueni County, or follow updates on The Buzz Blog.",
  },
  {
    question: "Do field roles require prior beekeeping experience with African honeybees?",
    answer:
      "Hands-on apiary roles benefit from familiarity with Apis mellifera scutellata handling and protective gear, while engineering, software, and commercial roles receive structured field orientation at our Kibwezi apiary.",
  },
  {
    question: "Does BeeYield offer internships or graduate placements in Kenya?",
    answer:
      "Yes. As openings arise in agronomy, IT, IoT data analysis, and field operations, we post seasonal and graduate opportunities directly on this board for candidates based in Kenya.",
  },
  {
    question: "What format should my CV be when applying online?",
    answer:
      "Please upload your CV as a PDF file under 5 MB. Including a phone number with country code (+254) and an optional LinkedIn profile helps our hiring team review your application faster.",
  },
  {
    question: "How soon will I hear back after submitting an application?",
    answer:
      "Once your PDF resume is submitted, our hiring team records your application under your email address and reviews candidates on a rolling basis as each role moves into interviews.",
  },
];

const Careers = () => {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedJob, setSelectedJob] = useState<Job | null>(null);

  // Form State
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [submittedEmail, setSubmittedEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [linkedin, setLinkedin] = useState("");
  const [resume, setResume] = useState<File | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [uploadSuccess, setUploadSuccess] = useState(false);

  useEffect(() => {
    fetchJobs();
  }, []);

  const fetchJobs = async () => {
    try {
      if (!supabase) return;
      const { data, error } = await supabase
        .from('jobs')
        .select('*')
        .eq('is_active', true)
        .order('created_at', { ascending: false });

      if (error) {
        console.error('Supabase error:', error);
        throw error;
      }
      setJobs(data || []);
    } catch (error) {
      console.error('Error fetching jobs:', error);
      toast.error('Could not load current openings. Please try again later.');
      setJobs([]);
    } finally {
      setLoading(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      if (file.size > 5 * 1024 * 1024) {
        toast.error("File size must be less than 5MB");
        return;
      }
      if (file.type !== "application/pdf") {
        toast.error("Only PDF files are allowed");
        return;
      }
      setResume(file);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedJob) return;
    if (!resume) {
      toast.error("Please upload your resume");
      return;
    }

    setIsSubmitting(true);

    try {
      const applicantEmail = email.trim();
      const formData = new FormData();
      formData.append('job_id', selectedJob.id);
      formData.append('job_title', selectedJob.title);
      formData.append('full_name', fullName.trim());
      formData.append('email', applicantEmail);
      formData.append('phone', phone.trim());
      if (linkedin.trim()) {
        formData.append('linkedin_url', linkedin.trim());
      }
      formData.append('resume', resume);

      const response = await submitCareerApplication(formData);

      setSubmittedEmail(applicantEmail);
      setUploadSuccess(true);
      toast.success(response?.message || "Application received! We will contact you shortly.");

      // Cleanup
      setFullName("");
      setEmail("");
      setPhone("");
      setLinkedin("");
      setResume(null);

    } catch (error: any) {
      console.error('Submission error:', error);
      toast.error(error.message || "Failed to submit application");
    } finally {
      setIsSubmitting(false);
    }
  };

  const jobPostingSchema = jobs.length > 0
    ? {
        "@context": "https://schema.org",
        "@graph": jobs.map((job) => ({
          "@type": "JobPosting",
          title: job.title,
          description: job.description_html
            ? job.description_html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 500)
            : `${job.title} in BeeYield's ${job.department} team in Kenya.`,
          datePosted: (job.posted_at || "2026-12-21").slice(0, 10),
          employmentType: job.type || "FULL_TIME",
          hiringOrganization: {
            "@type": "Organization",
            name: "BeeYield",
            sameAs: "https://www.beeyield.com",
            logo: "https://www.beeyield.com/logo.png",
          },
          jobLocation: {
            "@type": "Place",
            address: {
              "@type": "PostalAddress",
              addressLocality: job.location || "Kibwezi",
              addressRegion: "Makueni",
              addressCountry: "KE",
            },
          },
        })),
      }
    : undefined;

  const seoElement = (
    <SEO
      title="Careers in Pollination & AgTech"
      description="Join BeeYield, your partner in pollination in Kenya, building sensor-verified precision pollination, bee health AI, and traceable honey systems."
      url="/careers"
      modifiedTime="2026-12-21"
      faqs={PAGE_FAQS}
      schema={jobPostingSchema}
      breadcrumbs={[
        { name: "Home", path: "/" },
        { name: "About BeeYield", path: "/about" },
        { name: "Careers", path: "/careers" },
      ]}
    />
  );

  if (selectedJob) {
    return (
      <BeeYieldPageShell className="min-h-screen bg-background py-12 px-4 md:px-8 p-0">
        {seoElement}
        <div className="max-w-7xl mx-auto">
          <Button
            variant="ghost"
            onClick={() => { setSelectedJob(null); setUploadSuccess(false); }}
            className="mb-8 hover:bg-muted group"
          >
            <ArrowLeft className="mr-2 h-4 w-4 group-hover:-translate-x-1 transition-transform" /> Back to Jobs
          </Button>

          {uploadSuccess ? (
            <Card className={`max-w-lg mx-auto ${FORM_CARD_CLASS}`}>
              <CardContent className="p-8">
                <FormSuccessState
                  title="Application Received!"
                  description={
                    <>
                      Thanks for applying to be a <strong>{selectedJob.title}</strong>.
                      {submittedEmail ? ` We've recorded your application under ${submittedEmail} and will follow up shortly.` : " Our hiring team will follow up shortly."}
                    </>
                  }
                  actionLabel="Browse More Jobs"
                  onReset={() => {
                    setSelectedJob(null);
                    setUploadSuccess(false);
                    setSubmittedEmail("");
                  }}
                />
              </CardContent>
            </Card>
          ) : (
            <div className="grid lg:grid-cols-3 gap-12 animate-in fade-in slide-in-from-bottom-4 duration-500">
              {/* Left Column: Job Description */}
              <div className="lg:col-span-2 space-y-8">
                <div>
                  <h1 className="text-4xl font-bold text-foreground mb-4">{selectedJob.title}</h1>
                  <div className="flex flex-wrap gap-4 text-muted-foreground mb-6">
                    <div className="flex items-center gap-1.5 bg-secondary/50 px-3 py-1 rounded-full text-sm">
                      <MapPin className="h-4 w-4" /> {selectedJob.location}
                    </div>
                    <div className="flex items-center gap-1.5 bg-secondary/50 px-3 py-1 rounded-full text-sm">
                      <Briefcase className="h-4 w-4" /> {selectedJob.type}
                    </div>
                    <div className="flex items-center gap-1.5 bg-secondary/50 px-3 py-1 rounded-full text-sm">
                      <Users className="h-4 w-4" /> {selectedJob.department}
                    </div>
                  </div>
                </div>

                <Card className="border-none shadow-sm bg-card/50">
                  <CardContent className="p-8 prose prose-gray max-w-none">
                    <div dangerouslySetInnerHTML={{ __html: sanitizeHtml(selectedJob.description_html || "") }} />

                    {!selectedJob.description_html && (
                      <div className="space-y-6">
                        <h2>About the role</h2>
                        <p>
                          As a key member of the {selectedJob.department} team, you will be responsible for
                          driving innovation and ensuring the highest standards of quality in your work.
                        </p>
                        <h2>Responsibilities</h2>
                        <ul>
                          <li>Collaborate with cross-functional teams</li>
                          <li>Drive project timelines and deliverables</li>
                          <li>Maintain high code/operational quality</li>
                        </ul>
                        <h2>Requirements</h2>
                        <ul>
                          <li>3+ years of relevant experience</li>
                          <li>Strong communication skills</li>
                          <li>Passion for ag-tech and sustainability</li>
                        </ul>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>

              {/* Right Column: Sticky Application Form */}
              <div className="lg:col-span-1">
                <div className="sticky top-8">
                  <Card className={FORM_CARD_CLASS}>
                    <div className="h-1.5 bg-beeyield-green w-full" />
                    <CardContent className="p-6 sm:p-7">
                      <h2 className="text-xl font-bold text-neutral-900 mb-5">Apply for this role</h2>
                      <form onSubmit={handleSubmit} className="space-y-4">
                        <div className="space-y-1.5">
                          <Label htmlFor="fullName" className={FORM_LABEL_CLASS}>Full Name *</Label>
                          <Input
                            id="fullName"
                            required
                            placeholder="Timothy Nduva"
                            value={fullName}
                            onChange={(e) => setFullName(e.target.value)}
                            className={FORM_INPUT_CLASS}
                          />
                        </div>

                        <div className="space-y-1.5">
                          <Label htmlFor="email" className={FORM_LABEL_CLASS}>Email *</Label>
                          <Input
                            id="email"
                            type="email"
                            required
                            placeholder="timothy@example.com"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            className={FORM_INPUT_CLASS}
                          />
                        </div>

                        <div className="space-y-1.5">
                          <Label htmlFor="phone" className={FORM_LABEL_CLASS}>Phone *</Label>
                          <Input
                            id="phone"
                            type="tel"
                            required
                            placeholder="+254 700 000 000"
                            value={phone}
                            onChange={(e) => setPhone(e.target.value)}
                            className={FORM_INPUT_CLASS}
                          />
                        </div>

                        <div className="space-y-1.5">
                          <Label htmlFor="linkedin" className={FORM_LABEL_CLASS}>LinkedIn URL (Optional)</Label>
                          <Input
                            id="linkedin"
                            type="url"
                            placeholder="https://linkedin.com/in/..."
                            value={linkedin}
                            onChange={(e) => setLinkedin(e.target.value)}
                            className={FORM_INPUT_CLASS}
                          />
                        </div>

                        <div className="space-y-1.5">
                          <Label className={FORM_LABEL_CLASS}>Resume / CV (PDF) *</Label>
                          <div className="border-2 border-dashed border-neutral-200 hover:border-beeyield-green rounded-xl p-5 transition-colors text-center cursor-pointer relative bg-neutral-50/60">
                            <input
                              type="file"
                              accept=".pdf"
                              aria-label="Upload resume or CV in PDF format"
                              onChange={handleFileChange}
                              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                            />
                            <div className="flex flex-col items-center gap-1.5">
                              <Upload className="h-7 w-7 text-neutral-400" />
                              {resume ? (
                                <div className="text-xs font-semibold text-beeyield-green break-all bg-beeyield-green/10 px-2.5 py-1 rounded-lg">
                                  {resume.name}
                                </div>
                              ) : (
                                <>
                                  <span className="text-sm font-semibold text-neutral-700">Click to upload</span>
                                  <span className="text-xs text-neutral-500">PDF only (Max 5MB)</span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>

                        <Button type="submit" className={`${FORM_SUBMIT_BUTTON_CLASS} mt-2`} size="lg" disabled={isSubmitting}>
                          {isSubmitting ? (
                            <>
                              <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Submitting...
                            </>
                          ) : (
                            "Send Application"
                          )}
                        </Button>
                      </form>
                    </CardContent>
                  </Card>
                </div>
              </div>
            </div>
          )}
        </div>
      </BeeYieldPageShell>
    );
  }

  return (
    <BeeYieldPageShell className="min-h-screen bg-background p-0 overflow-x-clip">
      {seoElement}
      {/* Hero Section */}
      <section className="relative py-16 sm:py-24 overflow-hidden border-b border-neutral-100">
        <StoryHeroBackground />
        <div className="container mx-auto px-4 sm:px-6 relative z-10 text-center max-w-4xl">
          <Breadcrumbs
            items={[
              { name: "Home", path: "/" },
              { name: "About BeeYield", path: "/about" },
              { name: "Careers", path: "/careers" },
            ]}
            className="mb-6 justify-center"
          />
          <Badge className="mb-6 bg-primary/10 text-primary border-primary/20">
            Join the Hive
          </Badge>
          <h1 className="text-3xl sm:text-5xl lg:text-6xl font-bold mb-6 tracking-tight text-foreground">
            Join Us to Make <br /> an Impact
          </h1>
          <p data-aeo-summary="true" className="text-base sm:text-xl text-muted-foreground leading-relaxed mb-8">
            Join BeeYield in Kenya to build sensor-verified precision pollination, bee health AI (BeeVision, BeeSound, Ceba AI), and QR-traceable Kenyan raw honey supply chains rooted in Kibwezi, Makueni County.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <Button size="lg" className="w-full sm:w-auto sm:min-w-[200px] shadow-md" onClick={() => document.getElementById('openings')?.scrollIntoView({ behavior: 'smooth' })}>
              View Openings
            </Button>
            <Button size="lg" variant="outline" className="w-full sm:w-auto sm:min-w-[200px] bg-white border-neutral-300 text-neutral-900 hover:border-beeyield-green hover:text-beeyield-green" asChild>
              <Link to="/about">About BeeYield (Dec 2020–2026)</Link>
            </Button>
          </div>
        </div>
      </section>

      {/* Intro Section */}
      <section className="py-16 sm:py-24 bg-background">
        <div className="container mx-auto px-4 sm:px-6 max-w-5xl">
          <div className="grid md:grid-cols-2 gap-10 sm:gap-16 items-start">
            <div>
              <h2 className="text-4xl sm:text-6xl font-bold mb-6 text-primary">Hi!</h2>
              <p className="text-base sm:text-lg text-muted-foreground leading-relaxed mb-6">
                We get it. Choosing your next job is one of the most important decisions you get to make. There are many companies to choose from, each with different cultures, compensation, and missions. In the end it comes down to this: what matters to you is what matters.
              </p>
            </div>
            <div className="bg-secondary/30 p-8 rounded-2xl border border-secondary">
              <h3 className="text-2xl font-bold mb-4 text-foreground">So why choose us?</h3>
              <p className="text-muted-foreground mb-6">
                Well for one thing we're one of the fastest-growing ag-tech companies with a genuine mission: BeeYield combines a passion for technology to improve pollination and crop outcomes, while ensuring beekeepers and their bees continue to thrive.
              </p>
              <div className="flex items-center gap-3 font-medium text-foreground">
                <Heart className="h-5 w-5 text-primary" />
                <span>Balance is key</span>
              </div>
              <p className="text-sm text-muted-foreground mt-2 ml-8">
                We keep things fun and lighthearted, but our commitment to our mission is unwavering.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Values Grid */}
      <section className="py-24 bg-muted/30">
        <div className="container mx-auto px-4">
          <div className="text-center mb-16">
            <h2 className="text-3xl font-bold mb-4 text-foreground">What to know about our story</h2>
            <div className="w-20 h-1 bg-primary mx-auto rounded-full" />
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-8 max-w-6xl mx-auto">
            <Card className="border-none shadow-lg hover:shadow-xl transition-all h-full">
              <CardContent className="p-6">
                <div className="bg-blue-100 w-12 h-12 rounded-lg flex items-center justify-center mb-4">
                  <Compass className="h-6 w-6 text-blue-600" />
                </div>
                <h3 className="text-xl font-bold mb-3 text-foreground">We are Pioneers</h3>
                <p className="text-muted-foreground text-sm leading-relaxed">
                  We aim to improve pollination by using technology to deliver predictability and precision to the process.
                </p>
              </CardContent>
            </Card>

            <Card className="border-none shadow-lg hover:shadow-xl transition-all h-full">
              <CardContent className="p-6">
                <div className="bg-purple-100 w-12 h-12 rounded-lg flex items-center justify-center mb-4">
                  <Cpu className="h-6 w-6 text-purple-600" />
                </div>
                <h3 className="text-xl font-bold mb-3 text-foreground">We are Technologists</h3>
                <p className="text-muted-foreground text-sm leading-relaxed">
                  We believe in the power of technology to improve crop yields and support the food supply.
                </p>
              </CardContent>
            </Card>

            <Card className="border-none shadow-lg hover:shadow-xl transition-all h-full">
              <CardContent className="p-6">
                <div className="bg-yellow-100 w-12 h-12 rounded-lg flex items-center justify-center mb-4">
                  <Sun className="h-6 w-6 text-yellow-600" />
                </div>
                <h3 className="text-xl font-bold mb-3 text-foreground">We are Optimists</h3>
                <p className="text-muted-foreground text-sm leading-relaxed">
                  We believe pollination does not have to be a zero-sum game. All stakeholders can benefit from our solution.
                </p>
              </CardContent>
            </Card>

            <Card className="border-none shadow-lg hover:shadow-xl transition-all h-full">
              <CardContent className="p-6">
                <div className="bg-green-100 w-12 h-12 rounded-lg flex items-center justify-center mb-4">
                  <Users className="h-6 w-6 text-[#1B9157]" />
                </div>
                <h3 className="text-xl font-bold mb-3 text-foreground">We are Bridge Builders</h3>
                <p className="text-muted-foreground text-sm leading-relaxed">
                  Our work positions us to be leaders in the field of pollinator health and welfare. We embrace this responsibility.
                </p>
              </CardContent>
            </Card>

            <Card className="border-none shadow-lg hover:shadow-xl transition-all h-full">
              <CardContent className="p-6">
                <div className="bg-indigo-100 w-12 h-12 rounded-lg flex items-center justify-center mb-4">
                  <Database className="h-6 w-6 text-indigo-600" />
                </div>
                <h3 className="text-xl font-bold mb-3 text-foreground">We are Data-Driven</h3>
                <p className="text-muted-foreground text-sm leading-relaxed">
                  At BeeYield, we like to say, "If you can measure it, you can monitor it." A science-based approach guides all our decision-making.
                </p>
              </CardContent>
            </Card>

            <Card className="border-none shadow-lg hover:shadow-xl transition-all h-full">
              <CardContent className="p-6">
                <div className="bg-orange-100 w-12 h-12 rounded-lg flex items-center justify-center mb-4">
                  <Zap className="h-6 w-6 text-orange-600" />
                </div>
                <h3 className="text-xl font-bold mb-3 text-foreground">Knowledge Hub</h3>
                <p className="text-muted-foreground text-sm leading-relaxed">
                  We're building a bee knowledge hub so beekeepers can manage hives from their phones.
                </p>
              </CardContent>
            </Card>
          </div>
        </div>
      </section>

      {/* Innovation DNA Extra Section */}
      <section className="py-16 sm:py-20 bg-[#F9F7F2] border-y border-neutral-200">
        <div className="container mx-auto px-4 sm:px-6 max-w-4xl text-center">
          <h2 className="text-3xl font-bold mb-5 text-neutral-900">Built for Progress</h2>
          <p className="text-base sm:text-lg text-neutral-700 leading-relaxed mb-8">
            Using data analytics, we're studying colony behavior to better understand and support bee health. At the same time, growers are using our precision pollination platform to strengthen crop outcomes across Makueni County.
          </p>
          <Button size="lg" className="w-full sm:w-auto sm:min-w-[200px] gap-2 font-bold" asChild>
            <Link to="/blogs">
              BeeYield Field Agronomy Journal <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
        </div>
      </section>

      {/* Jobs Section */}
      <section id="openings" className="py-24 bg-background">
        <div className="container mx-auto px-4 max-w-5xl">
          <div className="text-center mb-12">
            <h2 className="text-4xl font-bold mb-4 text-foreground">Make Your Next Choice</h2>
            <p className="text-muted-foreground max-w-2xl mx-auto mb-8">
              If you're seeking a new role, one that truly aligns with your goals, we'd love to be part of your journey! Check out the list of openings below.
            </p>

            <div className="inline-flex items-center bg-secondary/50 rounded-full px-4 py-2 text-sm font-medium">
              <Globe className="h-4 w-4 mr-2 text-primary" />
              <span className="text-muted-foreground mr-2">Showing roles in:</span>
              <span className="text-foreground font-bold">Kenya</span>
            </div>
          </div>

          {/* Job Listings */}
          <div className="space-y-4">
            {loading ? (
              <div className="text-center py-12">
                <Loader2 className="h-8 w-8 animate-spin mx-auto text-primary" />
                <p className="mt-4 text-muted-foreground">Loading openings...</p>
              </div>
            ) : jobs.length === 0 ? (
              <div className="text-center py-12 border border-dashed rounded-xl">
                <p className="text-muted-foreground">No open positions at the moment. Check back later!</p>
              </div>
            ) : (
              jobs.map((job) => (
                <div
                  key={job.id}
                  onClick={() => setSelectedJob(job)}
                  className="group border border-border rounded-xl p-4 sm:p-6 hover:border-primary/50 hover:shadow-md transition-all cursor-pointer flex items-center justify-between gap-4 bg-card min-w-0"
                >
                  <div className="min-w-0">
                    <h3 className="text-lg sm:text-xl font-bold text-foreground group-hover:text-primary transition-colors">{job.title}</h3>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 mt-2 text-sm text-muted-foreground">
                      <span className="flex items-center gap-1"><MapPin className="h-3.5 w-3.5 shrink-0" /> {job.location}</span>
                      <span className="flex items-center gap-1"><Briefcase className="h-3.5 w-3.5 shrink-0" /> {job.type}</span>
                      <span className="flex items-center gap-1"><Users className="h-3.5 w-3.5 shrink-0" /> {job.department}</span>
                    </div>
                  </div>
                  <div className="hidden md:flex items-center text-primary font-medium opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                    View Details <ArrowRight className="h-4 w-4 ml-2" />
                  </div>
                  {/* Mobile view arrow */}
                  <div className="md:hidden text-muted-foreground shrink-0">
                    <ArrowRight className="h-4 w-4" />
                  </div>
                </div>
              ))
            )}

            {/* Empty-state fallback is handled in the catch block */}
          </div>

          <div className="mt-12 text-center">
            <p className="text-sm text-muted-foreground bg-secondary/30 inline-block px-6 py-3 rounded-lg">
              BeeYield careers are currently available only in <strong>Kenya (Makueni)</strong>.
            </p>
          </div>
        </div>
      </section>
      <PageFaqSection faqs={PAGE_FAQS} />
    </BeeYieldPageShell>
  );
};

export default Careers;
