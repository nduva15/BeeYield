import ShopDashboard from "@/components/ShopDashboard";
import SEO from "@/components/SEO";

export default function ShopDashboardPage() {
  return (
    <div className="min-h-screen bg-[#F9F7F2] text-neutral-900">
      <SEO
        title="My BeeYield Shop Account"
        description="Track your pure traceable Kenyan raw honey orders, QR batch receipts, saved addresses, and wishlist in your BeeYield Shop account."
        url="/my-account"
        noindex
      />
      <ShopDashboard embedded={true} />
    </div>
  );
}
