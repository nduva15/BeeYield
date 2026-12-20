
import { useParams, Link, useNavigate } from "react-router-dom";
import { useEffect, useMemo, useState } from "react";
import { getBlogPost, getBlogPosts, BlogPost as BlogPostType } from "@/services/cmsService";
import SEO from "@/components/SEO";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { buildBlogPostSchema } from "@/lib/blogSchema";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Loader2, ArrowLeft, Calendar, User, Clock, Share2, Tag, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { BeeYieldPageShell } from "@/components/beeyield/BeeYieldUI";
import { toast } from "sonner";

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
                    navigate("/blogs"); // Or /404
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

    if (!post) return null;

    return (
        <BeeYieldPageShell className="min-h-screen pt-2 sm:pt-6 pb-16 sm:pb-20 p-0 overflow-x-clip">
            <SEO
                title={post.title}
                description={post.excerpt}
                keywords={post.tags?.join(", ")}
                image={post.featured_image || "/logo.png"}
                url={`/blogs/${post.slug}`}
                canonical={`https://www.beeyield.com/blogs/${post.slug}`}
                type="article"
                publishedTime={post.published_at || post.date}
                modifiedTime={post.published_at || post.date}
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
                                src={post.featured_image || "https://images.unsplash.com/photo-1587049352846-4a222e784d38?w=1600"}
                                alt={`${post.title}: BeeYield field photography in Makueni County, Kenya`}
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
                                className="mb-8 rounded-2xl border border-beeyield-green/25 bg-beeyield-green/5 p-5 sm:p-6"
                            >
                                <p className="text-xs font-bold uppercase tracking-wider text-beeyield-green mb-2">
                                    Quick Answer: Key Takeaway
                                </p>
                                <p className="text-base sm:text-lg text-neutral-800 leading-relaxed font-medium">
                                    {post.excerpt}
                                </p>
                            </div>
                        )}
                        <div className="prose prose-base sm:prose-lg prose-slate max-w-none 
              prose-headings:font-bold prose-headings:tracking-tight prose-a:text-primary 
              prose-img:rounded-xl prose-img:shadow-md prose-img:border prose-img:border-neutral-200">
                            <ReactMarkdown
                                remarkPlugins={[remarkGfm]}
                                components={{
                                    img: ({ node: _node, ...props }) => (
                                        <figure className="my-6 overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-sm not-prose">
                                            <img
                                                {...props}
                                                alt={props.alt || `${post.title} field photograph from BeeYield apiary operations in Kenya`}
                                                loading="lazy"
                                                className="w-full h-auto object-cover"
                                            />
                                            {props.alt && (
                                                <figcaption className="px-4 py-2.5 bg-[#FAFAF8] border-t border-neutral-200 text-xs sm:text-sm text-neutral-700">
                                                    {props.alt}
                                                </figcaption>
                                            )}
                                        </figure>
                                    ),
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
                                        <Link to="/contact">Contact Our Team</Link>
                                    </Button>
                                    <Button size="lg" variant="outline" className="w-full sm:w-auto sm:min-w-[200px] border-neutral-300 bg-white hover:bg-neutral-50 text-neutral-900" asChild>
                                        <Link to="/pollination-request">Request Pollination</Link>
                                    </Button>
                                    <Button size="lg" variant="outline" className="w-full sm:w-auto sm:min-w-[180px] border-neutral-300 bg-white hover:bg-neutral-50 text-beeyield-green" asChild>
                                        <Link to="/careers">Join Our Team</Link>
                                    </Button>
                                </div>
                            </div>
                        </div>

                        {/* Tags */}
                        {post.tags && post.tags.length > 0 && (
                            <div className="mt-12 pt-8 border-t">
                                <h4 className="flex items-center gap-2 text-lg font-semibold mb-4 text-muted-foreground">
                                    <Tag className="h-4 w-4" /> Related Topics
                                </h4>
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
                                                    loading="lazy"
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
