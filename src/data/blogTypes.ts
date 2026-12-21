import TIMOTHY_PHOTO from "@/assets/timothy-nduva.png";

export interface BlogAuthor {
  name: string;
  role: string;
  bio: string;
  avatar: string;
}

export interface BlogStat {
  label: string;
  value: string;
  sub?: string;
}

export interface BlogMediaItem {
  src: string;
  caption: string;
  alt: string;
}

export interface BlogPost {
  id: string;
  slug: string;
  title: string;
  seoTitle?: string;
  seoDescription?: string;
  subtitle: string;
  excerpt: string;
  date: string;
  displayDate: string;
  readTime: string;
  category: string;
  tags: string[];
  featured?: boolean;
  coverImage: string;
  coverAlt: string;
  author: BlogAuthor;
  stats?: BlogStat[];
  mediaGallery?: BlogMediaItem[];
  content: string; // Markdown formatted body with subsections
}

export const TIMOTHY_AUTHOR: BlogAuthor = {
  name: "Timothy Nduva",
  role: "Chief AI Officer, CEO & Co-Founder, BeeYield",
  bio: "Chief AI Officer, CEO, and Co-Founder at BeeYield, leading BeeYield's East African apiculture AI stack (Ceba AI, BeeVision v3.0, FrameSense v2, BeeSound v5.0, PLIP) while co-advancing Biological Intelligence alongside in-hive partner Apisense. Strathmore University Finance, Marketing, and IT graduate and field beekeeper in Kibwezi, Makueni County, Kenya.",
  avatar: TIMOTHY_PHOTO,
};
