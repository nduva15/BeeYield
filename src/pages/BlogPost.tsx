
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
        <BeeYieldPageShell className="min-h-screen pt-2 sm:pt-6 pb-16 sm:pb-20 p-0">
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
            <div className="container mx-auto px-4 pt-2">
                <Breadcrumbs
                    items={[
                        { name: "Home", path: "/" },
                        { name: "Field Journal", path: "/blogs" },
                        { name: post.title, path: `/blogs/${post.slug}` },
                    ]}
                    className="mb-4"
                />
            </div>
            {/* Hero Header */}
            <div className="relative min-h-[300px] sm:min-h-[400px] sm:h-[55vh] w-full mb-8 sm:mb-12">
                <div className="absolute inset-0">
                    <img
                        src={post.featured_image || "https://images.unsplash.com/photo-1587049352846-4a222e784d38?w=1600"}
                        alt={post.title}
                        className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/45 to-black/15" />
                </div>

                <div className="relative h-full container mx-auto px-4 flex flex-col justify-end pt-12 pb-8 sm:pb-12 text-white">
                    <Button
                        variant="ghost"
                        className="text-white hover:text-white hover:bg-white/15 w-fit mb-4 sm:mb-6 pl-0"
                        onClick={() => navigate("/blogs")}
                    >
                        <ArrowLeft className="mr-2 h-4 w-4" /> Back to Blog
                    </Button>

                    <div className="space-y-3 sm:space-y-4 max-w-4xl">
                        <Badge className="bg-beeyield-green hover:bg-beeyield-green-dark text-white border-none text-xs sm:text-sm py-1 px-3.5 font-bold">
                            {post.category}
                        </Badge>
                        <h1 className="text-2xl sm:text-4xl md:text-5xl font-bold tracking-tight leading-tight text-white">
                            {post.title}
                        </h1>

                        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs sm:text-sm md:text-base text-white/90 pt-2">
                            <div className="flex items-center gap-2">
                                <User className="h-4 w-4" />
                                <span>{post.author_name}</span>
                            </div>
                            <div className="flex items-center gap-2">
                                <Calendar className="h-4 w-4" />
                                <span>{new Date(post.published_at).toLocaleDateString(undefined, {
                                    year: 'numeric',
                                    month: 'long',
                                    day: 'numeric'
                                })}</span>
                            </div>
                            <div className="flex items-center gap-2">
                                <Clock className="h-4 w-4" />
                                <span>{post.read_time_minutes} min read</span>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* Content */}
            <div className="container mx-auto px-4">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
                    {/* Main Content */}
                    <div className="lg:col-span-8">
                        {post.excerpt && (
                            <div
                                data-aeo-summary="true"
                                className="mb-8 rounded-2xl border border-beeyield-green/25 bg-beeyield-green/5 p-5 sm:p-6"
                            >
                                <p className="text-xs font-bold uppercase tracking-wider text-beeyield-green mb-2">
                                    Quick Answer — Key Takeaway
                                </p>
                                <p className="text-base sm:text-lg text-neutral-800 leading-relaxed font-medium">
                                    {post.excerpt}
                                </p>
                            </div>
                        )}
                        <div className="prose prose-lg prose-slate max-w-none 
              prose-headings:font-bold prose-headings:tracking-tight prose-a:text-primary 
              prose-img:rounded-xl prose-img:shadow-lg">
                            <ReactMarkdown remarkPlugins={[remarkGfm]}>
                                {post.content || post.excerpt}
                            </ReactMarkdown>
                        </div>

                        {/* High-Fidelity Modern CTA Section */}
                        <div className="mt-16 bg-gradient-to-br from-beeyield-green to-[#145A32] text-white rounded-3xl p-8 md:p-10 relative overflow-hidden shadow-2xl border border-beeyield-green/20">
                            {/* Ambient Glows */}
                            <div className="absolute top-0 right-0 w-80 h-80 bg-beeyield-gold/15 rounded-full blur-[90px] -mr-32 -mt-32 pointer-events-none" />
                            <div className="absolute bottom-0 left-0 w-80 h-80 bg-emerald-400/10 rounded-full blur-[90px] -ml-32 -mb-32 pointer-events-none" />
                            
                            <div className="relative z-10 space-y-6">
                                <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-white/10 backdrop-blur-xl text-beeyield-gold text-xs font-bold uppercase tracking-wide border border-white/5 shadow-inner">
                                    <span className="w-2.5 h-2.5 rounded-full bg-beeyield-gold" />
                                    Empowering Sustainable Agriculture
                                </div>
                                <h2 className="text-3xl md:text-4xl font-bold tracking-tighter leading-none text-white">
                                    Ready to Optimize Your <span className="text-beeyield-gold">Pollination Strategy?</span>
                                </h2>
                                <p className="text-white/80 max-w-2xl text-base md:text-lg leading-relaxed font-medium">
                                    Pollination is too critical to leave to chance. Discover how BeeYield's precision IoT monitoring helps growers protect hives, maximize crop potential, and build highly resilient operations across Kenya.
                                </p>
                                
                                <div className="flex flex-wrap gap-3.5 pt-4">
                                    <Button size="lg" className="bg-beeyield-gold hover:bg-beeyield-gold/90 text-neutral-900 font-bold shadow-xl shadow-beeyield-gold/20" asChild>
                                        <Link to="/contact">Contact Our Team</Link>
                                    </Button>
                                    <Button size="lg" variant="outline" className="border-white/30 hover:bg-white/15 hover:text-white text-white bg-white/10 backdrop-blur-md" asChild>
                                        <Link to="/pollination-request">Request Pollination</Link>
                                    </Button>
                                    <Button size="lg" variant="ghost" className="text-white/90 hover:text-white hover:bg-white/10" asChild>
                                        <Link to="/careers">Join Our Team →</Link>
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
                                            <div className="aspect-[16/10] w-full overflow-hidden bg-muted">
                                                <img
                                                    src={related.featured_image || "/images/beehub/deployed-hive-bees.jpg"}
                                                    alt={related.title}
                                                    loading="lazy"
                                                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                                                />
                                            </div>
                                            <div className="p-4 flex flex-col flex-1">
                                                <span className="text-xs font-semibold text-beeyield-green mb-1.5">
                                                    {related.category}
                                                </span>
                                                <h3 className="text-sm font-bold leading-snug text-foreground group-hover:text-beeyield-green transition-colors line-clamp-3">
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
