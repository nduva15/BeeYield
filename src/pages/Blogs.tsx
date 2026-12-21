import { useState, useEffect, useMemo } from "react";
import { QuickLink as Link } from "@/components/QuickLink";
import {
  BookOpen,
  Calendar,
  Clock,
  ArrowRight,
  ArrowLeft,
  Search,
  Share2,
  Leaf,
  Cpu,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { StoryHeroBackground } from "@/components/StoryHeroBackground";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import MarkdownRenderer from "@/components/MarkdownRenderer";
import { BLOG_POSTS, type BlogPost } from "@/data/blogPosts";
import SEO, { type SEOFaqItem } from "@/components/SEO";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { PageFaqSection } from "@/components/PageFaqSection";
import { buildBlogIndexSchema, buildBlogPostSchema } from "@/lib/blogSchema";
import { ApiaryGallerySection } from "@/components/beeyield/ApiaryGallerySection";
import {
  AuthoritativeSourcesStrip,
  BEEYIELD_AUTHORITATIVE_SOURCES,
} from "@/components/seo/AuthoritativeCitations";

const BLOG_IMAGE_DIMS: Record<string, [number, number]> = {
  "/images/apiary/beeyield-apiary-01.jpg": [771, 1024],
  "/images/apiary/beeyield-apiary-04.jpg": [771, 1024],
  "/images/apiary/beeyield-apiary-24.jpg": [771, 1024],
  "/images/apiary/beeyield-apiary-29.jpg": [771, 1024],
  "/images/apiary/beeyield-apiary-36.jpg": [771, 1024],
  "/images/apiary/beeyield-apiary-41.jpg": [768, 1024],
  "/images/beehub/deployed-hive-bees.jpg": [937, 625],
  "/images/beehub/queen-product-detail.png": [1024, 682],
  "/images/blog/apisense-iot-telemetry.jpg": [1080, 2400],
  "/images/blog/mango-blossom-cluster.jpg": [461, 1024],
  "/images/blog/mango-flower-branch.jpg": [461, 1024],
  "/images/blog/mango-flowering-stage.jpg": [461, 1024],
  "/images/blog/mango-inflorescence-detail.jpg": [461, 1024],
  "/images/blog/mango-panicle-anthesis.jpg": [461, 1024],
  "/images/blog/mango-panicles-close.jpg": [461, 1024],
  "/images/blog/mango-pollination-field.jpg": [1024, 461],
  "/images/blog/mango-tree-full-bloom.jpg": [461, 1024],
  "/images/blog/mango-young-fruit-set.jpg": [461, 1024],
  "/images/dashboard/dashboard-beeyield-ai.png": [940, 672],
  "/images/dashboard/dashboard-hive-telemetry.png": [1024, 353],
  "/images/pollination/apisense-colony-monitoring.png": [461, 1024],
  "/images/pollination/apisense-internal-sensor-probe.png": [461, 1024],
  "/images/pollination/apisense-sensor-comb-inspection.png": [461, 1024],
  "/images/pollination/beeyield-apisense-deployment.png": [461, 1024],
  "/images/pollination/beeyield-apisense-gateway-field.png": [461, 1024],
  "/images/pollination/citrus-grove-drip-irrigation.jpg": [461, 1024],
  "/images/pollination/hive-comb-inspection-6.png": [461, 1024],
  "/images/pollination/hive-comb-inspection-7.png": [461, 1024],
  "/images/pollination/hive-comb-inspection-8.png": [461, 1024],
  "/images/pollination/hive-scale-loadcell.png": [1024, 461],
  "/images/pollination/maize-vegetable-intercrop-drip.jpg": [1024, 461],
  "/images/pollination/mango-bloom-canopy-wide.jpg": [461, 1024],
  "/images/pollination/mango-bloom-pollination.jpg": [1024, 461],
  "/images/pollination/mango-orchard-flowering.jpg": [1024, 461],
  "/images/pollination/mango-orchard-pink-panicles.png": [461, 1024],
  "/images/pollination/orange-citrus-orchard.jpg": [1024, 461],
  "/images/pollination/orange-tree-citrus-fruits.jpg": [461, 1024],
  "/images/pollination/orange-tree-heavy-fruiting.jpg": [461, 1024],
  "/images/pollination/orchard-panorama-mango-citrus-baobab.jpg": [1024, 461],
  "/images/products/beeyield_honey_1kg.png": [1024, 1024],
  "/images/story/apisense-bees-closeup-1.png": [461, 1024],
  "/images/story/apisense-bees-closeup-2.png": [461, 1024],
  "/images/story/apisense-bees-cluster-1.png": [461, 1024],
  "/images/story/bee-colony-device-wide.jpg": [1024, 461],
  "/images/story/deployed-hive-antenna-1.png": [461, 1024],
  "/images/story/deployed-hive-antenna-2.png": [461, 1024],
  "/images/story/hives/apiary-langstroth-row.jpg": [1024, 770],
  "/images/story/hives/beekeeper-field-suit-1.jpg": [1024, 768],
  "/images/story/timothy-ceo.jpg": [1024, 768],
  "/images/story/traditional-log-hives-kibwezi.jpg": [770, 1024],
  "/images/timothy-nduva.png": [1024, 768],
};

function getBlogImageDims(src: string | undefined): [number, number] {
  if (!src) return [1024, 768];
  return BLOG_IMAGE_DIMS[src] ?? [1024, 768];
}

const PAGE_FAQS: SEOFaqItem[] = [
  {
    question: "What topics does the BeeYield Field Agronomy & Pollination Blog cover?",
    answer:
      "Our articles document field research from Makueni County covering frames-per-acre pollination modeling, in-hive acoustic and microclimate monitoring, honey bee forage calendars, disease prevention, and dryland orchard management.",
  },
  {
    question: "Are the photos and data in BeeYield blog posts from real Kenyan apiaries?",
    answer:
      "Yes. Blog articles feature authentic field photography and sensor observations recorded during active bloom management across our 140+ hives and partner orchards in Kibwezi and Makueni County.",
  },
  {
    question: "How does BeeYield decide how many bee frames to place per acre?",
    answer:
      "Our frames-per-acre model matches colony strength and active brood frames to crop type, orchard canopy density, bloom timing, and weather-adjusted flight hours rather than guessing a fixed box count.",
  },
  {
    question: "Can farmers search articles by crop or keyword on this page?",
    answer:
      "Yes. Use the search bar to filter dispatches by crop, floral stage, IoT sensor topic, or keyword, or select any tag pill above the featured article to narrow the reading list.",
  },
  {
    question: "What is the difference between in-hive and in-land pollination monitoring?",
    answer:
      "In-hive devices track internal colony conditions such as brood temperature, humidity, and acoustics, while in-land field stations monitor ambient orchard weather, microclimate, and bloom conditions outside the box.",
  },
  {
    question: "How can I share a BeeYield agronomy article with a farming group or partner?",
    answer:
      "Open any article and select the Share button to copy its direct link to your clipboard, or send the article URL directly via email or WhatsApp.",
  },
  {
    question: "How does Project Panda Miti relate to BeeYield's pollination research?",
    answer:
      "Project Panda Miti plants drought-hardy native trees such as Acacia, Mukau, and Moringa around apiaries and farms, restoring overlapping dry-season forage and cooling hive microclimates by up to 6 °C.",
  },
  {
    question: "How can I request an orchard consultation after reading the journal?",
    answer:
      "Click Book an Orchard Consultation at the bottom of this page or visit our Contact page with your farm location, crop, acreage, and upcoming bloom dates.",
  },
];

export default function BlogsPage() {
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedTag, setSelectedTag] = useState<string>("All");

  // Read initial slug from URL hash or query param if present, and listen to popstate/hashchange
  useEffect(() => {
    const syncSlugFromUrl = () => {
      if (typeof window === "undefined") return;
      const hash = window.location.hash.replace("#", "");
      const params = new URLSearchParams(window.location.search);
      const querySlug = params.get("post") || params.get("slug");
      const targetSlug = hash || querySlug;

      if (targetSlug && BLOG_POSTS.some((p) => p.slug === targetSlug)) {
        setSelectedSlug(targetSlug);
      } else {
        setSelectedSlug(null);
      }
    };

    syncSlugFromUrl();
    window.addEventListener("hashchange", syncSlugFromUrl);
    window.addEventListener("popstate", syncSlugFromUrl);
    return () => {
      window.removeEventListener("hashchange", syncSlugFromUrl);
      window.removeEventListener("popstate", syncSlugFromUrl);
    };
  }, []);

  // Update hash when post selected
  const handleSelectPost = (slug: string) => {
    setSelectedSlug(slug);
    if (typeof window !== "undefined") {
      window.history.pushState(null, "", `#${slug}`);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const handleBackToList = () => {
    setSelectedSlug(null);
    if (typeof window !== "undefined") {
      window.history.pushState(null, "", window.location.pathname);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const activePost = useMemo(() => {
    if (!selectedSlug) return null;
    return BLOG_POSTS.find((p) => p.slug === selectedSlug) || null;
  }, [selectedSlug]);

  const blogSchema = useMemo(() => {
    if (activePost) {
      return buildBlogPostSchema({
        slug: activePost.slug,
        title: activePost.title,
        excerpt: activePost.excerpt,
        content: activePost.content,
        category: activePost.category,
        tags: activePost.tags,
        image: activePost.coverImage,
        datePublished: activePost.date,
        authorName: activePost.author?.name,
        authorRole: activePost.author?.role,
      });
    }
    return buildBlogIndexSchema(BLOG_POSTS);
  }, [activePost]);

  const allTags = useMemo(() => {
    const set = new Set<string>();
    BLOG_POSTS.forEach((p) => p.tags.forEach((t) => set.add(t)));
    return ["All", ...Array.from(set)];
  }, []);

  const filteredPosts = useMemo(() => {
    return BLOG_POSTS.filter((post) => {
      const matchesSearch =
        post.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        post.excerpt.toLowerCase().includes(searchQuery.toLowerCase()) ||
        post.tags.some((t) => t.toLowerCase().includes(searchQuery.toLowerCase()));
      const matchesTag = selectedTag === "All" || post.tags.includes(selectedTag);
      return matchesSearch && matchesTag;
    });
  }, [searchQuery, selectedTag]);

  const copyShareLink = (post: BlogPost) => {
    const url = `${window.location.origin}/blogs#${post.slug}`;
    if (navigator.clipboard) {
      navigator.clipboard.writeText(url);
      toast.success("Article link copied to clipboard!");
    } else {
      toast.info(url);
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground selection:bg-emerald-500/20 selection:text-emerald-900 overflow-x-clip">
      <SEO
        title={activePost ? (activePost.seoTitle || activePost.title) : "BeeYield Field Journal & Pollination Blog"}
        description={
          activePost
            ? (activePost.seoDescription || activePost.excerpt)
            : "Field agronomy and pollination insights from BeeYield, your partner in pollination: frames-per-acre trials, IoT sensors, and bee health in Kenya."
        }
        keywords={
          activePost
            ? activePost.tags.join(", ")
            : "precision pollination, frames per acre model, bees, apiary, protecting bees, in hive pollination, in land pollination, pollination research, bee agronomy blog"
        }
        image={activePost?.coverImage || "/logo.png"}
        url={activePost ? `/blogs/${activePost.slug}` : "/blogs"}
        canonical={activePost ? `https://www.beeyield.com/blogs/${activePost.slug}` : "https://www.beeyield.com/blogs"}
        type={activePost ? "article" : "website"}
        publishedTime={activePost ? activePost.date : undefined}
        modifiedTime={activePost ? activePost.date : "2026-12-21"}
        schema={blogSchema}
        faqs={activePost ? undefined : PAGE_FAQS}
        breadcrumbs={
          activePost
            ? undefined
            : [
                { name: "Home", path: "/" },
                { name: "Field Journal", path: "/blogs" },
              ]
        }
      />
      {/* ARTICLE READER VIEW */}
      {activePost ? (
        <div className="container mx-auto px-4 py-5 sm:py-10 max-w-4xl animate-in fade-in-50 duration-300">
          {/* Breadcrumb and Back button */}
          <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
            <button
              type="button"
              onClick={handleBackToList}
              className="inline-flex items-center min-h-[36px] gap-2 text-xs font-bold text-muted-foreground hover:text-foreground bg-muted/60 hover:bg-muted px-4 py-2 rounded-xl transition-all border border-border/50"
            >
              <ArrowLeft className="w-4 h-4" /> Back to All Articles ({BLOG_POSTS.length})
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => copyShareLink(activePost)}
                className="inline-flex items-center min-h-[36px] gap-1.5 text-xs font-semibold px-3.5 py-1.5 rounded-xl border border-border hover:bg-muted text-muted-foreground hover:text-foreground transition-all"
                title="Share article"
              >
                <Share2 className="w-3.5 h-3.5" /> Share
              </button>
            </div>
          </div>

          {/* Quick Series Switcher */}
          <div className="p-3 mb-8 rounded-2xl bg-muted/40 border border-border/60">
            <div className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider mb-2 flex items-center justify-between px-1">
              <span>All {BLOG_POSTS.length} Agronomy Articles in this Series:</span>
              <button onClick={handleBackToList} className="text-emerald-500 hover:underline font-semibold text-[11px]">
                Browse All Directory →
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2">
              {BLOG_POSTS.map((p, idx) => (
                <button
                  key={p.id}
                  onClick={() => handleSelectPost(p.slug)}
                  className={`text-left p-2.5 rounded-xl border transition-all flex flex-col justify-between gap-1 text-xs ${
                    p.slug === activePost.slug
                      ? "bg-emerald-50 border-emerald-400 text-emerald-800 font-bold shadow-sm"
                      : "bg-white hover:bg-neutral-50 border-neutral-200 text-neutral-700 hover:text-neutral-900"
                  }`}
                >
                  <span className="text-xs opacity-70">Article #{idx + 1}</span>
                  <span className="line-clamp-2 leading-tight font-medium text-[11px]">{p.title}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Article Header */}
          <header className="space-y-4 mb-8">
            <div className="flex flex-wrap items-center gap-2">
              <Badge className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-3 py-1">
                {activePost.category}
              </Badge>
              <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                <Calendar className="w-3.5 h-3.5" /> {activePost.displayDate}
              </span>
              <span className="text-muted-foreground/40">•</span>
              <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                <Clock className="w-3.5 h-3.5" /> {activePost.readTime}
              </span>
            </div>

            <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold text-foreground tracking-tight leading-tight">
              {activePost.title}
            </h1>
            <p className="text-lg sm:text-xl text-muted-foreground leading-relaxed font-normal">
              {activePost.subtitle}
            </p>

            {/* Author Byline */}
            <div className="flex items-center gap-3 pt-4 border-t border-border/40">
              <img
                src={activePost.author.avatar}
                alt={activePost.author.name}
                width={1024}
                height={768}
                loading="eager"
                decoding="async"
                onError={(e) => {
                  e.currentTarget.src = "/images/timothy-nduva.png";
                }}
                className="w-12 h-12 rounded-full object-cover border-2 border-emerald-500/40 shadow-sm"
              />
              <div>
                <div className="font-bold text-sm text-foreground flex items-center gap-1.5">
                  {activePost.author.name}
                  <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full">
                    Author
                  </span>
                </div>
                <div className="text-xs text-muted-foreground">{activePost.author.role}</div>
              </div>
            </div>
          </header>

          {/* Hero Media Cover */}
          <figure className="rounded-3xl overflow-hidden border border-neutral-200 bg-white shadow-sm mb-10 group">
            <div className="w-full h-72 sm:h-96 md:h-[460px] overflow-hidden bg-neutral-100">
              <img
                src={activePost.coverImage}
                alt={activePost.coverAlt}
                width={getBlogImageDims(activePost.coverImage)[0]}
                height={getBlogImageDims(activePost.coverImage)[1]}
                loading="eager"
                fetchPriority="high"
                decoding="async"
                className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
              />
            </div>
            <figcaption className="px-4 sm:px-6 py-3.5 bg-[#FAFAF8] border-t border-neutral-200 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm text-neutral-700">
              <span className="font-medium text-neutral-900">{activePost.coverAlt || activePost.title}</span>
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-white text-neutral-800 border border-neutral-200 text-xs font-medium">
                Field Media: Makueni County Orchard Operations
              </span>
            </figcaption>
          </figure>

          {/* Article Markdown Content */}
          <article className="prose prose-base sm:prose-lg max-w-none prose-headings:font-bold prose-headings:tracking-tight prose-a:text-beeyield-green hover:prose-a:underline prose-img:rounded-2xl prose-blockquote:border-l-4 prose-blockquote:border-beeyield-green prose-blockquote:bg-[#FAFAF8] prose-blockquote:py-3 prose-blockquote:px-5 prose-blockquote:rounded-r-xl prose-blockquote:not-italic prose-blockquote:text-neutral-800">
            <MarkdownRenderer content={activePost.content} />
          </article>

          {/* Field Media Photo Gallery */}
          {activePost.mediaGallery && activePost.mediaGallery.length > 0 && (
            <section className="my-12 p-5 sm:p-6 rounded-3xl bg-[#FAFAF8] border border-neutral-200">
              <div className="flex items-center gap-2 mb-4">
                <Leaf className="w-5 h-5 text-beeyield-green" />
                <h2 className="text-xl font-bold text-neutral-900">Authentic Field &amp; Data Gallery</h2>
              </div>
              <p className="text-sm text-neutral-600 mb-6">
                Photographed during active bloom management and IoT sensor calibration across Kenya orchards.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {activePost.mediaGallery.map((media, idx) => (
                  <figure key={idx} className="group rounded-2xl overflow-hidden border border-neutral-200 bg-white flex flex-col">
                    <div className="relative h-60 overflow-hidden bg-neutral-100">
                      <img
                        src={media.src}
                        alt={media.alt}
                        width={getBlogImageDims(media.src)[0]}
                        height={getBlogImageDims(media.src)[1]}
                        loading="lazy"
                        decoding="async"
                        className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                    </div>
                    <figcaption className="p-3.5 bg-white border-t border-neutral-200">
                      <p className="text-xs sm:text-sm font-medium text-neutral-800 leading-relaxed">{media.caption}</p>
                    </figcaption>
                  </figure>
                ))}
              </div>
            </section>
          )}

          {/* In-Article IoT Tech Highlight Card */}
          <section className="my-10 p-6 rounded-3xl bg-gradient-to-br from-emerald-50 via-white to-background border border-emerald-500/20 flex flex-col sm:flex-row items-center gap-6">
            <div className="w-16 h-16 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center flex-shrink-0 text-emerald-500 shadow-inner">
              <Cpu className="w-8 h-8" />
            </div>
            <div className="space-y-2 text-center sm:text-left flex-1">
              <h3 className="text-base font-bold text-foreground">Real-Time Pollinator Data in Action</h3>
              <p className="text-xs text-muted-foreground leading-relaxed">
                BeeYield's solar-powered IoT monitors continuously compute foraging intensity, hive acoustics, and ambient bloom temperatures to verify peak pollination window saturation.
              </p>
            </div>
            <Button size="lg" className="w-full sm:w-auto sm:min-w-[180px] bg-beeyield-green hover:bg-beeyield-green/90 text-white font-bold shadow-sm" asChild>
              <Link to="/technology">Explore AI Tools</Link>
            </Button>
          </section>

          {/* Author Bio Box */}
          <footer className="my-12 p-6 rounded-3xl bg-muted/40 border border-border/60">
            <div className="flex flex-col sm:flex-row gap-5 items-start sm:items-center">
              <img
                src={activePost.author.avatar}
                alt={activePost.author.name}
                width={1024}
                height={768}
                loading="lazy"
                decoding="async"
                onError={(e) => {
                  e.currentTarget.src = "/images/timothy-nduva.png";
                }}
                className="w-16 h-16 rounded-full object-cover border-2 border-emerald-500/40 flex-shrink-0"
              />
              <div className="space-y-1 flex-1">
                <h3 className="text-base font-bold text-foreground flex items-center gap-2">
                  Written by {activePost.author.name}
                  <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full">
                    {activePost.author.role}
                  </span>
                </h3>
                <p className="text-xs text-muted-foreground leading-relaxed">{activePost.author.bio}</p>
              </div>
            </div>
          </footer>

          {/* Panda Miti Ecological Initiative Banner */}
          <div className="my-6 text-center"><Button variant="outline" asChild className="rounded-full border-emerald-500/30 text-emerald-700 dark:text-emerald-300"><Link to="/panda-miti">Explore Project Panda Miti (45,000 Trees) <ArrowRight className="w-4 h-4 ml-2" /></Link></Button></div>

          <AuthoritativeSourcesStrip
            id="blog-reader-sources"
            className="my-10"
            sources={[
              BEEYIELD_AUTHORITATIVE_SOURCES.FAO_POLLINATION,
              BEEYIELD_AUTHORITATIVE_SOURCES.COLOSS,
              BEEYIELD_AUTHORITATIVE_SOURCES.ICIPE,
              BEEYIELD_AUTHORITATIVE_SOURCES.USDA_ARS,
            ]}
          />

          {/* Related Articles */}
          <section className="my-12 pt-8 border-t border-border/40">
            <div className="flex items-center justify-between mb-6">
              <h3 className="text-xl font-bold text-foreground">More from the BeeYield Agronomy Journal</h3>
              <button onClick={handleBackToList} className="text-xs font-semibold text-emerald-500 hover:underline">
                View All {BLOG_POSTS.length} Articles →
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {BLOG_POSTS.filter((p) => p.slug !== activePost.slug).map((post) => (
                <div
                  key={post.id}
                  onClick={() => handleSelectPost(post.slug)}
                  className="group cursor-pointer p-3.5 rounded-2xl border border-neutral-200 bg-white hover:border-emerald-500/40 hover:shadow-md transition-all flex flex-col justify-between gap-3"
                >
                  <div className="space-y-3">
                    <figure className="space-y-2">
                      <div className="relative h-36 rounded-xl overflow-hidden bg-neutral-100">
                        <img
                          src={post.coverImage}
                          alt={post.coverAlt || post.title}
                          width={getBlogImageDims(post.coverImage)[0]}
                          height={getBlogImageDims(post.coverImage)[1]}
                          loading="lazy"
                          decoding="async"
                          className="w-full h-full object-cover transition-transform group-hover:scale-105"
                        />
                        <Badge className="absolute top-2 left-2 bg-white/95 text-neutral-900 border border-neutral-200 shadow-sm text-xs font-bold">
                          {post.category}
                        </Badge>
                      </div>
                      <figcaption className="text-[11px] text-neutral-600 line-clamp-1">
                        {post.coverAlt || `${post.category} field photo from Makueni County`}
                      </figcaption>
                    </figure>
                    <div>
                      <span className="text-xs text-neutral-600">{post.readTime}</span>
                      <h4 className="text-sm font-bold text-neutral-900 line-clamp-2 group-hover:text-beeyield-green transition-colors mt-1">
                        {post.title}
                      </h4>
                    </div>
                  </div>
                  <span className="text-xs font-bold text-beeyield-green flex items-center gap-1">
                    Read Dispatch <ArrowRight className="w-3 h-3" />
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>
      ) : (
        /* BLOG INDEX LIST VIEW */
        <div className="container mx-auto px-4 py-5 sm:py-10 max-w-6xl space-y-6 sm:space-y-10">
          <Breadcrumbs
            items={[
              { name: "Home", path: "/" },
              { name: "Field Journal", path: "/blogs" },
            ]}
          />
          {/* Hero Header */}
          <section className="relative overflow-hidden rounded-2xl sm:rounded-3xl border border-neutral-200/70 py-8 sm:py-14 px-4 sm:px-6">
            <StoryHeroBackground />
            <div className="relative z-10 text-center space-y-3 sm:space-y-4 max-w-3xl mx-auto">
            <Badge className="bg-emerald-500/10 text-emerald-700 border-emerald-500/20 px-3 py-1 rounded-full text-[11px] sm:text-xs font-bold whitespace-normal text-center leading-snug">
              🌿 BeeYield Field Agronomy &amp; Pollination Journal
            </Badge>
            <h1 className="text-2xl sm:text-4xl lg:text-5xl font-bold text-foreground tracking-tight leading-tight">
              The Science of Precision{" "}
              <span className="text-emerald-600">Crop Pollination in Kenya</span>
            </h1>
            <p data-aeo-summary="true" className="text-sm sm:text-base text-muted-foreground max-w-2xl mx-auto leading-relaxed">
              Research-backed field dispatches from Kibwezi and Makueni County covering frames-per-acre precision pollination, Apisense IoT sensors, BeeVision &amp; BeeSound AI, organic IPM, and QR-traceable raw Kenyan honey.
            </p>
            </div>
          </section>

          {/* Search and Tag Filter Bar */}
          <div className="space-y-4 max-w-3xl mx-auto">
            <div className="relative">
              <Search className="w-4 h-4 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search articles by crop, floral stage, IoT data, or keywords..."
                className="pl-10 h-12 rounded-2xl bg-muted/40 border-border/60 focus-visible:ring-emerald-500"
              />
            </div>

            {/* Tag Pills */}
            <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none">
              {allTags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setSelectedTag(tag)}
                  className={`inline-flex items-center min-h-[36px] px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all ${
                    selectedTag === tag
                      ? "bg-beeyield-green text-white shadow-md shadow-beeyield-green/20"
                      : "bg-muted/60 hover:bg-muted text-muted-foreground hover:text-foreground border border-border/40"
                  }`}
                >
                  {tag}
                </button>
              ))}
            </div>
          </div>

          {/* FEATURED POST HERO SPOTLIGHT */}
          {filteredPosts.length > 0 && (
            <Card
              onClick={() => handleSelectPost(filteredPosts[0].slug)}
              className="overflow-hidden border-border/60 hover:border-emerald-500/40 bg-card/60 backdrop-blur-sm cursor-pointer shadow-lg hover:shadow-2xl transition-all duration-300 group rounded-3xl"
            >
              <div className="grid md:grid-cols-12 gap-4 sm:gap-6 items-center p-4 sm:p-8">
                <figure className="md:col-span-7 space-y-2.5">
                  <div className="relative h-56 sm:h-96 rounded-2xl overflow-hidden bg-neutral-100 border border-neutral-200">
                    <img
                      src={filteredPosts[0].coverImage}
                      alt={filteredPosts[0].coverAlt || filteredPosts[0].title}
                      width={getBlogImageDims(filteredPosts[0].coverImage)[0]}
                      height={getBlogImageDims(filteredPosts[0].coverImage)[1]}
                      loading="eager"
                      fetchPriority="high"
                      decoding="async"
                      className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
                    />
                    <div className="absolute top-3 left-3">
                      <Badge className="bg-white/95 text-neutral-900 border border-amber-300 shadow-sm font-bold text-xs px-3 py-1">
                        Featured Dispatch
                      </Badge>
                    </div>
                  </div>
                  <figcaption className="text-xs sm:text-sm text-neutral-700 bg-[#FAFAF8] border border-neutral-200 rounded-xl px-3.5 py-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="line-clamp-1">{filteredPosts[0].coverAlt || filteredPosts[0].title}</span>
                    <span className="font-semibold text-beeyield-green shrink-0">Makueni County, Kenya</span>
                  </figcaption>
                </figure>

                <div className="md:col-span-5 space-y-4">
                  <div className="flex items-center gap-2">
                    <Badge className="bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-none font-bold text-xs">
                      {filteredPosts[0].category}
                    </Badge>
                    <span className="text-xs text-muted-foreground">• {filteredPosts[0].readTime}</span>
                  </div>

                  <h2 className="text-2xl sm:text-3xl font-bold text-foreground group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors leading-tight">
                    {filteredPosts[0].title}
                  </h2>

                  <p className="text-sm text-muted-foreground line-clamp-3 leading-relaxed">
                    {filteredPosts[0].excerpt}
                  </p>

                  {/* Author Row */}
                  <div className="flex items-center justify-between pt-4 border-t border-border/40">
                    <div className="flex items-center gap-2.5">
                      <img
                        src={filteredPosts[0].author.avatar}
                        alt={filteredPosts[0].author.name}
                        width={1024}
                        height={768}
                        loading="lazy"
                        decoding="async"
                        onError={(e) => {
                          e.currentTarget.src = "/images/timothy-nduva.png";
                        }}
                        className="w-9 h-9 rounded-full object-cover border border-emerald-500/30"
                      />
                      <div>
                        <div className="text-xs font-bold text-foreground">{filteredPosts[0].author.name}</div>
                        <div className="text-xs text-muted-foreground">{filteredPosts[0].displayDate}</div>
                      </div>
                    </div>

                    <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-600 dark:text-emerald-400 group-hover:translate-x-1 transition-transform">
                      Read Article <ArrowRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </div>
              </div>
            </Card>
          )}

          {/* ALL POSTS GRID */}
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/40 pb-3">
              <h3 className="text-lg sm:text-xl font-bold text-foreground flex items-center gap-2">
                <BookOpen className="w-5 h-5 text-emerald-500 shrink-0" /> All Agronomy Articles ({filteredPosts.length})
              </h3>
              <span className="text-xs text-muted-foreground">Showing verified field notes</span>
            </div>

            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredPosts.map((post) => (
                <Card
                  key={post.id}
                  onClick={() => handleSelectPost(post.slug)}
                  className="overflow-hidden border-border/60 hover:border-emerald-500/40 bg-card hover:shadow-xl transition-all duration-300 group cursor-pointer rounded-2xl flex flex-col justify-between"
                >
                  <div>
                    <figure className="bg-[#FAFAF8] border-b border-neutral-200">
                      <div className="relative h-52 overflow-hidden bg-neutral-100">
                        <img
                          src={post.coverImage}
                          alt={post.coverAlt || post.title}
                          width={getBlogImageDims(post.coverImage)[0]}
                          height={getBlogImageDims(post.coverImage)[1]}
                          loading="lazy"
                          decoding="async"
                          className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
                        />
                        <div className="absolute top-3 left-3">
                          <Badge className="bg-white/95 text-neutral-900 border border-neutral-200 shadow-sm text-xs font-bold">
                            {post.category}
                          </Badge>
                        </div>
                        <div className="absolute bottom-3 right-3 bg-white/95 text-neutral-900 border border-neutral-200 shadow-sm px-2.5 py-0.5 rounded-full text-xs font-semibold">
                          {post.readTime}
                        </div>
                      </div>
                      <figcaption className="px-4 py-2 text-xs text-neutral-600 line-clamp-1">
                        {post.coverAlt || `${post.category} field notes from BeeYield Kenya`}
                      </figcaption>
                    </figure>

                    <CardContent className="p-4 sm:p-5 space-y-2.5">
                      <div className="text-xs text-neutral-600 flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5" /> {post.displayDate}
                      </div>
                      <h4 className="text-base font-bold text-neutral-900 group-hover:text-beeyield-green transition-colors line-clamp-2 leading-snug">
                        {post.title}
                      </h4>
                      <p className="text-sm text-neutral-600 line-clamp-3 leading-relaxed">
                        {post.excerpt}
                      </p>
                    </CardContent>
                  </div>

                  <div className="px-5 pb-5 pt-2 border-t border-border/40 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <img
                        src={post.author.avatar}
                        alt={post.author.name}
                        width={1024}
                        height={768}
                        loading="lazy"
                        decoding="async"
                        onError={(e) => {
                          e.currentTarget.src = "/images/timothy-nduva.png";
                        }}
                        className="w-7 h-7 rounded-full object-cover border border-emerald-500/30"
                      />
                      <span className="text-xs font-semibold text-foreground">{post.author.name}</span>
                    </div>
                    <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1 group-hover:translate-x-1 transition-transform">
                      Read <ArrowRight className="w-3 h-3" />
                    </span>
                  </div>
                </Card>
              ))}
            </div>
          </div>

          {/* Real Apiary & Field Research Gallery */}
          <ApiaryGallerySection 
            initialCategory="blogs" 
            title="Field Research & Apiary Case Studies Gallery" 
            subtitle="Authentic photographic field documentation accompanying our research on traditional log hive acoustics, acacia bloom phenology, and dryland pollinator corridors." 
            limit={8} 
            className="my-12 rounded-3xl" 
          />

          {/* Panda Miti Ecological Initiative Banner */}
          <div className="my-6 text-center"><Button variant="outline" asChild className="rounded-full border-emerald-500/30 text-emerald-700 dark:text-emerald-300"><Link to="/panda-miti">Explore Project Panda Miti (45,000 Trees) <ArrowRight className="w-4 h-4 ml-2" /></Link></Button></div>

          {/* Farmer Consultation CTA Section */}
          <section className="rounded-3xl p-6 sm:p-12 bg-[#F9F7F2] border border-neutral-200 shadow-sm relative overflow-hidden text-center space-y-6">
            <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-emerald-50 text-beeyield-green border border-emerald-200">
              <Leaf className="w-7 h-7" />
            </div>
            <div className="space-y-2 max-w-2xl mx-auto">
              <h2 className="text-2xl sm:text-3xl font-bold text-neutral-900 tracking-tight">
                Ready to Improve Fruit Set on Your Orchard?
              </h2>
              <p className="text-sm sm:text-base text-neutral-700 leading-relaxed">
                Whether you grow mango, oranges, citrus, maize, vegetables, beans, or sunflower in Makueni, our precision pollination teams deliver field-verified yield improvements.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row justify-center gap-3">
              <Button
                size="lg"
                className="w-full sm:w-auto sm:min-w-[200px] shadow-sm"
                asChild
              >
                <Link to="/pollination-request">Book an Orchard Consultation</Link>
              </Button>
              <Button
                size="lg"
                variant="outline"
                className="w-full sm:w-auto sm:min-w-[200px] border-neutral-300 bg-white hover:bg-neutral-50 text-neutral-900"
                asChild
              >
                <Link to="/about">Read Our Story (Dec 2020 to 2026)</Link>
              </Button>
            </div>
          </section>

          <PageFaqSection faqs={PAGE_FAQS} />

          {/* Global Partners Strip */}
          <footer className="mt-12 pt-6 border-t border-border/40 text-center space-y-2">
            <div className="flex flex-wrap items-center justify-center gap-3 text-xs text-neutral-600">
              <span className="text-amber-700 font-semibold uppercase tracking-wider text-[11px]">Global Partners:</span>
              <span className="font-medium text-neutral-900">Farmers</span>
              <span>•</span>
              <a href="https://apisense.ai/en" target="_blank" rel="noopener noreferrer" className="text-neutral-900 hover:text-beeyield-green transition-colors">Apisense</a>
              <span>•</span>
              <a href="https://intelligenthives.eu/" target="_blank" rel="noopener noreferrer" className="text-neutral-900 hover:text-beeyield-green transition-colors">Intelligent Hives</a>
            </div>
            <p className="text-xs text-neutral-600">
              © {new Date().getFullYear()} BeeYield. Precision pollination and apiculture intelligence.
            </p>
          </footer>
        </div>
      )}
    </div>
  );
}
