
import { useParams, Link, useNavigate } from "react-router-dom";
import { useEffect, useMemo, useState } from "react";
import { getBlogPost, getBlogPosts, BlogPost as BlogPostType } from "@/services/cmsService";
import SEO from "@/components/SEO";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import NotFound from "@/pages/NotFound";
import { buildBlogPostSchema } from "@/lib/blogSchema";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Loader2, ArrowLeft, Calendar, User, Clock, Share2, Tag, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { BeeYieldPageShell } from "@/components/beeyield/BeeYieldUI";
import { toast } from "sonner";
import { trackCtaClick } from "@/lib/analytics";

const BLOG_POST_IMAGE_DIMS: Record<string, [number, number]> = {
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
    "/partners/apisense.png": [281, 87],
    "/partners/intelligenthives.png": [300, 95],
};

function getBlogPostImageDims(src: string | undefined): [number, number] {
    if (!src) return [1024, 768];
    return BLOG_POST_IMAGE_DIMS[src] ?? [1024, 768];
}

const BlogPost = () => {
    const { slug } = useParams<{ slug: string }>();
    const navigate = useNavigate();
    const [post, setPost] = useState<BlogPostType | null>(null);
    const [allPosts, setAllPosts] = useState<BlogPostType[]>([]);
    const [loading, setLoading] = useState(true);
    const [copied, setCopied] = useState(false);

    useEffect(() => {
        const fetchPost = async () => {
            if (!slug) return;
            setLoading(true);
            try {
                const [data, posts] = await Promise.all([getBlogPost(slug), getBlogPosts()]);
                if (!data) {
                    setPost(null);
                    setAllPosts(posts);
                    return;
                }
                setPost(data);
                setAllPosts(posts);
            } catch (error) {
                console.error("Failed to load blog post", error);
            } finally {
                setLoading(false);
            }
        };
        fetchPost();
    }, [slug, navigate]);

    const relatedPosts = useMemo(() => {
        if (!post) return [];
        const currentTags = new Set((post.tags || []).map((t) => t.toLowerCase()));
        return allPosts
            .filter((p) => p.slug !== post.slug)
            .map((candidate) => {
                const sharedTags = (candidate.tags || []).filter((t) =>
                    currentTags.has(t.toLowerCase())
                ).length;
                const sameCategory = candidate.category === post.category ? 2 : 0;
                return { candidate, score: sharedTags + sameCategory };
            })
            .sort((a, b) => b.score - a.score)
            .slice(0, 3)
            .map((entry) => entry.candidate);
    }, [post, allPosts]);

    const articleSchema = useMemo(() => {
        if (!post) return undefined;
        return buildBlogPostSchema({
            slug: post.slug,
            title: post.title,
            excerpt: post.excerpt,
            content: post.content,
            category: post.category,
            tags: post.tags,
            image: post.featured_image,
            datePublished: post.published_at || post.date,
            authorName: post.author_name,
            authorRole: (post as any).author_role,
        });
    }, [post]);

    if (loading) {
        return (
            <BeeYieldPageShell className="min-h-screen flex items-center justify-center pt-20">
                <Loader2 className="h-10 w-10 animate-spin text-primary" />
            </BeeYieldPageShell>
        );
    }

    if (!post) return <NotFound />;

    const seoTitle = (post as BlogPostType & { seoTitle?: string }).seoTitle || post.title;
    const seoDescription = (post as BlogPostType & { seoDescription?: string }).seoDescription || post.excerpt;

    return (
        <BeeYieldPageShell className="min-h-screen pt-2 sm:pt-6 pb-16 sm:pb-20 p-0 overflow-x-clip">
            <SEO
                title={seoTitle}
                description={seoDescription}
                keywords={post.tags?.join(", ")}
                image={post.featured_image || "/logo.png"}
                url={`/blogs/${post.slug}`}
                canonical={`https://www.beeyield.com/blogs/${post.slug}`}
                type="article"
                publishedTime={post.published_at || post.date}
                modifiedTime={(post as BlogPostType & { modifiedDate?: string }).modifiedDate || post.published_at || post.date}
                schema={articleSchema}
            />
            <article>
            <div className="container mx-auto px-4 sm:px-6 pt-2 max-w-6xl">
                <Breadcrumbs
                    items={[
                        { name: "Home", path: "/" },
                        { name: "Field Journal", path: "/blogs" },
                        { name: post.title, path: `/blogs/${post.slug}` },
                    ]}
                    className="mb-4"
                />

                {/* Bright Light Editorial Hero */}
                <header className="mb-8 sm:mb-12 space-y-6">
                    <div className="rounded-3xl bg-[#F9F7F2] border border-neutral-200 p-5 sm:p-8 md:p-10 shadow-sm space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <Button
                                variant="outline"
                                size="sm"
                                className="bg-white border-neutral-200 text-neutral-900 hover:bg-neutral-50"
                                onClick={() => navigate("/blogs")}
                            >
                                <ArrowLeft className="mr-2 h-4 w-4" /> Back to Blog
                            </Button>
                            <Badge className="bg-white/95 text-beeyield-green border border-beeyield-green/30 shadow-sm text-xs sm:text-sm py-1 px-3.5 font-bold">
                                {post.category}
                            </Badge>
                        </div>

                        <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight leading-tight text-neutral-900 max-w-4xl">
                            {post.title}
                        </h1>

                        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-neutral-700 pt-2 border-t border-neutral-200/80">
                            <div className="flex items-center gap-2 font-medium">
                                <User className="h-4 w-4 text-beeyield-green" />
                                <span>{post.author_name}</span>
                            </div>
                            <div className="flex items-center gap-2">
                                <Calendar className="h-4 w-4 text-beeyield-green" />
                                <span>{new Date(post.published_at).toLocaleDateString(undefined, {
                                    year: 'numeric',
                                    month: 'long',
                                    day: 'numeric'
                                })}</span>
                            </div>
                            <div className="flex items-center gap-2">
                                <Clock className="h-4 w-4 text-beeyield-green" />
                                <span>{post.read_time_minutes} min read</span>
                            </div>
                        </div>
                    </div>

                    <figure className="overflow-hidden rounded-3xl border border-neutral-200 bg-white shadow-sm">
                        <div className="aspect-[16/9] max-h-[500px] w-full overflow-hidden bg-neutral-100">
                            <img
                                src={post.featured_image || "/images/beehub/deployed-hive-bees.jpg"}
                                alt={`${post.title}: BeeYield field photography in Makueni County, Kenya`}
                                width={getBlogPostImageDims(post.featured_image || "/images/beehub/deployed-hive-bees.jpg")[0]}
                                height={getBlogPostImageDims(post.featured_image || "/images/beehub/deployed-hive-bees.jpg")[1]}
                                loading="eager"
                                fetchPriority="high"
                                decoding="async"
                                className="w-full h-full object-cover"
                            />
                        </div>
                        <figcaption className="px-4 sm:px-6 py-3.5 bg-white border-t border-neutral-200 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm text-neutral-700">
                            <span className="font-medium text-neutral-900">
                                Field dispatch photography: {post.category} in Makueni County, Kenya
                            </span>
                            <span className="text-neutral-600">
                                Documented by BeeYield Agronomy Team
                            </span>
                        </figcaption>
                    </figure>
                </header>
            </div>

            {/* Content */}
            <div className="container mx-auto px-4 sm:px-6 max-w-6xl">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12">
                    {/* Main Content */}
                    <div className="lg:col-span-8 min-w-0">
                        {post.excerpt && (
                            <div
                                data-aeo-summary="true"
                                className="mb-6 rounded-2xl border border-beeyield-green/25 bg-beeyield-green/5 p-5 sm:p-6"
                            >
                                <p className="text-xs font-bold uppercase tracking-wider text-beeyield-green mb-2">
                                    Quick Answer: Key Takeaway
                                </p>
                                <p className="text-base sm:text-lg text-neutral-800 leading-relaxed font-medium">
                                    {post.excerpt}
                                </p>
                            </div>
                        )}

                        {/* Above-the-Fold Organic Reader Next-Step Strip */}
                        <div className="mb-8 rounded-2xl border border-neutral-200 bg-[#FAFAF8] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div className="min-w-0">
                                <p className="text-[11px] font-bold uppercase tracking-wider text-beeyield-green">
                                    Put This Guide Into Practice
                                </p>
                                <p className="text-xs sm:text-sm text-neutral-700 mt-0.5">
                                    Jump straight to BeeYield&apos;s live field tools, crop stocking plans, or batch verification.
                                </p>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                                <Link
                                    to="/pollination-request"
                                    onClick={() => trackCtaClick("blog_top_pollination_plan", "/pollination-request", "blog_post_top")}
                                    className="inline-flex items-center rounded-full bg-beeyield-green px-3.5 py-2 text-xs font-bold text-white hover:bg-beeyield-green-dark transition-colors"
                                >
                                    Book Pollination Plan →
                                </Link>
                                <Link
                                    to="/whatsapp"
                                    onClick={() => trackCtaClick("blog_top_ceba_whatsapp", "/whatsapp", "blog_post_top")}
                                    className="inline-flex items-center rounded-full border border-neutral-300 bg-white px-3.5 py-2 text-xs font-bold text-neutral-900 hover:border-beeyield-green hover:text-beeyield-green transition-colors"
                                >
                                    Try Ceba AI WhatsApp
                                </Link>
                                <Link
                                    to="/crops-we-pollinate"
                                    onClick={() => trackCtaClick("blog_top_crop_guides", "/crops-we-pollinate", "blog_post_top")}
                                    className="inline-flex items-center rounded-full border border-neutral-300 bg-white px-3.5 py-2 text-xs font-bold text-neutral-900 hover:border-beeyield-green hover:text-beeyield-green transition-colors"
                                >
                                    Crop Hives/Acre Guides
                                </Link>
                            </div>
                        </div>
                        <div className="prose prose-base sm:prose-lg prose-slate max-w-none 
              prose-headings:font-bold prose-headings:tracking-tight prose-a:text-primary 
              prose-img:rounded-xl prose-img:shadow-md prose-img:border prose-img:border-neutral-200
              prose-blockquote:border-l-4 prose-blockquote:border-beeyield-green prose-blockquote:bg-[#FAFAF8] prose-blockquote:py-3 prose-blockquote:px-5 prose-blockquote:rounded-r-xl prose-blockquote:not-italic prose-blockquote:text-neutral-800">
                            <ReactMarkdown
                                remarkPlugins={[remarkGfm]}
                                components={{
                                    blockquote: ({ node: _node, children, ...props }) => (
                                        <blockquote
                                            {...props}
                                            className="not-prose my-6 rounded-r-2xl border-l-4 border-beeyield-green bg-[#FAFAF8] border-y border-r border-neutral-200 px-5 py-4 text-sm sm:text-base font-medium leading-relaxed text-neutral-800"
                                        >
                                            {children}
                                        </blockquote>
                                    ),
                                    img: ({ node: _node, ...props }) => {
                                        const [imgWidth, imgHeight] = getBlogPostImageDims(props.src);
                                        return (
                                            <figure className="my-6 overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-sm not-prose">
                                                <img
                                                    {...props}
                                                    alt={props.alt || `${post.title} field photograph from BeeYield apiary operations in Kenya`}
                                                    width={imgWidth}
                                                    height={imgHeight}
                                                    loading="lazy"
                                                    decoding="async"
                                                    className="w-full h-auto object-cover"
                                                />
                                                {props.alt && (
                                                    <figcaption className="px-4 py-2.5 bg-[#FAFAF8] border-t border-neutral-200 text-xs sm:text-sm text-neutral-700">
                                                        {props.alt}
                                                    </figcaption>
                                                )}
                                            </figure>
                                        );
                                    },
                                }}
                            >
                                {post.content || post.excerpt}
                            </ReactMarkdown>
                        </div>

                        {/* Light Editorial CTA Section */}
                        <div className="mt-12 sm:mt-16 bg-[#F9F7F2] text-neutral-900 rounded-3xl p-6 sm:p-8 md:p-10 relative overflow-hidden shadow-sm border border-neutral-200">
                            <div className="relative z-10 space-y-5">
                                <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white text-beeyield-green text-xs font-bold uppercase tracking-wide border border-neutral-200 shadow-sm">
                                    <span className="w-2 h-2 rounded-full bg-beeyield-green" />
                                    Sustainable Pollination in Kenya
                                </div>
                                <h2 className="text-2xl sm:text-3xl md:text-4xl font-bold tracking-tight leading-tight text-neutral-900">
                                    Ready to Plan Your <span className="text-beeyield-green">Pollination Season?</span>
                                </h2>
                                <p className="text-neutral-700 max-w-2xl text-sm sm:text-base md:text-lg leading-relaxed">
                                    Pollination is too important to leave to chance. See how BeeYield's IoT hive monitoring helps growers protect colonies, improve fruit set, and build reliable operations across Makueni County.
                                </p>
                                
                                <div className="flex flex-col sm:flex-row gap-3 pt-2">
                                    <Button size="lg" className="w-full sm:w-auto sm:min-w-[200px] bg-beeyield-green hover:bg-beeyield-green/90 text-white font-bold shadow-sm" asChild>
                                        <Link to="/contact">Schedule Pollination Consultation</Link>
                                    </Button>
                                    <Button size="lg" variant="outline" className="w-full sm:w-auto sm:min-w-[200px] border-neutral-300 bg-white hover:bg-neutral-50 text-neutral-900" asChild>
                                        <Link to="/pollination-request">Request Pollination Plan</Link>
                                    </Button>
                                    <Button size="lg" variant="outline" className="w-full sm:w-auto sm:min-w-[180px] border-neutral-300 bg-white hover:bg-neutral-50 text-beeyield-green" asChild>
                                        <Link to="/careers">BeeYield Agronomy Careers</Link>
                                    </Button>
                                </div>
                            </div>
                        </div>

                        {/* Tags */}
                        {post.tags && post.tags.length > 0 && (
                            <div className="mt-12 pt-8 border-t">
                                <h3 className="flex items-center gap-2 text-lg font-semibold mb-4 text-muted-foreground">
                                    <Tag className="h-4 w-4" /> Related Topics
                                </h3>
                                <div className="flex flex-wrap gap-2">
                                    {post.tags.map((tag) => (
                                        <Badge key={tag} variant="secondary" className="text-sm py-1 px-3">
                                            #{tag}
                                        </Badge>
                                    ))}
                                </div>
                            </div>
                        )}
                        {/* Related Articles */}
                        {relatedPosts.length > 0 && (
                            <section aria-labelledby="related-articles-heading" className="mt-12 pt-8 border-t">
                                <h2 id="related-articles-heading" className="text-2xl font-bold tracking-tight mb-6">
                                    Related Articles
                                </h2>
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
                                    {relatedPosts.map((related) => (
                                        <Link
                                            key={related.slug}
                                            to={`/blogs/${related.slug}`}
                                            className="group flex flex-col rounded-2xl border bg-card overflow-hidden shadow-sm hover:shadow-md transition-shadow"
                                        >
                                            <div className="aspect-[16/10] w-full overflow-hidden bg-neutral-100">
                                                <img
                                                    src={related.featured_image || "/images/beehub/deployed-hive-bees.jpg"}
                                                    alt={`${related.title}: ${related.category} article cover`}
                                                    width={getBlogPostImageDims(related.featured_image || "/images/beehub/deployed-hive-bees.jpg")[0]}
                                                    height={getBlogPostImageDims(related.featured_image || "/images/beehub/deployed-hive-bees.jpg")[1]}
                                                    loading="lazy"
                                                    decoding="async"
                                                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                                                />
                                            </div>
                                            <div className="p-4 flex flex-col flex-1 bg-white">
                                                <span className="text-xs font-semibold text-beeyield-green mb-1.5">
                                                    {related.category}
                                                </span>
                                                <h3 className="text-sm font-bold leading-snug text-neutral-900 group-hover:text-beeyield-green transition-colors line-clamp-3">
                                                    {related.title}
                                                </h3>
                                            </div>
                                        </Link>
                                    ))}
                                </div>
                            </section>
                        )}
                    </div>

                    {/* Sidebar */}
                    <div className="lg:col-span-4 space-y-8">
                        {/* Author Check */}
                        <div className="bg-muted/30 rounded-2xl p-6 border shadow-sm">
                            <h3 className="font-bold text-lg mb-4">About the Author</h3>
                            <div className="flex items-start gap-4">
                                <div className="h-12 w-12 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold text-xl shrink-0">
                                    {post.author_name.charAt(0)}
                                </div>
                                <div>
                                    <div className="font-bold text-lg">{post.author_name}</div>
                                    <p className="text-sm text-muted-foreground mt-1">
                                        {(post as any).author_role || "Member of the BeeYield team, passionate about sustainable agriculture and technology."}
                                    </p>
                                </div>
                            </div>
                        </div>

                        {/* Explore BeeYield Solutions (Internal SEO/AEO Links) */}
                        <div className="bg-muted/30 rounded-2xl p-6 border shadow-sm space-y-3">
                            <h3 className="font-bold text-lg">Explore BeeYield</h3>
                            <ul className="space-y-2 text-sm">
                                <li><Link to="/precision-pollination" className="text-beeyield-green font-semibold hover:underline">Precision Pollination (Frames-Per-Acre) →</Link></li>
                                <li><Link to="/pollination-services" className="text-beeyield-green font-semibold hover:underline">Commercial Pollination Services →</Link></li>
                                <li><Link to="/in-land-pollination" className="text-beeyield-green font-semibold hover:underline">In-Land Pollination Units (PLIP) →</Link></li>
                                <li><Link to="/technology" className="text-beeyield-green font-semibold hover:underline">Smart Hives, Bee Health AI &amp; Ceba AI →</Link></li>
                                <li><Link to="/crops-we-pollinate" className="text-beeyield-green font-semibold hover:underline">Crops We Pollinate (Hives/Acre Guide) →</Link></li>
                                <li><Link to="/diseases" className="text-beeyield-green font-semibold hover:underline">Bee Diseases &amp; Organic IPM Guide →</Link></li>
                                <li><Link to="/honey" className="text-beeyield-green font-semibold hover:underline">Shop Raw Traceable Kenyan Honey →</Link></li>
                                <li><Link to="/traceability" className="text-beeyield-green font-semibold hover:underline">Verify Raw Honey (HoneyTrace QR) →</Link></li>
                                <li><Link to="/pollination-request" className="text-beeyield-green font-semibold hover:underline">Book a Free Pollination Plan →</Link></li>
                            </ul>
                        </div>

                        {/* Share */}
                        <div className="bg-muted/30 rounded-2xl p-6 border shadow-sm">
                            <h3 className="font-bold text-lg mb-4">Share this article</h3>
                            <div className="flex gap-2">
                                <Button
                                    type="button"
                                    variant="outline"
                                    className="w-full"
                                    onClick={() => {
                                        if (navigator.clipboard) {
                                            navigator.clipboard.writeText(window.location.href).then(() => {
                                                setCopied(true);
                                                toast.success("Article link copied to clipboard!");
                                                window.setTimeout(() => setCopied(false), 2000);
                                            }).catch(() => {
                                                toast.info(window.location.href);
                                            });
                                        }
                                    }}
                                >
                                    {copied ? <Check className="h-4 w-4 text-beeyield-green" /> : <Share2 className="h-4 w-4" />}
                                    {copied ? "Link Copied!" : "Copy Link"}
                                </Button>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
            </article>
        </BeeYieldPageShell>
    );
};

export default BlogPost;
